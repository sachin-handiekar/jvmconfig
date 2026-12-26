import { describe, it, expect } from "vitest";
import {
  availableCollector,
  buildFlags,
  encodeState,
  decodeState,
  getWarnings,
  parseBaseVersion,
  shellQuote,
  DEFAULT_STATE,
  type JvmState,
} from "./jvm";

/** Build flags for `overrides` merged onto a clean base (no GC unless asked). */
function flags(overrides: JvmState): string {
  return buildFlags(overrides);
}

function encodeRaw(obj: unknown): string {
  return Buffer.from(JSON.stringify(obj), "utf8").toString("base64");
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
    expect(buildFlags(DEFAULT_STATE)).toBe("-XX:+UseG1GC");
  });

  it("does not emit the obsolete -server prefix", () => {
    expect(flags({ JDKVersion: "21 (LTS)" })).not.toContain("-server");
  });
});

describe("buildFlags — memory", () => {
  it("builds heap min/max with the chosen unit", () => {
    expect(
      flags({
        JDKVersion: "21 (LTS)",
        minHeapSize: "512",
        maxHeapSize: "1024",
        heapSizeSelect: "m",
      }),
    ).toBe("-Xms512m -Xmx1024m");
  });

  it("uses Metaspace flags for JDK 8+", () => {
    expect(
      flags({
        JDKVersion: "8",
        defaultMetaSpace: "128",
        maxMetaSpace: "256",
        metaSpaceSelect: "m",
      }),
    ).toBe("-XX:MetaspaceSize=128m -XX:MaxMetaspaceSize=256m");
  });
});

describe("buildFlags — garbage collectors", () => {
  it("emits the G1 flag with a sub-option value", () => {
    expect(
      flags({ JDKVersion: "21 (LTS)", garbageCollector: "g1", g1gcMaxGCPauseTime: "200" }),
    ).toBe("-XX:+UseG1GC -XX:MaxGCPauseMillis=200");
  });

  it("emits ZGC on a supported JDK", () => {
    expect(flags({ JDKVersion: "21 (LTS)", garbageCollector: "zgc" })).toBe("-XX:+UseZGC");
  });

  it("adds the experimental unlock for ZGC on JDK 11-14 (production since 15, JEP 377)", () => {
    expect(flags({ JDKVersion: "11 (LTS)", garbageCollector: "zgc" })).toBe(
      "-XX:+UnlockExperimentalVMOptions -XX:+UseZGC",
    );
  });

  it("adds the experimental unlock for Shenandoah on JDK 12-14 (production since 15, JEP 379)", () => {
    expect(flags({ JDKVersion: "12", garbageCollector: "shenandoah" })).toBe(
      "-XX:+UnlockExperimentalVMOptions -XX:+UseShenandoahGC",
    );
    expect(flags({ JDKVersion: "22", garbageCollector: "shenandoah" })).toBe(
      "-XX:+UseShenandoahGC",
    );
  });

  it("omits ZGC when the JDK is too old (minVersion 11)", () => {
    expect(flags({ JDKVersion: "8", garbageCollector: "zgc" })).toBe("");
  });

  it("includes CMS through JDK 13 and drops it from JDK 14 (removed by JEP 363)", () => {
    expect(flags({ JDKVersion: "8", garbageCollector: "cms" })).toBe("-XX:+UseConcMarkSweepGC");
    expect(flags({ JDKVersion: "13", garbageCollector: "cms" })).toBe("-XX:+UseConcMarkSweepGC");
    expect(flags({ JDKVersion: "14", garbageCollector: "cms" })).toBe("");
    expect(flags({ JDKVersion: "17 (LTS)", garbageCollector: "cms" })).toBe("");
  });

  it("emits no GC flag for 'default'", () => {
    expect(flags({ JDKVersion: "21 (LTS)", garbageCollector: "default" })).toBe("");
  });
});

describe("buildFlags — version-gated ZGC generational option", () => {
  it("includes generational ZGC within its window (21-22, JEP 439)", () => {
    expect(flags({ JDKVersion: "21 (LTS)", garbageCollector: "zgc", zgcGenerational: true })).toBe(
      "-XX:+UseZGC -XX:+ZGenerational",
    );
    expect(flags({ JDKVersion: "22", garbageCollector: "zgc", zgcGenerational: true })).toBe(
      "-XX:+UseZGC -XX:+ZGenerational",
    );
  });

  it("excludes generational ZGC before JDK 21 (the flag did not exist yet)", () => {
    expect(flags({ JDKVersion: "17 (LTS)", garbageCollector: "zgc", zgcGenerational: true })).toBe(
      "-XX:+UseZGC",
    );
  });

  it("drops generational ZGC once it is the default (JDK 23+)", () => {
    expect(flags({ JDKVersion: "24", garbageCollector: "zgc", zgcGenerational: true })).toBe(
      "-XX:+UseZGC",
    );
  });
});

describe("buildFlags — debugging / performance gating", () => {
  it("includes a JDK 9+ logging flag on a modern JDK", () => {
    expect(flags({ JDKVersion: "11 (LTS)", printGCDetails: true })).toBe("-Xlog:gc*");
  });

  it("falls back to the legacy flag on JDK 8", () => {
    expect(flags({ JDKVersion: "8", printGCDetails: true })).toBe("-XX:+PrintGCDetails");
    expect(flags({ JDKVersion: "8", verboseGC: true })).toBe("-verbose:gc");
    expect(flags({ JDKVersion: "8", verboseClass: true })).toBe("-verbose:class");
  });

  it("uses -verbose:jni on JDK 11, which has no jni+resolve log tag", () => {
    expect(flags({ JDKVersion: "11 (LTS)", verboseJNI: true })).toBe("-verbose:jni");
    expect(flags({ JDKVersion: "17 (LTS)", verboseJNI: true })).toBe("-Xlog:jni+resolve=debug");
  });

  it("emits the full legacy GC log rotation triple on JDK 8", () => {
    expect(flags({ JDKVersion: "8", enableGCLogRotation: true })).toBe(
      "-Xloggc:gc_%t.log -XX:+UseGCLogFileRotation -XX:NumberOfGCLogFiles=5 -XX:GCLogFileSize=100M",
    );
  });

  it("gates EnableDynamicAgentLoading to JDK 21+ (JEP 451)", () => {
    expect(flags({ JDKVersion: "21 (LTS)", enableDynamicAgentLoading: true })).toBe(
      "-XX:+EnableDynamicAgentLoading",
    );
    expect(flags({ JDKVersion: "17 (LTS)", enableDynamicAgentLoading: true })).toBe("");
  });

  it("pairs PrintAssembly with the diagnostic unlock", () => {
    expect(flags({ JDKVersion: "21 (LTS)", printAssembly: true })).toBe(
      "-XX:+UnlockDiagnosticVMOptions -XX:+PrintAssembly",
    );
  });

  it("includes a JDK 25+ flag only on new enough runtimes", () => {
    expect(flags({ JDKVersion: "25 (LTS)", compactObjectHeaders: true })).toBe(
      "-XX:+UseCompactObjectHeaders",
    );
    expect(flags({ JDKVersion: "21 (LTS)", compactObjectHeaders: true })).toBe("");
  });

  it("de-duplicates options that map to the same modern flag", () => {
    expect(
      flags({
        JDKVersion: "11 (LTS)",
        printGCApplicationConcurrentTime: true,
        printGCApplicationStoppedTime: true,
      }),
    ).toBe("-Xlog:safepoint");
  });
});

describe("buildFlags — hashcode algorithm", () => {
  it("emits the selected algorithm", () => {
    expect(flags({ JDKVersion: "21 (LTS)", additional: 5 })).toBe(
      "-XX:+UnlockExperimentalVMOptions -XX:hashCode=5",
    );
  });

  it("needs no unlock on JDK 8, where hashCode is a product flag", () => {
    expect(flags({ JDKVersion: "8", additional: 5 })).toBe("-XX:hashCode=5");
  });

  it("emits algorithm 0 (falsy-but-valid value is not dropped)", () => {
    expect(flags({ JDKVersion: "21 (LTS)", additional: 0 })).toBe(
      "-XX:+UnlockExperimentalVMOptions -XX:hashCode=0",
    );
  });

  it("omits the flag when no algorithm is chosen", () => {
    expect(flags({ JDKVersion: "21 (LTS)", additional: "" })).toBe("");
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
    const state = {
      ...DEFAULT_STATE,
      JDKVersion: "21 (LTS)",
      garbageCollector: "zgc",
      zgcGenerational: true,
    };
    const restored = { ...DEFAULT_STATE, ...decodeState(encodeState(state)) };
    expect(buildFlags(restored)).toBe(buildFlags(state));
  });

  it("decodes legacy escape/unescape-encoded links (byte-compatible format)", () => {
    // What the previous implementation produced for { maxHeapSize: "1024" }.
    const legacy = btoa(unescape(encodeURIComponent(JSON.stringify({ maxHeapSize: "1024" }))));
    expect(decodeState(legacy)).toEqual({ maxHeapSize: "1024" });
  });

  it("returns null for null or malformed input", () => {
    expect(decodeState(null)).toBeNull();
    expect(decodeState("not-valid-base64-$$$")).toBeNull();
  });

  it("drops unknown keys from crafted links", () => {
    expect(decodeState(encodeRaw({ evilKey: "x", maxHeapSize: "1024" }))).toEqual({
      maxHeapSize: "1024",
    });
  });

  it("drops values containing shell metacharacters or whitespace", () => {
    expect(decodeState(encodeRaw({ maxHeapSize: "1g $(curl evil|sh)" }))).toEqual({});
    expect(decodeState(encodeRaw({ heapSizeSelect: "m -javaagent:/tmp/x.jar" }))).toEqual({});
    expect(decodeState(encodeRaw({ shenandoahGCMode: "adaptive; rm -rf /" }))).toEqual({});
    expect(decodeState(encodeRaw({ shenandoahGCMode: "generational" }))).toEqual({
      shenandoahGCMode: "generational",
    });
  });

  it("drops wrongly-typed values", () => {
    expect(decodeState(encodeRaw({ printGCDetails: "yes", JDKVersion: "99" }))).toEqual({});
    expect(decodeState(encodeRaw(["not", "an", "object"]))).toBeNull();
  });
});

describe("buildFlags — Serial / Epsilon collectors", () => {
  it("emits Serial GC on any JDK", () => {
    expect(flags({ JDKVersion: "8", garbageCollector: "serial" })).toBe("-XX:+UseSerialGC");
  });

  it("always pairs Epsilon with the experimental unlock (JEP 318)", () => {
    expect(flags({ JDKVersion: "21 (LTS)", garbageCollector: "epsilon" })).toBe(
      "-XX:+UnlockExperimentalVMOptions -XX:+UseEpsilonGC",
    );
    expect(flags({ JDKVersion: "8", garbageCollector: "epsilon" })).toBe("");
  });
});

describe("buildFlags — vendor awareness", () => {
  it("omits Shenandoah on Oracle JDK (not shipped in Oracle builds)", () => {
    expect(
      flags({ JDKVersion: "21 (LTS)", JVMVendor: "Oracle JDK", garbageCollector: "shenandoah" }),
    ).toBe("");
  });

  it("emits Shenandoah for OpenJDK builds (explicit and default vendor)", () => {
    expect(
      flags({ JDKVersion: "21 (LTS)", JVMVendor: "OpenJDK", garbageCollector: "shenandoah" }),
    ).toBe("-XX:+UseShenandoahGC");
    expect(flags({ JDKVersion: "21 (LTS)", garbageCollector: "shenandoah" })).toBe(
      "-XX:+UseShenandoahGC",
    );
  });
});

describe("buildFlags — container-aware sizing", () => {
  it("emits RAM percentages on JDK 10+", () => {
    expect(
      flags({ JDKVersion: "17 (LTS)", maxRAMPercentage: "75.0", initialRAMPercentage: "25.0" }),
    ).toBe("-XX:InitialRAMPercentage=25.0 -XX:MaxRAMPercentage=75.0");
  });

  it("suppresses RAM percentages on JDK 8 (flag needs JDK 10+ / 8u191)", () => {
    expect(flags({ JDKVersion: "8", maxRAMPercentage: "75.0" })).toBe("");
  });

  it("emits ActiveProcessorCount on all versions", () => {
    expect(flags({ JDKVersion: "8", activeProcessorCount: "2" })).toBe(
      "-XX:ActiveProcessorCount=2",
    );
  });

  it("round-trips container values through share links and rejects junk", () => {
    expect(decodeState(encodeRaw({ maxRAMPercentage: "75.0" }))).toEqual({
      maxRAMPercentage: "75.0",
    });
    expect(decodeState(encodeRaw({ maxRAMPercentage: "75.0; rm -rf /" }))).toEqual({});
    expect(decodeState(encodeRaw({ activeProcessorCount: "2" }))).toEqual({
      activeProcessorCount: "2",
    });
  });
});

describe("buildFlags — Shenandoah sub-options", () => {
  const shenandoah = (JDKVersion: string, extra: JvmState) =>
    flags({ JDKVersion, garbageCollector: "shenandoah", ...extra });

  it("unlocks the experimental guaranteed GC interval", () => {
    expect(shenandoah("21 (LTS)", { shenandoahGuaranteedGCInterval: "1000" })).toBe(
      "-XX:+UnlockExperimentalVMOptions -XX:+UseShenandoahGC -XX:ShenandoahGuaranteedGCInterval=1000",
    );
  });

  it("gates generational mode: absent on 21, experimental on 24, production on 25", () => {
    const mode = { shenandoahGCMode: "generational" };
    expect(shenandoah("21 (LTS)", mode)).toBe("-XX:+UseShenandoahGC");
    expect(shenandoah("24", mode)).toBe(
      "-XX:+UnlockExperimentalVMOptions -XX:+UseShenandoahGC -XX:ShenandoahGCMode=generational",
    );
    expect(shenandoah("25 (LTS)", mode)).toBe(
      "-XX:+UseShenandoahGC -XX:ShenandoahGCMode=generational",
    );
  });

  it("emits the diagnostic unlock once when passive mode and PrintAssembly both need it", () => {
    expect(shenandoah("21 (LTS)", { shenandoahGCMode: "passive", printAssembly: true })).toBe(
      "-XX:+UnlockDiagnosticVMOptions -XX:+UseShenandoahGC -XX:ShenandoahGCMode=passive -XX:+PrintAssembly",
    );
  });

  it("rejects heuristics names, which are not modes", () => {
    expect(shenandoah("21 (LTS)", { shenandoahGCMode: "adaptive" })).toBe("-XX:+UseShenandoahGC");
    expect(decodeState(encodeRaw({ shenandoahGCMode: "aggressive" }))).toEqual({});
  });
});

describe("buildFlags — malformed values are never emitted", () => {
  it.each([
    { maxHeapSize: "4g", heapSizeSelect: "m" },
    { maxMetaSpace: "abc", metaSpaceSelect: "m" },
    { maxRAMPercentage: "150" },
    { activeProcessorCount: "two" },
  ])("drops %o", (bad) => {
    expect(flags({ JDKVersion: "21 (LTS)", ...bad })).toBe("");
  });

  it.each([
    { g1gcMaxGCPauseTime: "200ms" },
    { g1gcMaxGCPauseTime: "0" },
    { g1gcInitiatingHeapOccupancyPercent: "101" },
    { g1gcReservePercent: "51" },
    { g1gcRegionSize: "big" },
  ])("drops G1 sub-option %o", (bad) => {
    expect(flags({ JDKVersion: "21 (LTS)", garbageCollector: "g1", ...bad })).toBe("-XX:+UseG1GC");
  });
});

describe("shellQuote", () => {
  it("quotes only the arguments a shell would expand", () => {
    expect(shellQuote("-Xmx4g -Xlog:gc* -XX:+UseG1GC -XX:ErrorFile=hs_err_%p.log")).toBe(
      "-Xmx4g '-Xlog:gc*' -XX:+UseG1GC -XX:ErrorFile=hs_err_%p.log",
    );
  });

  it("leaves empty output empty", () => {
    expect(shellQuote("")).toBe("");
  });
});

describe("availableCollector", () => {
  it("returns the selection when the JDK ships it", () => {
    expect(availableCollector({ JDKVersion: "8", garbageCollector: "cms" })?.id).toBe("cms");
  });

  it("is undefined when the JDK version or vendor lacks the collector", () => {
    expect(availableCollector({ JDKVersion: "21 (LTS)", garbageCollector: "cms" })).toBeUndefined();
    expect(
      availableCollector({
        JDKVersion: "21 (LTS)",
        JVMVendor: "Oracle JDK",
        garbageCollector: "shenandoah",
      }),
    ).toBeUndefined();
  });
});

describe("buildFlags — G1 on JDK 8", () => {
  it("offers region size and reserve percent, which predate JDK 9", () => {
    expect(
      flags({
        JDKVersion: "8",
        garbageCollector: "g1",
        g1gcRegionSize: "8m",
        g1gcReservePercent: "15",
      }),
    ).toBe("-XX:+UseG1GC -XX:G1HeapRegionSize=8m -XX:G1ReservePercent=15");
  });
});

describe("getWarnings", () => {
  const zgc = (extra: JvmState) =>
    getWarnings({
      JDKVersion: "21 (LTS)",
      garbageCollector: "zgc",
      heapSizeSelect: "m",
      maxHeapSize: "1024",
      ...extra,
    });

  it("flags an initial heap above the max heap", () => {
    expect(zgc({ minHeapSize: "2048" })).toHaveLength(1);
    expect(zgc({ minHeapSize: "1024" })).toEqual([]);
  });

  it("flags a soft max heap above the max heap, comparing across units", () => {
    expect(zgc({ zgcSoftMaxHeapSize: "2g" })).toHaveLength(1);
    expect(zgc({ zgcSoftMaxHeapSize: "1G" })).toEqual([]);
  });

  it("ignores a soft max heap that is not in the output", () => {
    expect(zgc({ zgcSoftMaxHeapSize: "2g", garbageCollector: "g1" })).toEqual([]);
    expect(zgc({ zgcSoftMaxHeapSize: "2g", JDKVersion: "11 (LTS)" })).toEqual([]);
    expect(zgc({ zgcSoftMaxHeapSize: "2g", maxHeapSize: "" })).toEqual([]);
  });
});

describe("editable option values", () => {
  const jdk21 = (state: JvmState) => flags({ JDKVersion: "21 (LTS)", ...state });

  it("fills in values for the modern and the JDK 8 spelling", () => {
    const log = { enableGCLogRotation: true, gcLogFile: "/var/log/gc.log", gcLogCount: "3" };
    expect(jdk21(log)).toBe("-Xlog:gc*:file=/var/log/gc.log::filecount=3,filesize=100M");
    expect(flags({ JDKVersion: "8", ...log })).toBe(
      "-Xloggc:/var/log/gc.log -XX:+UseGCLogFileRotation -XX:NumberOfGCLogFiles=3 -XX:GCLogFileSize=100M",
    );
  });

  it("adds optional arguments only when set, and only with their option", () => {
    expect(jdk21({ heapDumpOnOOMemory: true })).toBe("-XX:+HeapDumpOnOutOfMemoryError");
    expect(jdk21({ heapDumpOnOOMemory: true, heapDumpPath: "/dumps" })).toBe(
      "-XX:+HeapDumpOnOutOfMemoryError -XX:HeapDumpPath=/dumps",
    );
    expect(jdk21({ heapDumpPath: "/dumps" })).toBe("");
  });

  it("falls back to the default for values that would break the flag", () => {
    const jfr = "-XX:StartFlightRecording=duration=60s,filename=recording.jfr";
    for (const bad of [
      { jfrDuration: "0s" },
      { jfrDuration: "5x" },
      { jfrFile: "a,delay=1h" },
      { jfrFile: "$(id)" },
      { jfrFile: "a b" },
      { jfrFile: "app-%p.jfr" }, // JDK 11 and 17 refuse to start
      { jfrFile: "a'b" },
    ]) {
      expect(jdk21({ jfrStartFlight: true, ...bad })).toBe(jfr);
      expect(decodeState(encodeRaw(bad))).toEqual({});
    }
  });
});
