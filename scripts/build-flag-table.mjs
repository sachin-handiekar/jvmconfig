/**
 * Rebuilds src/data/hotspot-flags.json: how each JDK treats every -XX flag.
 * Run it when a JDK is added to jvm-data.json:
 *
 *   node scripts/build-flag-table.mjs 8=/path/to/jdk8 11=/path/to/jdk11 ...
 *
 * Sources: each JVM's own flag list, OpenJDK's Linux/x86 headers (so the result
 * does not depend on the machine it runs on) and its table of deprecated flags.
 * A flag missing from a JDK is passed to that JVM to see if it is ignored or fatal.
 */
import { execFile } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const exec = promisify(execFile);
const jdks = process.argv.slice(2).map((arg) => {
  const [version, home] = arg.split("=");
  return { version: Number(version), java: join(home, "bin", "java") };
});
if (!jdks.length) throw new Error("usage: build-flag-table.mjs 8=/path/to/jdk8 ...");
const cwd = mkdtempSync(join(tmpdir(), "flag-table-"));
const UNLOCK = ["-XX:+UnlockDiagnosticVMOptions", "-XX:+UnlockExperimentalVMOptions"];

async function run(java, args) {
  const options = { cwd, maxBuffer: 1 << 26 };
  try {
    const { stdout, stderr } = await exec(java, [...args, "-version"], options);
    return { ok: true, output: stdout + stderr };
  } catch (error) {
    if (typeof error.code !== "number") throw error;
    return { ok: false, output: error.stdout + error.stderr };
  }
}

async function source(version, path) {
  const base = `https://raw.githubusercontent.com/openjdk/jdk${version}u/master/`;
  const response = await fetch(base + path);
  if (!response.ok) throw new Error(`${response.status} for ${base}${path}`);
  return response.text();
}

// p = product, e = experimental, d = diagnostic
const kindOf = (text) => (/experimental/i.test(text) ? "e" : /diagnostic/i.test(text) ? "d" : "p");

async function flagsOf({ version, java }) {
  const flags = new Map();
  const { output } = await run(java, [...UNLOCK, "-XX:+PrintFlagsFinal"]);
  for (const [, type, name, kind] of output.matchAll(/^ *(\w+) +(\w+) +:?= .*?\{([^}]*)\}/gm)) {
    flags.set(name, { type, kind: kindOf(kind) });
  }
  const headers =
    version === 8
      ? ["hotspot/src/os/linux/vm/globals_linux.hpp", "hotspot/src/cpu/x86/vm/globals_x86.hpp"]
      : ["src/hotspot/os/linux/globals_linux.hpp", "src/hotspot/cpu/x86/globals_x86.hpp"];
  for (const text of await Promise.all(headers.map((h) => source(version, h)))) {
    const declaration =
      /^\s*(product|experimental|diagnostic|manageable)\((\w+),\s*(\w+),[^"]*?(EXPERIMENTAL|DIAGNOSTIC)?,?\s*\\?\s*"/gm;
    for (const [, macro, type, name, modifier] of text.matchAll(declaration)) {
      if (!flags.has(name)) flags.set(name, { type, kind: kindOf(modifier ?? macro) });
    }
  }
  return flags;
}

/**
 * OpenJDK's table of retired flags: { name, deprecated in, obsolete in, expired in }.
 * Some entries apply to Linux only, so asking a JVM on another OS is not enough.
 */
async function retirementsOf(version) {
  const deprecated = new Set();
  const obsolete = new Set();
  if (version === 8) return { deprecated, obsolete };
  const text = await source(version, "src/hotspot/share/runtime/arguments.cpp");
  const jdk = String.raw`JDK_Version::(?:jdk\((\d+)\)|undefined\(\))`;
  const entry = new RegExp(String.raw`\{ *"(\w+)", *${jdk}, *${jdk}, *${jdk}`, "g");
  for (const [, name, deprecatedIn, obsoleteIn, expiredIn] of text.matchAll(entry)) {
    if (deprecatedIn && Number(deprecatedIn) <= version) deprecated.add(name);
    if (obsoleteIn && Number(obsoleteIn) <= version && !(Number(expiredIn) <= version)) {
      obsolete.add(name);
    }
  }
  return { deprecated, obsolete };
}

const flags = await Promise.all(jdks.map(flagsOf));
const retirements = await Promise.all(jdks.map(({ version }) => retirementsOf(version)));
const types = new Map();
for (const known of flags) for (const [name, { type }] of known) types.set(name, type);

// Already obsolete in JDK 8, but still common in old configurations.
const LEGACY = ["MaxPermSize", "PermSize"];
for (const name of LEGACY) types.set(name, "uintx");

const probes = [];
const table = {};
for (const name of [...types.keys()].sort()) {
  const bool = types.get(name) === "bool";
  const row = jdks.map((_, i) => {
    const kind = flags[i].get(name)?.kind;
    // Uppercase marks a flag that works but is deprecated.
    if (kind) return retirements[i].deprecated.has(name) ? kind.toUpperCase() : kind;
    if (retirements[i].obsolete.has(name)) return "o";
    // Only a flag that existed earlier can be obsolete rather than unknown.
    if (LEGACY.includes(name) || flags.slice(0, i).some((f) => f.has(name)))
      probes.push({ name, bool, i });
    return "-";
  });
  table[name] = { bool, row };
}

async function worker() {
  for (let probe = probes.pop(); probe; probe = probes.pop()) {
    const { name, bool, i } = probe;
    const arg = bool ? `-XX:+${name}` : `-XX:${name}=1`;
    const { ok, output } = await run(jdks[i].java, [...UNLOCK, arg]);
    if (ok) {
      // o = obsolete: accepted with a warning, no effect. Otherwise the JVM
      // still honours it as an alias, e.g. TraceClassLoading for -Xlog.
      table[name].row[i] = /ignoring option/i.test(output) ? "o" : "P";
    } else if (!/Unrecognized VM option|is develop and is available only/.test(output)) {
      console.error(`check by hand: JDK ${jdks[i].version} ${arg}\n${output.slice(0, 300)}`);
    }
  }
}
console.error(`${types.size} flags, probing ${probes.length} missing flag/JDK pairs`);
await Promise.all(Array.from({ length: 4 }, worker));
rmSync(cwd, { recursive: true, force: true });

const lines = Object.entries(table).map(
  ([name, { bool, row }]) => `    ${JSON.stringify(name)}: "${bool ? "b" : "v"}${row.join("")}"`,
);
writeFileSync(
  new URL("../src/data/hotspot-flags.json", import.meta.url),
  `{\n  "versions": [${jdks.map((j) => j.version).join(", ")}],\n  "flags": {\n${lines.join(",\n")}\n  }\n}\n`,
);
