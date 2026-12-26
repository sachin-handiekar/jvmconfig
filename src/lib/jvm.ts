/**
 * JVM flag engine — pure, data-driven logic for turning UI state into a
 * command-line argument string. Kept free of React so it can be unit-tested
 * in isolation. The single source of truth for available flags is
 * `src/data/jvm-data.json`.
 */
import { z } from "zod";
import _rawData from "@/data/jvm-data.json";

/** Data model types for jvm-data.json */
/** How a typed value is validated and described. */
export interface ValueSpec {
  /** Accepted input: an integer, a size (8m), a duration (60s) or a file path. */
  type?: "number" | "size" | "duration" | "path";
  /** For `type: "path"`: false if %p and %t stop some JDKs from starting. */
  allowPattern?: boolean;
  /** Inclusive bounds for `type: "number"`. */
  min?: number;
  max?: number;
  /** Fixed set of accepted values; rendered as a dropdown. */
  choices?: GcSubOptionChoice[];
}

/** An editable part of a checkbox option, written as {id} in its value. */
export interface OptionParam extends ValueSpec {
  id: string;
  text: string;
  help?: string;
  /** Used while the field is empty. Required unless `append` is set. */
  default?: string;
  /** Instead of filling a placeholder, add this argument when the field is set. */
  append?: string;
}

export interface JvmFlagOption {
  /** Heading the option is listed under. */
  section?: string;
  params?: OptionParam[];
  id: string;
  text: string;
  value: string;
  tooltip?: string;
  legacyValue?: string;
  minVersion?: number;
  maxVersion?: number;
}

/** Unlock flag HotSpot demands before it accepts an experimental/diagnostic option. */
export type UnlockKind = "experimental" | "diagnostic";

export interface GcSubOptionChoice {
  value: string;
  text: string;
  minVersion?: number;
  maxVersion?: number;
  unlock?: UnlockKind;
  /** Highest JDK where `unlock` is still needed (omit when it always is). */
  unlockUntil?: number;
}

export interface GcSubOption extends ValueSpec {
  /** What the JVM uses when unset. Checked in jvm.smoke.test.ts. */
  default?: string;
  id: string;
  text: string;
  value: string;
  tooltip?: string;
  minVersion?: number;
  maxVersion?: number;
  unlock?: UnlockKind;
}

export interface GarbageCollectorDef {
  id: string;
  value: string;
  text: string;
  minVersion?: number;
  maxVersion?: number;
  /** Highest JDK where the collector still needs -XX:+UnlockExperimentalVMOptions. */
  experimentalUntil?: number;
  /** Collector is experimental on every JDK (e.g. Epsilon) — always unlock. */
  experimental?: boolean;
  /** JDK distributions that do not ship this collector (e.g. Shenandoah on Oracle JDK). */
  excludedVendors?: string[];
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
    /** First JDK where -XX:hashCode needs -XX:+UnlockExperimentalVMOptions. */
    experimentalSince: number;
    children: { id: string; value: string | number; text: string }[];
  };
  configuration: Record<string, string>;
}

export const data = _rawData as unknown as JvmData;
export const cfg = data.configuration;

export const DEFAULT_VENDOR = data.JVMVendor.children[0].value;

export function isCollectorAvailable(gcDef: GarbageCollectorDef, vendor: string | undefined) {
  return !gcDef.excludedVendors?.includes(vendor || DEFAULT_VENDOR);
}

/**
 * The selected collector when the chosen JDK and vendor ship it, otherwise
 * undefined. The selection itself stays in state, so switching back restores it.
 */
export function availableCollector(state: JvmState): GarbageCollectorDef | undefined {
  const baseVersion = parseBaseVersion(state.JDKVersion || "8");
  return data.garbageCollector.children.find(
    (c) =>
      c.id === state.garbageCollector &&
      isInVersionRange(c, baseVersion) &&
      isCollectorAvailable(c, state.JVMVendor),
  );
}

// State values are heterogeneous (strings for inputs, booleans for checkboxes).
// A fully discriminated union per key is impractical given the data-driven nature.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type JvmState = Record<string, any>;

export const DEFAULT_STATE: JvmState = {
  JDKVersion: "21 (LTS)",
  heapSizeSelect: "m",
  metaSpaceSelect: "m",
  garbageCollector: "g1",
};

/** GC sub-options whose value is a complete flag (no `=` suffix) are on/off toggles. */
export function isToggleOption(value: string): boolean {
  return !value.endsWith("=");
}

const UNLOCK_FLAGS: Record<UnlockKind, string> = {
  experimental: "-XX:+UnlockExperimentalVMOptions",
  diagnostic: "-XX:+UnlockDiagnosticVMOptions",
};

export function isInVersionRange(
  range: { minVersion?: number; maxVersion?: number },
  baseVersion: number,
): boolean {
  return (
    (!range.minVersion || baseVersion >= range.minVersion) &&
    (!range.maxVersion || baseVersion <= range.maxVersion)
  );
}

// --- URL state encoding -----------------------------------------------------
// Base64 of UTF-8 JSON. Byte-compatible with the legacy
// btoa(unescape(encodeURIComponent(...))) encoding, so old share links keep working.

function toBase64(text: string): string {
  let binary = "";
  for (const byte of new TextEncoder().encode(text)) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary);
}

function fromBase64(b64: string): string {
  return new TextDecoder().decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));
}

// Decoded URL state is attacker-controllable (shared links) and its values are
// concatenated verbatim into a command line the user is invited to copy into a
// shell — so every key and value is validated against this whitelist and
// anything unknown or malformed is dropped.
const sizeNumber = z.string().regex(/^\d{1,7}$/);
const sizeUnit = z.enum(["k", "m", "g"]);
// Free-text sub-option values: no whitespace or shell metacharacters, so a
// value can never escape its argument.
const optionText = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/);

function asEnum(values: string[]) {
  return z.enum(values as [string, ...string[]]);
}

// The characters every JDK accepts in -Xloggc, the strictest user of paths. That
// also rules out shell syntax, and the ":" and "," that separate -Xlog and
// StartFlightRecording settings. HotSpot expands %p (process id) and %t (time).
const plainPath = z.string().regex(/^[A-Za-z0-9_./][A-Za-z0-9_./-]{0,254}$/);
const patternPath = z
  .string()
  .max(255)
  .regex(/^(?!-)(?:[A-Za-z0-9_./-]|%[pt])+$/);

function valueValidator(option: ValueSpec): z.ZodType {
  if (option.choices) return asEnum(option.choices.map((c) => c.value));
  if (option.type === "size") return z.string().regex(/^[1-9]\d{0,6}[kmgKMG]$/);
  if (option.type === "duration") return z.string().regex(/^[1-9]\d{0,5}[smhd]$/);
  if (option.type === "path") return option.allowPattern === false ? plainPath : patternPath;
  if (option.type === "number") {
    const { min = 0, max = Infinity } = option;
    return z
      .string()
      .regex(/^\d{1,9}$/)
      .refine((v) => Number(v) >= min && Number(v) <= max);
  }
  return optionText;
}

const stateValidators: Record<string, z.ZodType> = {
  JDKVersion: asEnum(data.JDKVersion.children.map((c) => c.value)),
  JVMVendor: asEnum(data.JVMVendor.children.map((c) => c.value)),
  garbageCollector: asEnum(data.garbageCollector.children.map((c) => c.id)),
  heapSizeSelect: sizeUnit,
  metaSpaceSelect: sizeUnit,
  minHeapSize: sizeNumber,
  maxHeapSize: sizeNumber,
  defaultMetaSpace: sizeNumber,
  maxMetaSpace: sizeNumber,
  initialRAMPercentage: z.string().regex(/^(100|\d{1,2}(\.\d{1,2})?)$/),
  maxRAMPercentage: z.string().regex(/^(100|\d{1,2}(\.\d{1,2})?)$/),
  activeProcessorCount: z.string().regex(/^\d{1,3}$/),
  additional: z.union([z.literal(""), z.string().regex(/^[0-5]$/), z.number().int().min(0).max(5)]),
};
for (const option of [...data.debugging.children, ...data.performance.children]) {
  stateValidators[option.id] = z.boolean();
  for (const param of option.params ?? []) stateValidators[param.id] = valueValidator(param);
}
for (const gcDef of data.garbageCollector.children) {
  for (const option of gcDef.options ?? []) {
    stateValidators[option.id] = isToggleOption(option.value)
      ? z.boolean()
      : valueValidator(option);
  }
}

/** Whether a non-empty value for `key` is one the JVM can accept. */
export function isValidValue(key: string, value: unknown): boolean {
  return stateValidators[key]?.safeParse(value).success ?? false;
}

export function encodeState(state: JvmState): string {
  const trimmed: JvmState = {};
  for (const [k, v] of Object.entries(state)) {
    if (v === "" || v == null || v === false) continue;
    if (DEFAULT_STATE[k] === v) continue;
    trimmed[k] = v;
  }
  return Object.keys(trimmed).length ? toBase64(JSON.stringify(trimmed)) : "";
}

export function decodeState(raw: string | null): JvmState | null {
  if (!raw) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(fromBase64(raw));
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return null;
  const clean: JvmState = {};
  for (const [k, v] of Object.entries(parsed)) {
    if (isValidValue(k, v)) clean[k] = v;
  }
  return clean;
}

export function parseBaseVersion(v: string): number {
  return parseInt(v.split(/[\s/]/)[0], 10);
}

/** The option's arguments for this JDK, with its editable parts filled in. */
export function renderOption(option: JvmFlagOption, state: JvmState, baseVersion: number): string {
  const isLegacy = !!option.minVersion && baseVersion < option.minVersion;
  let rendered = (isLegacy && option.legacyValue) || option.value;
  for (const param of option.params ?? []) {
    const value = state[param.id];
    const valid = value && isValidValue(param.id, value);
    if (!param.append) {
      rendered = rendered.replaceAll(`{${param.id}}`, () => (valid ? value : param.default));
    } else if (valid) {
      rendered += ` ${param.append}${value}`;
    }
  }
  return rendered;
}

/**
 * Assemble the argument string. Malformed values (e.g. "4g" typed into a field
 * that has its own unit selector) are left out: emitting them would produce a
 * command line the JVM refuses to start with.
 */
export function buildFlags(rawState: JvmState): string {
  const baseVersion = parseBaseVersion(rawState.JDKVersion || "8");
  const state: JvmState = Object.fromEntries(
    Object.entries(rawState).filter(([k, v]) => k === "JDKVersion" || isValidValue(k, v)),
  );

  const parts: string[] = [];
  // HotSpot requires unlock flags to precede the options they unlock, so they
  // are collected separately and emitted first.
  const unlocks = new Set<string>();

  if (state.minHeapSize)
    parts.push(cfg.minHeapSize + state.minHeapSize + (state.heapSizeSelect || ""));
  if (state.maxHeapSize)
    parts.push(cfg.maxHeapSize + state.maxHeapSize + (state.heapSizeSelect || ""));

  // All supported JDKs (8+) use Metaspace; PermGen ended with JDK 7.
  if (state.defaultMetaSpace)
    parts.push(cfg.defaultMetaspace + state.defaultMetaSpace + (state.metaSpaceSelect || ""));
  if (state.maxMetaSpace)
    parts.push(cfg.maxMetaSpace + state.maxMetaSpace + (state.metaSpaceSelect || ""));

  // Container-aware sizing. RAM percentages need JDK 10+ (backported to 8u191,
  // which we can't detect, so gate at 10); note they are ignored when -Xmx is set.
  if (baseVersion >= 10) {
    if (state.initialRAMPercentage)
      parts.push(cfg.initialRAMPercentage + state.initialRAMPercentage);
    if (state.maxRAMPercentage) parts.push(cfg.maxRAMPercentage + state.maxRAMPercentage);
  }
  if (state.activeProcessorCount) parts.push(cfg.activeProcessorCount + state.activeProcessorCount);

  // GC
  const gcDef = availableCollector(state);
  if (gcDef && gcDef.id !== "default") {
    if (gcDef.experimental || (gcDef.experimentalUntil && baseVersion <= gcDef.experimentalUntil)) {
      unlocks.add(UNLOCK_FLAGS.experimental);
    }
    if (cfg[gcDef.id]) parts.push(cfg[gcDef.id]);
    (gcDef.options || []).forEach((opt) => {
      const val = state[opt.id];
      if (!val) return;
      if (!isInVersionRange(opt, baseVersion)) return;
      const choice = opt.choices?.find((c) => c.value === val);
      if (choice) {
        if (!isInVersionRange(choice, baseVersion)) return;
        if (choice.unlock && baseVersion <= (choice.unlockUntil ?? Infinity))
          unlocks.add(UNLOCK_FLAGS[choice.unlock]);
      }
      if (opt.unlock) unlocks.add(UNLOCK_FLAGS[opt.unlock]);
      if (typeof val === "boolean") parts.push(opt.value);
      else parts.push(opt.value + val);
    });
  }

  // Debugging + Performance checkboxes. Below an option's minVersion the
  // pre-unified-logging legacy form is emitted when one exists (JDK 8 support).
  const visit = (group: OptionGroup) => {
    group.children.forEach((c) => {
      if (!state[c.id]) return;
      if (c.maxVersion && baseVersion > c.maxVersion) return;
      if (c.minVersion && baseVersion < c.minVersion && !c.legacyValue) return;
      parts.push(renderOption(c, state, baseVersion));
    });
  };
  visit(data.debugging);
  visit(data.performance);

  if (state.additional !== "" && state.additional !== undefined && state.additional !== null) {
    if (baseVersion >= data.additional.experimentalSince) unlocks.add(UNLOCK_FLAGS.experimental);
    parts.push(cfg.hashCodeAlgo + state.additional);
  }

  // De-duplicate: several options can map to the same modern flag
  // (e.g. both safepoint-timing checkboxes emit -Xlog:safepoint on JDK 9+), and
  // some values bundle an unlock flag that may already have been emitted.
  const args = [...unlocks, ...parts].flatMap((p) => p.split(" "));
  return [...new Set(args.filter(Boolean))].join(" ");
}

/**
 * Quote the arguments a shell would otherwise interpret. zsh, the macOS default,
 * aborts with "no matches found" on an unquoted -Xlog:gc*.
 */
export function shellQuote(flags: string): string {
  return flags
    .split(" ")
    .map((arg) => (/^[\w@%+=:,./-]*$/.test(arg) ? arg : `'${arg.replaceAll("'", `'\\''`)}'`))
    .join(" ");
}

const UNIT_BYTES: Record<string, number> = { k: 1024, m: 1024 ** 2, g: 1024 ** 3 };

/** Problems between individually valid options that stop the JVM from starting. */
export function getWarnings(state: JvmState): string[] {
  const heapBytes = (key: string) =>
    state[key] && isValidValue(key, state[key])
      ? Number(state[key]) * (UNIT_BYTES[state.heapSizeSelect] ?? 1)
      : undefined;
  const min = heapBytes("minHeapSize");
  const max = heapBytes("maxHeapSize");
  const warnings: string[] = [];

  if (min !== undefined && max !== undefined && min > max) {
    warnings.push(
      "Initial heap (-Xms) is larger than max heap (-Xmx), so the JVM will refuse to start.",
    );
  }

  const baseVersion = parseBaseVersion(state.JDKVersion || "8");
  const softMaxOption = availableCollector(state)?.options?.find(
    (o) => o.id === "zgcSoftMaxHeapSize" && isInVersionRange(o, baseVersion),
  );
  const softMax = state.zgcSoftMaxHeapSize;
  if (softMaxOption && max !== undefined && softMax && isValidValue(softMaxOption.id, softMax)) {
    const bytes = parseInt(softMax, 10) * UNIT_BYTES[softMax.slice(-1).toLowerCase()];
    if (bytes > max) {
      warnings.push(
        "Soft max heap (-XX:SoftMaxHeapSize) is larger than max heap (-Xmx), so the JVM will refuse to start.",
      );
    }
  }
  return warnings;
}
