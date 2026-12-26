/**
 * Reads an existing command line, reports how the chosen JDK treats each JVM
 * argument, and maps the ones the form supports to form state.
 *
 * -XX flags are looked up in hotspot-flags.json, which is generated from real
 * JVMs (scripts/build-flag-table.mjs). OTHER_OPTIONS below covers the rest.
 */
import {
  cfg,
  data,
  DEFAULT_VENDOR,
  isCollectorAvailable,
  isInVersionRange,
  isToggleOption,
  isValidValue,
  parseBaseVersion,
  type JvmState,
} from "./jvm";

export interface FlagTable {
  versions: number[];
  /** "b" (boolean) or "v" (value), then one status per version. See statusOf(). */
  flags: Record<string, string>;
}

/** fatal: the JVM refuses to start. ignored: accepted but has no effect. */
export type Verdict = "ok" | "deprecated" | "ignored" | "fatal" | "unknown";

export interface ImportedArg {
  arg: string;
  verdict: Verdict;
  note?: string;
  /** The form can represent this argument (or its modern replacement). */
  inForm: boolean;
}

export interface ImportResult {
  args: ImportedArg[];
  /** Form state for everything marked `inForm`, for the same JDK and vendor. */
  state: JvmState;
}

const UNLOCK_FLAG = /^-XX:\+Unlock(Experimental|Diagnostic)VMOptions$/;

interface OtherOption {
  pattern: RegExp;
  /** First and last JDK that accept it. */
  from?: number;
  until?: number;
  deprecatedFrom?: number;
  ignoredFrom?: number;
  note?: string;
}

/** Options outside -XX. Checked against real JVMs in jvm.smoke.test.ts. */
const OTHER_OPTIONS: OtherOption[] = [
  { pattern: /^-Xloggc:/, deprecatedFrom: 9, note: "Use -Xlog:gc:file= on JDK 9+." },
  { pattern: /^-Xlog(:|$)/, from: 9, note: "Unified logging needs JDK 9 or later." },
  { pattern: /^-Xincgc$/, until: 8, note: "Selected the CMS collector, which was removed." },
  { pattern: /^-Xconcgc$/, until: 11, note: "Selected the CMS collector, which was removed." },
  { pattern: /^-Xbootclasspath\/p:/, until: 8, note: "Use --patch-module instead." },
  { pattern: /^-Xverify:/, deprecatedFrom: 13, until: 26 },
  { pattern: /^-Xprof$/, ignoredFrom: 10, note: "Use Flight Recorder instead." },
  { pattern: /^-Xfuture$/, deprecatedFrom: 13, until: 23 },
  { pattern: /^-Xdebug$/, deprecatedFrom: 22, note: "Not needed: -agentlib:jdwp is enough." },
  { pattern: /^-d(32|64)$/, until: 9, note: "Modern JDKs are 64-bit, so just remove it." },
  { pattern: /^-Djava\.(ext|endorsed)\.dirs=/, until: 8, note: "Use the class path instead." },
  {
    pattern: /^-Djava\.security\.manager=allow$/,
    from: 12,
    until: 23,
    note: "Many JDK 8 and 11 builds reject this value, and JDK 24 disabled the Security Manager.",
  },
  {
    pattern: /^-Djava\.security\.manager(?!=disallow)/,
    until: 23,
    note: "The Security Manager was disabled for good in JDK 24.",
  },
  {
    pattern: /^--illegal-access=/,
    from: 9,
    ignoredFrom: 17,
    note: "JDK 9 to 16 only. Use --add-opens on later JDKs.",
  },
  { pattern: /^--(add-(opens|exports|reads|modules)|patch-module|limit-modules)\b/, from: 9 },
  { pattern: /^--enable-preview$/, from: 11 },
  { pattern: /^--enable-native-access=/, from: 17 },
  { pattern: /^--sun-misc-unsafe-memory-access=/, from: 23 },
  { pattern: /^-D/, note: "System property for your application." },
  { pattern: /^-X(ms|mx|mn|ss)\d+[kmgt]?$/i },
  { pattern: /^-X(rs|int|mixed|comp|batch|noclassgc|share:|check:jni|bootclasspath\/a:)/ },
  { pattern: /^-(server|client|esa|dsa|ea|da|enableassertions|disableassertions)\b/ },
  { pattern: /^-(verbose|agentlib|agentpath|javaagent):/ },
];

/** What to use instead of flags that commonly break an upgrade. */
const REPLACEMENTS: Record<string, string> = {
  UseConcMarkSweepGC: "CMS was removed. Consider G1 or ZGC.",
  UseParNewGC: "It belonged to CMS, which was removed. Consider G1 or ZGC.",
  PermSize: "PermGen is gone. Use -XX:MetaspaceSize.",
  MaxPermSize: "PermGen is gone. Use -XX:MaxMetaspaceSize.",
  PrintGC: "Use -Xlog:gc.",
  PrintGCDetails: "Use -Xlog:gc*.",
  PrintGCDateStamps: "Use the time decorator: -Xlog:gc*::time.",
  PrintGCTimeStamps: "Use the uptime decorator: -Xlog:gc*::uptime.",
  PrintTenuringDistribution: "Use -Xlog:gc+age=trace.",
  PrintHeapAtGC: "Use -Xlog:gc+heap=trace.",
  PrintGCCause: "GC causes are always logged with -Xlog:gc.",
  UseGCLogFileRotation: "Use filecount and filesize in -Xlog.",
  NumberOfGCLogFiles: "Use filecount in -Xlog.",
  GCLogFileSize: "Use filesize in -Xlog.",
  UseCGroupMemoryLimitForHeap: "Containers are detected automatically. Use -XX:MaxRAMPercentage.",
  MaxRAMFraction: "Use -XX:MaxRAMPercentage.",
  MinRAMFraction: "Use -XX:MinRAMPercentage.",
  InitialRAMFraction: "Use -XX:InitialRAMPercentage.",
  ZGenerational: "ZGC is always generational from JDK 24.",
  TraceClassLoading: "Use -Xlog:class+load=info.",
  TraceClassUnloading: "Use -Xlog:class+unload=info.",
};

// --- Reading the text -------------------------------------------------------

/** Options whose value is the next argument. */
const TAKES_NEXT =
  /^(-cp|-classpath|--class-path|-p|--module-path|--upgrade-module-path|--add-(opens|exports|reads|modules)|--patch-module)$/;

/** Split like a shell: quotes group, a backslash escapes, a comment ends the line. */
function splitWords(text: string): string[] {
  const words: string[] = [];
  let word = "";
  let inWord = false;
  let quote = "";
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quote) {
      if (c === quote) quote = "";
      else word += c;
    } else if (c === '"' || c === "'") {
      quote = c;
      inWord = true;
    } else if (c === "\\" && /\s/.test(text[i + 1] ?? "")) {
      i += text[i + 1] === "\r" ? 2 : 1; // line continuation
    } else if (/\s/.test(c)) {
      if (inWord) words.push(word);
      word = "";
      inWord = false;
    } else if (c === "#" && !inWord) {
      while (i + 1 < text.length && text[i + 1] !== "\n") i++;
    } else {
      word += c;
      inWord = true;
    }
  }
  if (inWord) words.push(word);
  return words;
}

/**
 * Find the JVM arguments in a command line, @argfile, JAVA_OPTS assignment,
 * Dockerfile instruction or Kubernetes env entry.
 */
export function extractJvmArgs(text: string): string[] {
  const words = splitWords(
    // Exec-form arrays: ["java", "-Xmx1g"]
    text
      .replace(/"\s*,\s*"/g, '" "')
      .replace(/\[\s*"/g, ' "')
      .replace(/"\s*\]/g, '" '),
  ).flatMap((word) => {
    const value = word.replace(/^[A-Za-z_][A-Za-z0-9_]*=(?=\s*-)/, "").trim();
    // A quoted list of flags, as opposed to one flag whose value has spaces
    // (-XX:OnOutOfMemoryError="kill -9 %p").
    return value.startsWith("-")
      ? value.split(/\s+(?=-(?:X|D|-[a-z]|ea|da|esa|server|client|verbose|agent|javaagent))/)
      : [value];
  });

  const args: string[] = [];
  let sawJava = false;
  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    if (/(^|[/\\])java(\.exe)?$/.test(word)) {
      sawJava = true;
    } else if (word === "-jar" || word === "-m" || word === "--module") {
      break; // the rest belongs to the application
    } else if (TAKES_NEXT.test(word)) {
      const value = words[++i];
      if (word.startsWith("--add-") || word === "--patch-module") args.push(`${word}=${value}`);
    } else if (/^--?[A-Za-z]/.test(word)) {
      args.push(word);
    } else if (sawJava && !/^([@$].*|-|[A-Z_]+|.*:)$/.test(word)) {
      break; // main class, not a variable, YAML key or Dockerfile instruction
    }
  }
  return args;
}

// --- Judging each argument --------------------------------------------------

function judge(
  arg: string,
  version: number,
  table: FlagTable,
  unlocked: { e: boolean; d: boolean },
): Omit<ImportedArg, "inForm"> {
  const xx = arg.match(/^-XX:([+-]?)(\w+)/);
  if (!xx) {
    const option = OTHER_OPTIONS.find((o) => o.pattern.test(arg));
    if (!option) return { arg, verdict: "unknown", note: "Not checked by this tool." };
    const { from = 0, until = Infinity, deprecatedFrom, ignoredFrom, note } = option;
    if (version < from) {
      return { arg, verdict: "fatal", note: note ?? `Needs JDK ${from} or later.` };
    }
    if (version > until) return { arg, verdict: "fatal", note: note ?? "Removed." };
    if (ignoredFrom && version >= ignoredFrom) return { arg, verdict: "ignored", note };
    if (deprecatedFrom && version >= deprecatedFrom) return { arg, verdict: "deprecated", note };
    return { arg, verdict: "ok", note: arg.startsWith("-D") ? option.note : undefined };
  }

  const name = xx[2];
  if (UNLOCK_FLAG.test(arg)) return { arg, verdict: "ok" };
  const row = Object.hasOwn(table.flags, name) ? table.flags[name].slice(1) : undefined;
  if (!row) {
    return { arg, verdict: "fatal", note: "No JDK from 8 on has this flag. Check the spelling." };
  }
  const status = row[table.versions.indexOf(version)];
  const replacement = REPLACEMENTS[name];
  if (status === "-") {
    const others = table.versions.filter((_, i) => row[i] !== "-");
    const nearest = others.filter((v) => v < version).at(-1) ?? others[0];
    return {
      arg,
      verdict: "fatal",
      note: replacement ?? `JDK ${nearest} has it, ${version} does not.`,
    };
  }
  if (status === "o")
    return { arg, verdict: "ignored", note: replacement ?? "No longer has any effect." };
  const kind = status.toLowerCase();
  if ((kind === "e" && !unlocked.e) || (kind === "d" && !unlocked.d)) {
    const flag = kind === "e" ? "UnlockExperimentalVMOptions" : "UnlockDiagnosticVMOptions";
    return { arg, verdict: "fatal", note: `Needs -XX:+${flag} before it.` };
  }
  // The JVM turns these into -Xlog itself, outside its deprecated-flag table.
  const isOldGcLogging = version >= 9 && (name === "PrintGC" || name === "PrintGCDetails");
  if (status !== kind || isOldGcLogging) return { arg, verdict: "deprecated", note: replacement };
  return { arg, verdict: "ok" };
}

// --- Mapping to the form ----------------------------------------------------

const UNIT_BYTES = { k: 1024, m: 1024 ** 2, g: 1024 ** 3, t: 1024 ** 4 };

function parseSize(text: string): number | undefined {
  const match = text.match(/^(\d+)([kmgt]?)$/i);
  if (!match) return undefined;
  const unit = match[2].toLowerCase() as keyof typeof UNIT_BYTES | "";
  return Number(match[1]) * (unit ? UNIT_BYTES[unit] : 1);
}

/** The form has one unit per min/max pair: use the largest that keeps both exact. */
function applySizes(state: JvmState, unitKey: string, sizes: Record<string, number | undefined>) {
  const present = Object.entries(sizes).filter(([, bytes]) => bytes !== undefined) as [
    string,
    number,
  ][];
  if (!present.length) return true;
  for (const unit of ["g", "m", "k"] as const) {
    const values = present.map(([key, bytes]) => [key, bytes / UNIT_BYTES[unit]] as const);
    if (values.every(([key, n]) => Number.isInteger(n) && isValidValue(key, String(n)))) {
      state[unitKey] = unit;
      for (const [key, n] of values) state[key] = String(n);
      return true;
    }
  }
  return false;
}

/**
 * Find every argument of a spelling such as "-XX:ErrorFile={errorFile}", reading
 * the editable parts. Fails if an argument is missing or a value is not valid.
 */
function matchSpelling(spelling: string, found: string[]) {
  const args: string[] = [];
  const values: Record<string, string> = {};
  for (const part of spelling.split(" ")) {
    if (UNLOCK_FLAG.test(part)) continue;
    const ids = [...part.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
    const pattern = part
      .split(/\{\w+\}/)
      .map((literal) => literal.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
      .join("(.+?)");
    const regex = new RegExp(`^${pattern}$`);
    const arg = found.filter((a) => regex.test(a)).at(-1);
    if (!arg) return undefined;
    const read = arg.match(regex)!.slice(1);
    if (!read.every((value, i) => isValidValue(ids[i], value))) return undefined;
    ids.forEach((id, i) => (values[id] = read[i]));
    args.push(arg);
  }
  return { args, values };
}

export function importFlags(
  text: string,
  target: { JDKVersion: string; JVMVendor?: string },
  table: FlagTable,
): ImportResult {
  const found = extractJvmArgs(text);
  const version = parseBaseVersion(target.JDKVersion);
  const has = (arg: string) => found.includes(arg);
  // HotSpot uses the last occurrence of a repeated option.
  const valueOf = (...prefixes: string[]) => {
    const arg = found.filter((a) => prefixes.some((p) => a.startsWith(p))).at(-1);
    return arg?.slice(prefixes.find((p) => arg.startsWith(p))!.length);
  };

  const state: JvmState = { ...target, garbageCollector: "default" };
  const mapped = new Set<string>();
  const claim = (...prefixes: string[]) =>
    found.filter((a) => prefixes.some((p) => a.startsWith(p))).forEach((a) => mapped.add(a));

  // Sizes
  const pairs = [
    {
      unit: "heapSizeSelect",
      keys: {
        minHeapSize: ["-Xms", "-XX:InitialHeapSize="],
        maxHeapSize: ["-Xmx", "-XX:MaxHeapSize="],
      },
    },
    {
      unit: "metaSpaceSelect",
      keys: {
        defaultMetaSpace: ["-XX:MetaspaceSize="],
        maxMetaSpace: ["-XX:MaxMetaspaceSize="],
      },
    },
  ];
  for (const { unit, keys } of pairs) {
    const sizes = Object.fromEntries(
      Object.entries(keys).map(([key, prefixes]) => [key, parseSize(valueOf(...prefixes) ?? "")]),
    );
    if (applySizes(state, unit, sizes)) {
      for (const [key, prefixes] of Object.entries(keys)) if (sizes[key]) claim(...prefixes);
    }
  }

  // Single values
  const singles = {
    ...(version >= 10 && {
      initialRAMPercentage: cfg.initialRAMPercentage,
      maxRAMPercentage: cfg.maxRAMPercentage,
    }),
    activeProcessorCount: cfg.activeProcessorCount,
    additional: cfg.hashCodeAlgo,
  };
  for (const [key, prefix] of Object.entries(singles)) {
    const value = valueOf(prefix);
    if (value && isValidValue(key, value)) {
      state[key] = value;
      claim(prefix);
    }
  }

  // Collector and its options
  const selected = data.garbageCollector.children.find((c) => cfg[c.id] && has(cfg[c.id]));
  const vendorLacks = selected && !isCollectorAvailable(selected, target.JVMVendor);
  if (selected && !vendorLacks && isInVersionRange(selected, version)) {
    state.garbageCollector = selected.id;
    mapped.add(cfg[selected.id]);
    for (const option of selected.options ?? []) {
      if (!isInVersionRange(option, version)) continue;
      const value = isToggleOption(option.value) ? has(option.value) : valueOf(option.value);
      if (!value || !isValidValue(option.id, value)) continue;
      const choice = option.choices?.find((c) => c.value === value);
      if (choice && !isInVersionRange(choice, version)) continue;
      state[option.id] = value;
      claim(option.value);
    }
  }

  // Checkboxes, recognised by their modern or their JDK 8 spelling
  for (const option of [...data.debugging.children, ...data.performance.children]) {
    if (!isInVersionRange(option, version) && !option.legacyValue) continue;
    for (const spelling of [option.value, option.legacyValue]) {
      const matches = spelling && matchSpelling(spelling, found);
      if (!matches) continue;
      state[option.id] = true;
      matches.args.forEach((a) => mapped.add(a));
      Object.assign(state, matches.values);
      for (const { id, append } of option.params ?? []) {
        const value = append && valueOf(append);
        if (!value || !isValidValue(id, value)) continue;
        state[id] = value;
        claim(append);
      }
    }
  }

  const lenient = has("-XX:+IgnoreUnrecognizedVMOptions");
  const args = found.map((arg, i): ImportedArg => {
    const before = found.slice(0, i);
    const result = judge(arg, version, table, {
      e: before.includes("-XX:+UnlockExperimentalVMOptions"),
      d: before.includes("-XX:+UnlockDiagnosticVMOptions"),
    });
    if (vendorLacks && arg === cfg[selected.id]) {
      result.verdict = "fatal";
      result.note = `${target.JVMVendor || DEFAULT_VENDOR} does not include this collector.`;
    }
    if (lenient && arg.startsWith("-XX:") && result.verdict === "fatal" && !vendorLacks) {
      result.verdict = "ignored";
      result.note = "Skipped because of -XX:+IgnoreUnrecognizedVMOptions.";
    }
    // The form adds unlock flags itself wherever they are needed.
    const inForm = mapped.has(arg) || UNLOCK_FLAG.test(arg);
    if (inForm && result.verdict === "fatal") {
      result.note = `${result.note ?? ""} The form handles this for you.`.trim();
    }
    return { ...result, inForm };
  });
  return { args, state };
}
