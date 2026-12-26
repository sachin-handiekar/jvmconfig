/**
 * Boots a real JVM with the flags the engine generates. Skipped unless
 * JVM_SMOKE_JDK names the JDK version under test (as listed in jvm-data.json,
 * without the LTS suffix) and JAVA_HOME points at a matching install:
 *
 *   JVM_SMOKE_JDK=21 JAVA_HOME=/path/to/jdk-21 npm test
 */
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import hotspotFlags from "@/data/hotspot-flags.json";
import { importFlags, type FlagTable } from "./import";
import { OUTPUT_FORMATS, renderFormat } from "./formats";
import { applyPreset, PRESETS } from "./presets";
import { GUIDES } from "./guides";
import {
  buildFlags,
  data,
  getWarnings,
  isInVersionRange,
  isToggleOption,
  parseBaseVersion,
  type JvmState,
  type ValueSpec,
} from "./jvm";

const major = Number(process.env.JVM_SMOKE_JDK);
const JDKVersion = data.JDKVersion.children.find((c) => parseBaseVersion(c.value) === major)?.value;

if (process.env.JVM_SMOKE_JDK && !JDKVersion) {
  throw new Error(`JVM_SMOKE_JDK=${process.env.JVM_SMOKE_JDK} is not a version the app offers`);
}

function sampleValues(option: ValueSpec & { value?: string }): (string | boolean)[] {
  if (option.value && isToggleOption(option.value)) return [true];
  if (option.choices) return option.choices.map((c) => c.value);
  if (option.type === "size") return ["8m"];
  if (option.type === "duration") return ["1s", "2h", "1d"];
  if (option.type === "path") {
    return ["./sub.dir_1-x", ...(option.allowPattern === false ? [] : ["custom-%p-%t.out"])];
  }
  const bounds = [option.min, option.max].filter((n) => n !== undefined);
  return ["10", ...bounds.map(String)];
}

const cases: JvmState[] = [
  { minHeapSize: "64", maxHeapSize: "256", heapSizeSelect: "m" },
  { defaultMetaSpace: "64", maxMetaSpace: "256", metaSpaceSelect: "m" },
  { initialRAMPercentage: "10", maxRAMPercentage: "50.0", activeProcessorCount: "2" },
];
for (const gc of data.garbageCollector.children) {
  if (!isInVersionRange(gc, major)) continue;
  // ZGC was Linux-only until JDK 14 (JEP 364 macOS, JEP 365 Windows).
  if (gc.id === "zgc" && major < 14 && process.platform !== "linux") continue;
  cases.push({ garbageCollector: gc.id });
  for (const option of gc.options ?? []) {
    for (const value of sampleValues(option)) {
      cases.push({ garbageCollector: gc.id, [option.id]: value });
    }
  }
}
for (const option of [...data.debugging.children, ...data.performance.children]) {
  cases.push({ [option.id]: true });
  for (const param of option.params ?? []) {
    for (const value of sampleValues(param)) {
      cases.push({ [option.id]: true, [param.id]: value });
    }
  }
}
for (const { value } of data.additional.children) {
  if (value !== "") cases.push({ additional: value });
}

for (const block of GUIDES.flatMap((g) => g.sections.flatMap((s) => s.blocks))) {
  if (typeof block === "string" || !("example" in block)) continue;
  if (block.example.state.JDKVersion === JDKVersion) cases.push(block.example.state);
}
if (JDKVersion) cases.push(...PRESETS.map((p) => applyPreset(p, { JDKVersion })));

// Every checkbox at once, with each collector and all of its options.
const everyCheckbox = Object.fromEntries(
  [...data.debugging.children, ...data.performance.children].map((o) => [o.id, true]),
);
const heap = { minHeapSize: "64", maxHeapSize: "256", heapSizeSelect: "m" };
const combined: JvmState[] = [...new Set(cases.map((c) => c.garbageCollector).filter(Boolean))].map(
  (id) => {
    const gc = data.garbageCollector.children.find((c) => c.id === id)!;
    const options = (gc.options ?? []).map((o) => [o.id, sampleValues(o)[0]]);
    return {
      ...everyCheckbox,
      ...heap,
      ...Object.fromEntries(options),
      garbageCollector: id,
      additional: 5,
      // ZGC on JDK 11 cannot allocate its heap unless the OS has huge pages
      // reserved, which CI runners do not. Later JDKs start without them.
      ...(id === "zgc" && major === 11 && { largePages: false }),
    };
  },
);

// Combinations the app warns about: each must really fail, or the warning is wrong.
const zgcOption = data.garbageCollector.children
  .find((c) => c.id === "zgc")!
  .options!.find((o) => o.id === "zgcSoftMaxHeapSize")!;
const rejected: JvmState[] = [{ ...heap, minHeapSize: "512" }];
if (isInVersionRange(zgcOption, major)) {
  rejected.push({ ...heap, garbageCollector: "zgc", zgcSoftMaxHeapSize: "2g" });
}

describe.skipIf(!JDKVersion)(`generated flags boot JDK ${major}`, () => {
  const java = process.env.JAVA_HOME ? join(process.env.JAVA_HOME, "bin", "java") : "java";
  // Some options write logs or recordings to the working directory.
  let cwd: string;
  beforeAll(() => {
    cwd = mkdtempSync(join(tmpdir(), "jvmconfig-smoke-"));
  });
  afterAll(() => rmSync(cwd, { recursive: true, force: true }));

  const run = (args: string[], options: { command?: string; env?: NodeJS.ProcessEnv } = {}) => {
    const result = spawnSync(options.command ?? java, args, {
      cwd,
      encoding: "utf8",
      env: { ...process.env, ...options.env },
      maxBuffer: 64 * 1024 * 1024, // class and JNI logging is verbose
    });
    if (result.error) throw result.error;
    return { status: result.status, output: result.stdout + result.stderr };
  };

  it("is running against the expected JDK", () => {
    const version = run(["-version"]).output.match(/version "(?:1\.)?(\d+)/)?.[1];
    expect(Number(version)).toBe(major);
  });

  it.each([...cases, ...combined])(
    "%o",
    (state) => {
      const args = buildFlags({ JDKVersion, ...state })
        .split(" ")
        .filter(Boolean);
      const { status, output } = run([...args, "-version"]);
      expect(status, `java ${args.join(" ")}\n${output}`).toBe(0);
    },
    20_000,
  );

  // The form shows these in empty fields.
  it.each(
    data.garbageCollector.children
      .filter((gc) => cases.some((c) => c.garbageCollector === gc.id))
      .flatMap((gc) => (gc.options ?? []).map((option) => [option.value, gc.id, option] as const))
      .filter(([, , option]) => option.default && isInVersionRange(option, major)),
  )("%s has the default shown for %s", (value, garbageCollector, option) => {
    const args = buildFlags({ JDKVersion, garbageCollector }).split(" ");
    const show = ["-XX:+UnlockExperimentalVMOptions", "-XX:+PrintFlagsFinal", "-version"];
    const name = value.slice("-XX:".length, -1);
    const { output } = run([...show.slice(0, 1), ...args, ...show.slice(1)]);
    expect(output.match(new RegExp(` ${name}\\s+:?= (\\S+)`))?.[1]).toBe(option.default);
  });

  it.each(rejected)("refuses to start, as warned: %o", (state) => {
    const full = { JDKVersion, ...state };
    expect(getWarnings(full)).toHaveLength(1);
    expect(run([...buildFlags(full).split(" "), "-version"]).status).not.toBe(0);
  });

  // Proves each format delivers the flags intact: the JVM must report the max
  // heap, and GC logging (the argument that needs quoting) must be active.
  describe("output formats", () => {
    const flags = buildFlags({ JDKVersion, ...everyCheckbox, ...heap, garbageCollector: "g1" });
    const show = ["-XX:+PrintFlagsFinal", "-version"];
    const check = ({ status, output }: { status: number | null; output: string }) => {
      expect(status, output).toBe(0);
      expect(output).toMatch(/ MaxHeapSize\s+:?= 268435456 /);
      expect(output).toMatch(/ HeapDumpOnOutOfMemoryError\s+:?= true /);
    };
    const render = (id: string) =>
      renderFormat(
        OUTPUT_FORMATS.find((f) => f.id === id)!,
        flags,
      );

    it.each(["sh", "bash", "zsh"])("command line in %s", (shell) => {
      if (spawnSync(shell, ["-c", "true"]).error) return; // shell not installed
      const script = `"${java}" ${render("shell")} ${show.join(" ")}`;
      check(run(["-c", script], { command: shell }));
    });

    it("JAVA_TOOL_OPTIONS export", () => {
      check(run(["-c", `${render("env")}\n"${java}" ${show.join(" ")}`], { command: "sh" }));
    });

    it.each(["docker", "kubernetes"])("JAVA_TOOL_OPTIONS value from %s", (id) => {
      const value = render(id).match(/"(.*)"$/)![1];
      check(run(show, { env: { JAVA_TOOL_OPTIONS: value } }));
    });

    it.skipIf(major < 9)("argument file", () => {
      writeFileSync(join(cwd, "jvm.args"), render("argfile"));
      check(run(["@jvm.args", ...show]));
    });
  }, 20_000);

  // The import panel tells people whether an upgrade will start, so its
  // verdicts have to match what this JVM does.
  describe("import verdicts", () => {
    const table = hotspotFlags as FlagTable;
    const column = table.versions.indexOf(major) + 1;
    // Flags this JDK lost since the previous one, or accepts without effect.
    const lost = Object.entries(table.flags)
      .filter(([, row]) => row[column] === "o" || (row[column] === "-" && row[column - 1] !== "-"))
      .map(([name, row]) => (row[0] === "b" ? `-XX:+${name}` : `-XX:${name}=1`));
    const others = [
      ...["-Xloggc:gc.log", "-Xlog:gc", "-Xincgc", "-Xconcgc", "-Xbootclasspath/p:x"],
      ...["-Xbootclasspath/a:x", "-Xverify:none", "-Xprof", "-Xfuture", "-Xdebug", "-d64"],
      ...["-Djava.ext.dirs=x", "-Djava.endorsed.dirs=x"],
      ...["--illegal-access=permit", "--add-opens=java.base/java.lang=ALL-UNNAMED"],
      ...["--enable-preview", "--enable-native-access=ALL-UNNAMED", "-Xmn16m", "-Xss1m", "-Xint"],
      ...["--sun-misc-unsafe-memory-access=allow", "-server", "-esa", "-verbose:gc", "-Xcheck:jni"],
      ...["-XX:MaxPermSize=64m", "-XX:hashCode=5", "-XX:+NoSuchFlag", "-XX:+PrintAssembly"],
    ];
    // JDK 8 and 11 builds disagree on this value.
    if (major > 11) others.push("-Djava.security.manager=allow");
    it.for([...lost, ...others])("%s", (arg, { skip }) => {
      const [{ verdict }] = importFlags(arg, { JDKVersion: JDKVersion! }, table).args;
      const { status, output } = run([arg, "-version"]);
      // Only ARM builds know this flag, so x86 rejects it where ARM ignores it.
      if (arg === "-XX:+NearCpool" && process.arch !== "arm64") skip();
      // A few retired flags are only recognised on Linux, which the table describes.
      if (process.platform !== "linux" && verdict === "ignored" && status !== 0) skip();
      expect(status === 0 ? "starts" : "fatal", output).toBe(
        verdict === "fatal" ? "fatal" : "starts",
      );
      expect(verdict).not.toBe("unknown");
    });
  }, 20_000);
});
