import { describe, expect, it } from "vitest";
import {
  availableCollector,
  buildFlags,
  data,
  decodeState,
  DEFAULT_STATE,
  encodeState,
  getWarnings,
  isValidValue,
} from "./jvm";
import { applyPreset, PRESETS } from "./presets";

const versions = data.JDKVersion.children.map((c) => c.value);
const flags = (id: string, JDKVersion: string) =>
  buildFlags(
    applyPreset(
      PRESETS.find((p) => p.id === id)!,
      { JDKVersion },
    ),
  );

describe("presets", () => {
  it.each(PRESETS.flatMap((p) => versions.map((v) => [p.id, v, p] as const)))(
    "%s is valid on JDK %s",
    (_id, JDKVersion, preset) => {
      const state = applyPreset(preset, { JDKVersion });
      for (const [key, value] of Object.entries(state)) {
        expect(isValidValue(key, value), key).toBe(true);
      }
      expect(availableCollector(state)).toBeDefined();
      expect(getWarnings(state)).toEqual([]);
      const shared = { ...DEFAULT_STATE, ...decodeState(encodeState(state)) };
      expect(buildFlags(shared)).toBe(buildFlags(state));
    },
  );

  it("adapts to the JDK", () => {
    const oom = "-XX:+HeapDumpOnOutOfMemoryError -XX:+ExitOnOutOfMemoryError";
    const sorted = (s: string) => s.split(" ").sort();
    expect(sorted(flags("latency", "11 (LTS)"))).toEqual(
      sorted(`-XX:+UseG1GC -XX:MaxGCPauseMillis=100 -Xlog:gc ${oom}`),
    );
    expect(sorted(flags("latency", "21 (LTS)"))).toEqual(
      sorted(`-XX:+UseZGC -XX:+ZGenerational -Xlog:gc ${oom}`),
    );
    expect(flags("latency", "25 (LTS)")).not.toContain("ZGenerational");
    expect(flags("container", "17 (LTS)")).toContain("-XX:MaxRAMPercentage=75");
    expect(flags("container", "8")).not.toContain("RAMPercentage");
  });

  it("keeps the JDK and vendor, and replaces everything else", () => {
    const before = { JDKVersion: "17 (LTS)", JVMVendor: "Oracle JDK", maxHeapSize: "512" };
    const after = applyPreset(PRESETS[0], before);
    expect(after).toMatchObject({ JDKVersion: "17 (LTS)", JVMVendor: "Oracle JDK" });
    expect(after.maxHeapSize).toBeUndefined();
  });
});
