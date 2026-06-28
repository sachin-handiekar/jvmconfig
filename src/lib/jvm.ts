/**
 * JVM flag engine — pure, data-driven logic for turning UI state into a
 * command-line argument string. Kept free of React so it can be unit-tested
 * in isolation. The single source of truth for available flags is
 * `src/data/jvm-data.json`.
 */
import _rawData from "@/data/jvm-data.json";

/** Data model types for jvm-data.json */
export interface JvmFlagOption {
  id: string;
  text: string;
  value: string;
  tooltip?: string;
  legacyValue?: string;
  minVersion?: number;
  maxVersion?: number;
}

export interface GcSubOption {
  id: string;
  text: string;
  value: string;
  tooltip?: string;
  minVersion?: number;
  maxVersion?: number;
}

export interface GarbageCollectorDef {
  id: string;
  value: string;
  text: string;
  minVersion?: number;
  maxVersion?: number;
  optionsTitle?: string;
  options?: GcSubOption[];
}

export interface OptionGroup {
  id: string;
  children: JvmFlagOption[];
}

export interface JvmData {
  JVMVendor: {
    id: string;
    children: { value: string; disabled?: boolean }[];
    tooltip: string;
  };
  JDKVersion: {
    id: string;
    children: { value: string }[];
    tooltip: string;
  };
  debugging: OptionGroup;
  performance: OptionGroup;
  garbageCollector: {
    id: string;
    text: string;
    children: GarbageCollectorDef[];
  };
  additional: {
    id: string;
    text: string;
    children: { id: string; value: string | number; text: string }[];
  };
  configuration: Record<string, string>;
}

export const data = _rawData as unknown as JvmData;
export const cfg = data.configuration;

// State values are heterogeneous (strings for inputs, booleans for checkboxes).
// A fully discriminated union per key is impractical given the data-driven nature.
export type JvmState = Record<string, any>;

export const DEFAULT_STATE: JvmState = {
  JDKVersion: "21 (LTS)",
  heapSizeSelect: "m",
  permSizeSelect: "m",
  metaSpaceSelect: "m",
  garbageCollector: "g1",
};

export function encodeState(state: JvmState): string {
  const trimmed: JvmState = {};
  for (const [k, v] of Object.entries(state)) {
    if (v === "" || v == null || v === false) continue;
    if (DEFAULT_STATE[k] === v) continue;
    trimmed[k] = v;
  }
  return Object.keys(trimmed).length
    ? btoa(unescape(encodeURIComponent(JSON.stringify(trimmed))))
    : "";
}

export function decodeState(raw: string | null): JvmState | null {
  if (!raw) return null;
  try {
    return JSON.parse(decodeURIComponent(escape(atob(raw))));
  } catch {
    return null;
  }
}

export function parseBaseVersion(v: string): number {
  return parseInt(v.split(/[\s/]/)[0], 10);
}

export function buildFlags(state: JvmState): string {
  const baseVersion = parseBaseVersion(state.JDKVersion || "8");
  const usePerm = baseVersion <= 7;
  const useMeta = baseVersion >= 8;

  const parts: string[] = [];

  if (state.minHeapSize) parts.push(cfg.minHeapSize + state.minHeapSize + (state.heapSizeSelect || ""));
  if (state.maxHeapSize) parts.push(cfg.maxHeapSize + state.maxHeapSize + (state.heapSizeSelect || ""));

  if (usePerm) {
    if (state.defaultPermSize) parts.push(cfg.defaultPermSize + state.defaultPermSize + (state.permSizeSelect || ""));
    if (state.maxPermSize) parts.push(cfg.maxPermSize + state.maxPermSize + (state.permSizeSelect || ""));
  } else if (useMeta) {
    if (state.defaultMetaSpace) parts.push(cfg.defaultMetaspace + state.defaultMetaSpace + (state.metaSpaceSelect || ""));
    if (state.maxMetaSpace) parts.push(cfg.maxMetaSpace + state.maxMetaSpace + (state.metaSpaceSelect || ""));
  }

  // GC
  const gc = state.garbageCollector;
  if (gc && gc !== "default") {
    const gcDef = data.garbageCollector.children.find((c) => c.id === gc);
    if (gcDef) {
      const versionOk =
        (!gcDef.minVersion || baseVersion >= gcDef.minVersion) &&
        (!gcDef.maxVersion || baseVersion <= gcDef.maxVersion);
      if (versionOk) {
        if (cfg[gc]) parts.push(cfg[gc]);
        (gcDef.options || []).forEach((opt) => {
          const val = state[opt.id];
          if (!val) return;
          if (opt.minVersion && baseVersion < opt.minVersion) return;
          if (opt.maxVersion && baseVersion > opt.maxVersion) return;
          if (typeof val === "boolean") parts.push(opt.value);
          else parts.push(opt.value + val);
        });
      }
    }
  }

  // Debugging + Performance checkboxes
  const visit = (group: OptionGroup) => {
    group.children.forEach((c) => {
      if (!state[c.id]) return;
      if (c.minVersion && baseVersion < c.minVersion) return;
      if (c.maxVersion && baseVersion > c.maxVersion) return;
      parts.push(c.legacyValue && baseVersion < (c.minVersion ?? 9) ? c.legacyValue : c.value);
    });
  };
  visit(data.debugging);
  visit(data.performance);

  if (state.additional !== "" && state.additional !== undefined && state.additional !== null) {
    parts.push(cfg.hashCodeAlgo + state.additional);
  }

  return `-server ${parts.filter(Boolean).join(" ")}`.trim();
}
