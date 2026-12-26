import { DEFAULT_STATE, parseBaseVersion, type JvmState } from "./jvm";

export interface Preset {
  id: string;
  name: string;
  description: string;
  /** Settings for this JDK, on top of the defaults. */
  settings: (baseVersion: number) => JvmState;
  /** What the person still has to decide on this JDK. */
  note: (baseVersion: number) => string;
}

// GC logs go to standard output: on JDK 9+ a log file in a missing or read-only
// folder stops the JVM from starting, and a preset cannot know which exist.
const diagnostics = { verboseGC: true, heapDumpOnOOMemory: true, exitOnOOMemory: true };

export const PRESETS: Preset[] = [
  {
    id: "container",
    name: "Container web service",
    description: "Balanced G1, with the heap sized from the container's memory limit.",
    // Not emitted on JDK 8, but takes effect if a later JDK is selected.
    settings: () => ({ ...diagnostics, garbageCollector: "g1", maxRAMPercentage: "75" }),
    note: (v) =>
      v >= 10
        ? "The heap may use 75% of the container's memory. Lower it if the app uses a lot of memory outside the heap."
        : "Set a maximum heap below the container's memory limit.",
  },
  {
    id: "latency",
    name: "Low latency",
    description: "Shortest pauses, at some cost in CPU and memory.",
    // ZGC is missing on JDK 8 and still experimental on 11.
    settings: (v) =>
      v >= 17
        ? { ...diagnostics, garbageCollector: "zgc", zgcGenerational: true }
        : { ...diagnostics, garbageCollector: "g1", g1gcMaxGCPauseTime: "100" },
    note: (v) =>
      v >= 17
        ? "Set a maximum heap with room to spare: ZGC needs free memory while it collects."
        : "Uses G1 with a 100 ms pause target. ZGC pauses are far shorter, but need JDK 17 or later here.",
  },
  {
    id: "batch",
    name: "Batch job",
    description: "Most work per CPU second, with longer pauses.",
    settings: () => ({ ...diagnostics, garbageCollector: "parallel" }),
    note: () => "Set a maximum heap: by default the JVM uses only a quarter of the memory.",
  },
];

/** The preset's full state. Keeps the JDK and vendor, and replaces everything else. */
export function applyPreset(preset: Preset, current: JvmState): JvmState {
  const { JDKVersion, JVMVendor } = current;
  return {
    ...DEFAULT_STATE,
    JDKVersion,
    ...(JVMVendor && { JVMVendor }),
    ...preset.settings(parseBaseVersion(JDKVersion)),
  };
}
