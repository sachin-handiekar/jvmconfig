/**
 * Domain-contract tests for jvm-data.json: these assert HotSpot facts
 * (with JEP references) rather than engine behavior, so data-only
 * contributions get checked against JVM reality.
 */
import { describe, it, expect } from "vitest";
import { data, isToggleOption, isValidValue } from "./jvm";

const allData = JSON.stringify(data);
const gcById = Object.fromEntries(data.garbageCollector.children.map((c) => [c.id, c]));
const optionById = Object.fromEntries(
  [...data.debugging.children, ...data.performance.children].map((c) => [c.id, c]),
);
const gcSubOptions = data.garbageCollector.children.flatMap((c) => c.options ?? []);

describe("flags that do not exist in HotSpot never appear", () => {
  it.each([
    "UseSharedArchive", // never existed; CDS uses -Xshare / SharedArchiveFile
    "ZMaxCompactionPause", // ZGC has no max-pause knob
    "AggressiveOpts", // no-op placebo, obsolete in JDK 12
  ])("%s is absent from the data file", (flag) => {
    expect(allData).not.toContain(flag);
  });
});

describe("garbage collector version windows", () => {
  it("CMS ends at JDK 13 (removed in 14, JEP 363)", () => {
    expect(gcById.cms.maxVersion).toBe(13);
  });

  it("ZGC starts at JDK 11 (JEP 333) and is experimental through 14 (JEP 377)", () => {
    expect(gcById.zgc.minVersion).toBe(11);
    expect(gcById.zgc.experimentalUntil).toBe(14);
  });

  it("Shenandoah starts at JDK 12 (JEP 189) and is experimental through 14 (JEP 379)", () => {
    expect(gcById.shenandoah.minVersion).toBe(12);
    expect(gcById.shenandoah.experimentalUntil).toBe(14);
  });

  it("generational ZGC spans JDK 21 (JEP 439) to 22 (default in 23, obsolete in 24)", () => {
    const opt = gcSubOptions.find((o) => o.id === "zgcGenerational")!;
    expect(opt.minVersion).toBe(21);
    expect(opt.maxVersion).toBeLessThanOrEqual(23);
  });
});

describe("option gating and unlock requirements", () => {
  it("EnableDynamicAgentLoading requires JDK 21+ (introduced by JEP 451)", () => {
    expect(optionById.enableDynamicAgentLoading.minVersion).toBe(21);
  });

  it("PrintAssembly carries its diagnostic unlock", () => {
    expect(optionById.printAssembly.value).toContain("-XX:+UnlockDiagnosticVMOptions");
  });

  it("compact object headers require JDK 25+ (product flag, JEP 519)", () => {
    expect(optionById.compactObjectHeaders.minVersion).toBe(25);
  });

  it("every unified-logging option is gated to JDK 9+ and offers a legacy form for JDK 8", () => {
    for (const c of [...data.debugging.children, ...data.performance.children]) {
      if (c.value.startsWith("-Xlog:")) {
        expect(c.minVersion, `${c.id} must be gated to JDK 9+`).toBeGreaterThanOrEqual(9);
        expect(c.legacyValue, `${c.id} must have a JDK 8 legacy form`).toBeTruthy();
      }
    }
  });
});

describe("structural invariants", () => {
  it("editable parts match the placeholders in each spelling, with valid defaults", () => {
    for (const c of [...data.debugging.children, ...data.performance.children]) {
      const filled = (c.params ?? []).filter((p) => !p.append);
      for (const spelling of [c.value, c.legacyValue].filter((s) => s !== undefined)) {
        const used = [...spelling.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
        expect(used.sort(), c.id).toEqual(filled.map((p) => p.id).sort());
      }
      for (const p of filled) expect(isValidValue(p.id, p.default), p.id).toBe(true);
    }
  });

  it("collector selection flags never appear as debugging/performance checkboxes", () => {
    const gcFlags = new Set(
      Object.entries(data.configuration)
        .filter(([key]) => key in gcById)
        .map(([, flag]) => flag),
    );
    for (const c of [...data.debugging.children, ...data.performance.children]) {
      expect(gcFlags.has(c.value), `${c.id} duplicates a GC selector flag`).toBe(false);
    }
  });

  it("every non-default collector id has a configuration flag", () => {
    for (const c of data.garbageCollector.children) {
      if (c.id === "default") continue;
      expect(data.configuration[c.id], `missing configuration entry for ${c.id}`).toMatch(/^-XX:/);
    }
  });

  it("GC sub-options are either value-suffixed (ending in =) or complete toggle flags", () => {
    for (const opt of gcSubOptions) {
      if (!isToggleOption(opt.value)) {
        expect(opt.value.endsWith("="), `${opt.id} must end with =`).toBe(true);
      } else {
        expect(opt.value.startsWith("-XX:+"), `${opt.id} must be a complete +flag`).toBe(true);
      }
    }
  });

  it("option ids are unique across all groups", () => {
    const ids = [
      ...data.debugging.children.map((c) => c.id),
      ...data.performance.children.map((c) => c.id),
      ...gcSubOptions.map((o) => o.id),
      ...[...data.debugging.children, ...data.performance.children].flatMap((c) =>
        (c.params ?? []).map((p) => p.id),
      ),
    ];
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("vendor and additional collector contracts", () => {
  it("Epsilon requires JDK 11+ (JEP 318) and is permanently experimental", () => {
    expect(gcById.epsilon.minVersion).toBe(11);
    expect(gcById.epsilon.experimental).toBe(true);
  });

  it("Serial GC is available on all supported JDKs", () => {
    expect(gcById.serial.minVersion).toBeUndefined();
    expect(gcById.serial.maxVersion).toBeUndefined();
  });

  it("Shenandoah is excluded from Oracle JDK builds", () => {
    expect(gcById.shenandoah.excludedVendors).toContain("Oracle JDK");
  });

  it("every excluded vendor references a real vendor entry", () => {
    const vendors = new Set(data.JVMVendor.children.map((c) => c.value));
    for (const c of data.garbageCollector.children) {
      for (const v of c.excludedVendors ?? []) {
        expect(vendors.has(v), `${c.id} excludes unknown vendor ${v}`).toBe(true);
      }
    }
  });
});
