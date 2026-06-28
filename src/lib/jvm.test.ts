import { describe, it, expect } from "vitest";
import {
  buildFlags,
  encodeState,
  decodeState,
  parseBaseVersion,
  DEFAULT_STATE,
  type JvmState,
} from "./jvm";

/** Build flags for `overrides` merged onto a clean base (no GC unless asked). */
function flags(overrides: JvmState): string {
  return buildFlags(overrides);
}

describe("parseBaseVersion", () => {
  it("extracts the numeric major version from LTS labels", () => {
    expect(parseBaseVersion("21 (LTS)")).toBe(21);
    expect(parseBaseVersion("11 (LTS)")).toBe(11);
  });

  it("handles bare version numbers", () => {
    expect(parseBaseVersion("8")).toBe(8);
    expect(parseBaseVersion("26")).toBe(26);
  });
});

describe("buildFlags — baseline", () => {
  it("emits the default G1 config for the default state", () => {
    expect(buildFlags(DEFAULT_STATE)).toBe("-server -XX:+UseG1GC");
  });

  it("always prefixes -server", () => {
    expect(flags({ JDKVersion: "21 (LTS)" }).startsWith("-server")).toBe(true);
  });
});

describe("buildFlags — memory", () => {
  it("builds heap min/max with the chosen unit", () => {
    expect(
      flags({ JDKVersion: "21 (LTS)", minHeapSize: "512", maxHeapSize: "1024", heapSizeSelect: "m" }),
    ).toBe("-server -Xms512m -Xmx1024m");
  });

  it("uses Metaspace flags for JDK 8+", () => {
    expect(
      flags({ JDKVersion: "8", defaultMetaSpace: "128", maxMetaSpace: "256", metaSpaceSelect: "m" }),
    ).toBe("-server -XX:MetaspaceSize=128m -XX:MaxMetaspaceSize=256m");
  });

  it("uses PermGen flags (not Metaspace) for JDK <= 7", () => {
    expect(
      flags({ JDKVersion: "7", defaultPermSize: "64", maxPermSize: "128", permSizeSelect: "m" }),
    ).toBe("-server -XX:PermSize=64m -XX:MaxPermSize=128m");
  });

  it("does not emit Metaspace flags on JDK 7", () => {
    expect(flags({ JDKVersion: "7", defaultMetaSpace: "128", metaSpaceSelect: "m" })).toBe("-server");
  });
});

describe("buildFlags — garbage collectors", () => {
  it("emits the G1 flag with a sub-option value", () => {
    expect(flags({ JDKVersion: "21 (LTS)", garbageCollector: "g1", g1gcMaxGCPauseTime: "200" })).toBe(
      "-server -XX:+UseG1GC -XX:MaxGCPauseMillis=200",
    );
  });

  it("emits ZGC on a supported JDK", () => {
    expect(flags({ JDKVersion: "21 (LTS)", garbageCollector: "zgc" })).toBe("-server -XX:+UseZGC");
  });

  it("omits ZGC when the JDK is too old (minVersion 11)", () => {
    expect(flags({ JDKVersion: "8", garbageCollector: "zgc" })).toBe("-server");
  });

  it("omits CMS once it is removed (maxVersion 14)", () => {
    expect(flags({ JDKVersion: "17 (LTS)", garbageCollector: "cms" })).toBe("-server");
    expect(flags({ JDKVersion: "8", garbageCollector: "cms" })).toBe("-server -XX:+UseConcMarkSweepGC");
  });

  it("emits no GC flag for 'default'", () => {
    expect(flags({ JDKVersion: "21 (LTS)", garbageCollector: "default" })).toBe("-server");
  });
});

describe("buildFlags — version-gated ZGC generational option", () => {
  it("includes generational ZGC within its window (17–22)", () => {
    expect(
      flags({ JDKVersion: "21 (LTS)", garbageCollector: "zgc", zgcGenerational: true }),
    ).toBe("-server -XX:+UseZGC -XX:+ZGenerational");
    expect(
      flags({ JDKVersion: "17 (LTS)", garbageCollector: "zgc", zgcGenerational: true }),
    ).toBe("-server -XX:+UseZGC -XX:+ZGenerational");
  });

  it("drops generational ZGC after it is removed (JDK 24, maxVersion 22)", () => {
    expect(
      flags({ JDKVersion: "24", garbageCollector: "zgc", zgcGenerational: true }),
    ).toBe("-server -XX:+UseZGC");
  });
});

describe("buildFlags — debugging / performance gating", () => {
  it("includes a JDK 9+ logging flag on a modern JDK", () => {
    expect(flags({ JDKVersion: "11 (LTS)", printGCDetails: true })).toBe("-server -Xlog:gc*");
  });

  it("excludes JDK 9+ logging flags on JDK 8", () => {
    expect(flags({ JDKVersion: "8", printGCDetails: true })).toBe("-server");
  });

  it("includes deprecated AggressiveOpts only up to JDK 10", () => {
    expect(flags({ JDKVersion: "8", aggressiveOpts: true })).toBe("-server -XX:+AggressiveOpts");
    expect(flags({ JDKVersion: "11 (LTS)", aggressiveOpts: true })).toBe("-server");
  });

  it("includes a JDK 25+ flag only on new enough runtimes", () => {
    expect(flags({ JDKVersion: "25 (LTS)", compactObjectHeaders: true })).toBe(
      "-server -XX:+UseCompactObjectHeaders",
    );
    expect(flags({ JDKVersion: "21 (LTS)", compactObjectHeaders: true })).toBe("-server");
  });
});

describe("buildFlags — hashcode algorithm", () => {
  it("emits the selected algorithm", () => {
    expect(flags({ JDKVersion: "21 (LTS)", additional: 5 })).toBe("-server -XX:hashCode=5");
  });

  it("emits algorithm 0 (falsy-but-valid value is not dropped)", () => {
    expect(flags({ JDKVersion: "21 (LTS)", additional: 0 })).toBe("-server -XX:hashCode=0");
  });

  it("omits the flag when no algorithm is chosen", () => {
    expect(flags({ JDKVersion: "21 (LTS)", additional: "" })).toBe("-server");
  });
});

describe("encodeState / decodeState", () => {
  it("returns an empty string when state matches defaults", () => {
    expect(encodeState(DEFAULT_STATE)).toBe("");
  });

  it("round-trips only the non-default fields", () => {
    const state = { ...DEFAULT_STATE, maxHeapSize: "1024", printGCDetails: true };
    const decoded = decodeState(encodeState(state));
    expect(decoded).toEqual({ maxHeapSize: "1024", printGCDetails: true });
  });

  it("preserves the resulting flags across an encode/decode round-trip", () => {
    const state = { ...DEFAULT_STATE, JDKVersion: "21 (LTS)", garbageCollector: "zgc", zgcGenerational: true };
    const restored = { ...DEFAULT_STATE, ...decodeState(encodeState(state)) };
    expect(buildFlags(restored)).toBe(buildFlags(state));
  });

  it("returns null for null or malformed input", () => {
    expect(decodeState(null)).toBeNull();
    expect(decodeState("not-valid-base64-$$$")).toBeNull();
  });
});
