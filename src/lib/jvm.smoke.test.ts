/**
 * Boots a real JVM with the flags the engine generates. Skipped unless
 * JVM_SMOKE_JDK names the JDK version under test (as listed in jvm-data.json,
 * without the LTS suffix) and JAVA_HOME points at a matching install:
 *
 *   JVM_SMOKE_JDK=21 JAVA_HOME=/path/to/jdk-21 npm test
 */
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  buildFlags,
  data,
  isInVersionRange,
  isToggleOption,
  parseBaseVersion,
  type GcSubOption,
  type JvmState,
} from "./jvm";

const major = Number(process.env.JVM_SMOKE_JDK);
const JDKVersion = data.JDKVersion.children.find((c) => parseBaseVersion(c.value) === major)?.value;

if (process.env.JVM_SMOKE_JDK && !JDKVersion) {
  throw new Error(`JVM_SMOKE_JDK=${process.env.JVM_SMOKE_JDK} is not a version the app offers`);
}

function sampleValues(option: GcSubOption): (string | boolean)[] {
  if (isToggleOption(option.value)) return [true];
  if (option.choices) return option.choices.map((c) => c.value);
  if (option.type === "size") return ["8m"];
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
}
for (const { value } of data.additional.children) {
  if (value !== "") cases.push({ additional: value });
}

describe.skipIf(!JDKVersion)(`generated flags boot JDK ${major}`, () => {
  const java = process.env.JAVA_HOME ? join(process.env.JAVA_HOME, "bin", "java") : "java";
  // Some options write logs or recordings to the working directory.
  let cwd: string;
  beforeAll(() => {
    cwd = mkdtempSync(join(tmpdir(), "jvmconfig-smoke-"));
  });
  afterAll(() => rmSync(cwd, { recursive: true, force: true }));

  const run = (args: string[]) => {
    const result = spawnSync(java, [...args, "-version"], { cwd, encoding: "utf8" });
    if (result.error) throw result.error;
    return { status: result.status, output: result.stdout + result.stderr };
  };

  it("is running against the expected JDK", () => {
    const version = run([]).output.match(/version "(?:1\.)?(\d+)/)?.[1];
    expect(Number(version)).toBe(major);
  });

  it.each(cases)(
    "%o",
    (state) => {
      const args = buildFlags({ JDKVersion, ...state })
        .split(" ")
        .filter(Boolean);
      const { status, output } = run(args);
      expect(status, `java ${args.join(" ")}\n${output}`).toBe(0);
    },
    20_000,
  );
});
