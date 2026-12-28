import { createFileRoute, useLocation, useNavigate } from "@tanstack/react-router";
import { memo, useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import {
  Coffee,
  Copy,
  Download,
  Cpu,
  Bug,
  Gauge,
  Settings2,
  MemoryStick,
  Check,
  RotateCcw,
} from "lucide-react";
import {
  data,
  DEFAULT_STATE,
  encodeState,
  decodeState,
  parseBaseVersion,
  availableCollector,
  buildFlags,
  getWarnings,
  isToggleOption,
  isCollectorAvailable,
  isInVersionRange,
  isValidValue,
  renderOption,
  DEFAULT_VENDOR,
  type GcSubOption,
  type JvmFlagOption,
  type OptionParam,
  type ValueSpec,
  type OptionGroup,
  type JvmState,
} from "@/lib/jvm";
import { OUTPUT_FORMATS, renderFormat } from "@/lib/formats";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import { Card } from "@/components/card";
import { GuideLinks } from "@/components/guide-links";
import { ImportPanel } from "@/components/import-panel";
import { MobileBar } from "@/components/mobile-bar";
import { PresetPicker } from "@/components/preset-picker";
import { SiteFooter } from "@/components/site-footer";
import { ThemeToggle } from "@/components/theme-toggle";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "JVM Options Configurator — Build Tuned JVM Flags" },
      {
        name: "description",
        content:
          "A modern visual configurator for JVM flags: heap, garbage collector, debugging and performance tuning across JDK 8 through 27.",
      },
      {
        name: "keywords",
        content:
          "JVM flags, Java options, JVM tuning, JDK, garbage collector, heap size, G1, ZGC, Java performance",
      },
      { property: "og:title", content: "JVM Options Configurator" },
      {
        property: "og:description",
        content: "Build tuned JVM flags visually across JDK 8 through 27.",
      },
      { property: "og:url", content: "https://jvmconfig.in/" },
      { name: "twitter:title", content: "JVM Options Configurator" },
      {
        name: "twitter:description",
        content: "Build tuned JVM flags visually across JDK 8 through 27.",
      },
    ],
    links: [{ rel: "canonical", href: "https://jvmconfig.in/" }],
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "WebApplication",
          name: "JVM Options Configurator",
          description:
            "A modern visual configurator for JVM flags: heap, garbage collector, debugging and performance tuning across JDK 8 through 27.",
          url: "https://jvmconfig.in/",
          applicationCategory: "DeveloperApplication",
          operatingSystem: "Any",
          offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
        }),
      },
    ],
  }),
  component: Index,
});

/** Tokens that carry a JVM flag, including one that follows an opening quote. */
const IS_FLAG = /(^|["'])--?[A-Za-z]/;

function Index() {
  // Read through the router so the server renders the shared config too.
  const searchStr = useLocation({ select: (l) => l.searchStr });
  const [state, setState] = useState<JvmState>(() => {
    const fromUrl = decodeState(new URLSearchParams(searchStr).get("c"));
    return fromUrl ? { ...DEFAULT_STATE, ...fromUrl } : DEFAULT_STATE;
  });
  const [copied, setCopied] = useState(false);
  const isFirstSync = useRef(true);

  const set = useCallback((k: string, v: unknown) => setState((s) => ({ ...s, [k]: v })), []);
  const [formatId, setFormatId] = useState(OUTPUT_FORMATS[0].id);
  const flags = useMemo(() => buildFlags(state), [state]);
  const warnings = useMemo(() => getWarnings(state), [state]);
  const baseVersion = parseBaseVersion(state.JDKVersion);
  const gc = availableCollector(state);
  const missingGc = gc
    ? undefined
    : data.garbageCollector.children.find((c) => c.id === state.garbageCollector);

  const formats = OUTPUT_FORMATS.filter((f) => isInVersionRange(f, baseVersion));
  // Fall back when the chosen JDK does not support the selected format.
  const format = formats.find((f) => f.id === formatId) ?? formats[0];
  const output = renderFormat(format, flags);
  const flagTotal = flags.split(" ").filter(Boolean).length;
  const flagCount = flagTotal === 1 ? "1 flag" : `${flagTotal} flags`;
  const outputRef = useRef<HTMLElement>(null);

  const navigate = useNavigate();
  // Sync state to URL (debounced)
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (isFirstSync.current) {
      isFirstSync.current = false;
      return;
    }
    const t = setTimeout(() => {
      navigate({
        to: "/",
        search: (current: object) => ({ ...current, c: encodeState(state) || undefined }),
        replace: true,
        // Otherwise the router treats every edit as a new page and jumps to the top.
        resetScroll: false,
      });
    }, 300);
    return () => clearTimeout(t);
  }, [state, navigate]);

  const copy = useCallback(async () => {
    await navigator.clipboard.writeText(output);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  }, [output]);

  const download = useCallback(() => {
    const blob = new Blob([output + "\n"], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = format.filename;
    a.click();
    URL.revokeObjectURL(url);
  }, [output, format]);

  const reset = useCallback(() => {
    setState(DEFAULT_STATE);
  }, []);

  // Keyboard shortcut: Cmd/Ctrl+Shift+C to copy flags
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === "c") {
        e.preventDefault();
        copy();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [copy]);

  return (
    <main className="min-h-screen">
      {/* Header */}
      <header className="border-b border-border/60 backdrop-blur-sm sticky top-0 z-20 bg-background/70">
        <div className="mx-auto max-w-7xl px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="grid h-9 w-9 place-items-center rounded-lg bg-primary/15 text-primary border border-primary/30">
              <Coffee className="h-5 w-5" />
            </div>
            <div className="leading-tight">
              <div className="text-sm font-semibold tracking-tight">JVM Configurator</div>
              <div className="text-xs text-muted-foreground font-mono">v2 · jdk 8 → 27</div>
            </div>
          </div>
          <div className="hidden sm:flex items-center gap-2">
            <Button
              onClick={reset}
              variant="outline"
              size="sm"
              className="h-9 gap-1.5 border-border/80"
              title="Reset to defaults"
            >
              <RotateCcw className="h-4 w-4" />
              <span className="hidden lg:inline">Reset</span>
            </Button>
            <ThemeToggle />
          </div>
          <div className="flex sm:hidden items-center gap-2">
            <Button
              onClick={reset}
              variant="outline"
              size="icon"
              className="h-9 w-9 border-border/80"
              aria-label="Reset to defaults"
              title="Reset to defaults"
            >
              <RotateCcw className="h-4 w-4" />
            </Button>
            <ThemeToggle />
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-6 pt-8 pb-28 lg:pb-10">
        {/* Hero */}
        <section className="mb-6 max-w-3xl">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
            Build your <span className="text-primary">JVM flags</span> without grep-ing the docs.
          </h1>
          <p className="mt-2 text-sm sm:text-base text-muted-foreground">
            Heap, garbage collector, debugging and performance options for JDK 8 through 27.
          </p>
        </section>

        <div className="grid grid-cols-[minmax(0,1fr)] lg:grid-cols-[minmax(0,1fr)_420px] gap-6">
          {/* Configurator */}
          <div className="space-y-6">
            {/* Vendor + Version */}
            <Card title="Runtime" icon={<Cpu className="h-4 w-4" />}>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Field label="JVM Vendor" htmlFor="jvmVendor">
                  <Select
                    value={state.JVMVendor || DEFAULT_VENDOR}
                    onValueChange={(v) => set("JVMVendor", v)}
                  >
                    <SelectTrigger id="jvmVendor">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {data.JVMVendor.children.map((c) => (
                        <SelectItem key={c.value} value={c.value}>
                          {c.value}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
                <Field label="JDK Version" htmlFor="jdkVersion">
                  <Select value={state.JDKVersion} onValueChange={(v) => set("JDKVersion", v)}>
                    <SelectTrigger id="jdkVersion">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {data.JDKVersion.children.map((c) => (
                        <SelectItem key={c.value} value={c.value}>
                          {c.value}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
              </div>
            </Card>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
              <Card title="Start from a preset" icon={<Gauge className="h-4 w-4" />}>
                <PresetPicker state={state} onApply={setState} />
              </Card>
              <ImportPanel
                JDKVersion={state.JDKVersion}
                JVMVendor={state.JVMVendor}
                onApply={(imported) => setState({ ...DEFAULT_STATE, ...imported })}
              />
            </div>

            {/* Tabs */}
            <Card>
              <Tabs defaultValue="memory" className="w-full">
                <TabsList className="bg-muted/60 w-full flex-wrap justify-start h-auto p-1">
                  <TabsTrigger value="memory" className="gap-2">
                    <MemoryStick className="h-4 w-4" /> Memory
                  </TabsTrigger>
                  <TabsTrigger value="gc" className="gap-2">
                    <Cpu className="h-4 w-4" /> Garbage Collector
                  </TabsTrigger>
                  <TabsTrigger value="debug" className="gap-2">
                    <Bug className="h-4 w-4" /> Debugging
                  </TabsTrigger>
                  <TabsTrigger value="perf" className="gap-2">
                    <Gauge className="h-4 w-4" /> Performance
                  </TabsTrigger>
                  <TabsTrigger value="extra" className="gap-2">
                    <Settings2 className="h-4 w-4" /> Additional
                  </TabsTrigger>
                </TabsList>

                <TabsContent value="memory" className="pt-6 space-y-6">
                  <MemoryRow
                    label="Heap Size"
                    minKey="minHeapSize"
                    maxKey="maxHeapSize"
                    unitKey="heapSizeSelect"
                    state={state}
                    set={set}
                  />
                  <MemoryRow
                    label="Metaspace (JDK 8+)"
                    minKey="defaultMetaSpace"
                    maxKey="maxMetaSpace"
                    unitKey="metaSpaceSelect"
                    state={state}
                    set={set}
                  />
                  {baseVersion >= 10 && (
                    <div className="rounded-lg border border-border/60 bg-muted/30 p-4 space-y-4">
                      <div className="text-xs font-mono uppercase tracking-wider text-muted-foreground">
                        Container-aware sizing (JDK 10+)
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 items-end gap-3">
                        <Field
                          label="Initial RAM %"
                          htmlFor="initialRAMPercentage"
                          hint="-XX:InitialRAMPercentage="
                        >
                          <ValidatedInput
                            field="initialRAMPercentage"
                            state={state}
                            set={set}
                            placeholder="e.g. 25.0"
                            error="Enter a percentage from 0 to 100."
                          />
                        </Field>
                        <Field
                          label="Max RAM %"
                          htmlFor="maxRAMPercentage"
                          hint="-XX:MaxRAMPercentage="
                        >
                          <ValidatedInput
                            field="maxRAMPercentage"
                            state={state}
                            set={set}
                            placeholder="e.g. 75.0"
                            error="Enter a percentage from 0 to 100."
                          />
                        </Field>
                        <Field
                          label="CPU count"
                          htmlFor="activeProcessorCount"
                          hint="-XX:ActiveProcessorCount="
                        >
                          <ValidatedInput
                            field="activeProcessorCount"
                            state={state}
                            set={set}
                            placeholder="e.g. 2"
                            error="Enter a whole number."
                          />
                        </Field>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        RAM percentages size the heap from container memory limits — the JVM ignores
                        them when an explicit -Xmx is set.
                      </p>
                    </div>
                  )}
                </TabsContent>

                <TabsContent value="gc" className="pt-6 space-y-6">
                  <Field label="Garbage Collector" htmlFor="garbageCollector">
                    <Select
                      value={gc?.id ?? "default"}
                      onValueChange={(v) => set("garbageCollector", v)}
                    >
                      <SelectTrigger id="garbageCollector">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {data.garbageCollector.children
                          .filter(
                            (c) =>
                              (!c.minVersion || baseVersion >= c.minVersion) &&
                              (!c.maxVersion || baseVersion <= c.maxVersion) &&
                              isCollectorAvailable(c, state.JVMVendor),
                          )
                          .map((c) => (
                            <SelectItem key={c.id} value={c.id}>
                              {c.text}
                            </SelectItem>
                          ))}
                      </SelectContent>
                    </Select>
                  </Field>

                  {missingGc && (
                    <p className="text-xs text-destructive" role="alert">
                      {missingGc.text} is not available in {state.JVMVendor || DEFAULT_VENDOR}{" "}
                      {baseVersion}, so no collector flag is set and the JVM picks its default.
                    </p>
                  )}

                  {(() => {
                    if (!gc?.options) return null;
                    return (
                      <div className="rounded-lg border border-border/60 bg-muted/30 p-4 space-y-4">
                        <div className="text-xs font-mono uppercase tracking-wider text-muted-foreground">
                          {gc.optionsTitle || `${gc.text} options`}
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {gc.options
                            .filter((o) => isInVersionRange(o, baseVersion))
                            .map((opt) => (
                              <Field
                                key={opt.id}
                                label={opt.text}
                                hint={opt.value}
                                htmlFor={isToggleOption(opt.value) ? undefined : opt.id}
                                help={opt.tooltip}
                                helpId={`${opt.id}-help`}
                              >
                                {isToggleOption(opt.value) ? (
                                  <CheckRow id={opt.id} label="Enable" state={state} set={set} />
                                ) : opt.choices ? (
                                  <ChoiceSelect
                                    option={opt}
                                    value={state[opt.id]}
                                    onChange={(v) => set(opt.id, v)}
                                    baseVersion={baseVersion}
                                  />
                                ) : (
                                  <ValidatedInput
                                    field={opt.id}
                                    state={state}
                                    set={set}
                                    placeholder={
                                      opt.default ? `${opt.default} (default)` : "JVM default"
                                    }
                                    error={valueError(opt)}
                                    describedBy={opt.tooltip && `${opt.id}-help`}
                                  />
                                )}
                              </Field>
                            ))}
                        </div>
                      </div>
                    );
                  })()}
                </TabsContent>

                <TabsContent value="debug" className="pt-6">
                  <CheckGrid
                    group={data.debugging}
                    state={state}
                    set={set}
                    baseVersion={baseVersion}
                  />
                </TabsContent>

                <TabsContent value="perf" className="pt-6">
                  <CheckGrid
                    group={data.performance}
                    state={state}
                    set={set}
                    baseVersion={baseVersion}
                  />
                </TabsContent>

                <TabsContent value="extra" className="pt-6 space-y-4">
                  <Field label="Hashcode algorithm" htmlFor="hashCode" hint="-XX:hashCode=">
                    <Select
                      value={
                        state.additional == null || state.additional === ""
                          ? "__default"
                          : String(state.additional)
                      }
                      onValueChange={(v) => set("additional", v === "__default" ? "" : v)}
                    >
                      <SelectTrigger id="hashCode">
                        <SelectValue placeholder="default" />
                      </SelectTrigger>
                      <SelectContent>
                        {data.additional.children.map((c) => {
                          const v = c.value === "" ? "__default" : String(c.value);
                          return (
                            <SelectItem key={c.id} value={v}>
                              {c.text}
                            </SelectItem>
                          );
                        })}
                      </SelectContent>
                    </Select>
                  </Field>
                </TabsContent>
              </Tabs>
            </Card>
          </div>

          {/* Summary */}
          <aside ref={outputRef} className="scroll-mt-24 lg:sticky lg:top-24 lg:self-start">
            <div className="rounded-xl border border-border bg-card shadow-[var(--shadow-card)] overflow-hidden">
              <div className="flex items-center justify-between px-4 py-3 border-b border-border/60 bg-muted/40">
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-primary shadow-[0_0_12px_currentColor]" />
                  <span className="text-xs font-mono uppercase tracking-wider text-muted-foreground">
                    jvm.flags
                  </span>
                </div>
                <span className="text-[10px] font-mono text-muted-foreground">{flagCount}</span>
              </div>
              <div className="px-4 pt-3">
                <Select value={format.id} onValueChange={setFormatId}>
                  <SelectTrigger aria-label="Output format" aria-describedby="outputFormat-help">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {formats.map((f) => (
                      <SelectItem key={f.id} value={f.id}>
                        {f.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <pre className="px-4 py-4 text-[13px] leading-relaxed font-mono text-foreground/90 max-h-[420px] overflow-auto whitespace-pre-wrap break-words">
                {output.split(/(\s+)/).map((tok, i) => (
                  <span
                    key={i}
                    className={
                      IS_FLAG.test(tok) ? "inline-block max-w-full text-primary" : undefined
                    }
                  >
                    {tok}
                  </span>
                ))}
              </pre>
              <div className="sr-only" aria-live="polite" aria-atomic="true">
                {copied ? "JVM flags copied to clipboard" : ""}
              </div>
              {warnings.length > 0 && (
                <div role="alert" className="px-4 py-3 border-t border-border/60 space-y-1">
                  {warnings.map((w) => (
                    <p key={w} className="text-xs text-destructive">
                      {w}
                    </p>
                  ))}
                </div>
              )}
              <p id="outputFormat-help" className="px-4 pb-3 text-xs text-muted-foreground">
                {format.hint}
              </p>
              <div className="grid grid-cols-2 gap-2 p-3 border-t border-border/60 bg-muted/20">
                <Button onClick={copy} className="gap-2" title="Copy (⌘/Ctrl + Shift + C)">
                  {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                  {copied ? "Copied" : "Copy"}
                </Button>
                <Button onClick={download} variant="secondary" className="gap-2">
                  <Download className="h-4 w-4" /> Download
                </Button>
              </div>
            </div>

            <p className="mt-4 text-xs text-muted-foreground leading-relaxed">
              Flags update live as you tune. Version-incompatible options are hidden automatically
              based on your selected JDK. Press{" "}
              <kbd className="px-1.5 py-0.5 rounded border border-border/80 bg-muted/50 font-mono text-[10px]">
                ⌘/Ctrl + Shift + C
              </kbd>{" "}
              to copy.
            </p>
          </aside>
        </div>

        <div className="mt-16 border-t border-border/60 pt-10">
          <GuideLinks heading="Guides" />
        </div>
        <SiteFooter />
      </div>
      <MobileBar
        outputRef={outputRef}
        flagCount={flagCount}
        problems={warnings.length}
        copied={copied}
        onCopy={copy}
      />
    </main>
  );
}

/**
 * Labelled form row. Pass `htmlFor` for a single control; without it the row is
 * exposed as a group named by the label (e.g. a min/max/unit trio).
 */
function Field({
  label,
  hint,
  htmlFor,
  help,
  helpId,
  children,
}: {
  label: string;
  hint?: string;
  htmlFor?: string;
  help?: string;
  helpId?: string;
  children: React.ReactNode;
}) {
  const labelId = useId();
  const labelClass = "text-xs uppercase tracking-wider text-muted-foreground font-medium";
  return (
    <div
      className="space-y-1.5 min-w-0"
      role={htmlFor ? undefined : "group"}
      aria-labelledby={htmlFor ? undefined : labelId}
    >
      <div className="flex items-baseline justify-between gap-2">
        {htmlFor ? (
          <Label htmlFor={htmlFor} className={labelClass}>
            {label}
          </Label>
        ) : (
          <span id={labelId} className={labelClass}>
            {label}
          </span>
        )}
        {hint && (
          <span className="text-[10px] font-mono text-muted-foreground/70 truncate">{hint}</span>
        )}
      </div>
      {children}
      {help && (
        <p id={helpId} className="text-xs text-muted-foreground">
          {help}
        </p>
      )}
    </div>
  );
}

/** Text input that explains why a malformed value is missing from the output. */
function ValidatedInput({
  field,
  state,
  set,
  placeholder,
  error,
  fallback = "Not included in the output.",
  label,
  describedBy,
}: {
  field: string;
  state: JvmState;
  set: (k: string, v: unknown) => void;
  placeholder: string;
  error: string;
  /** What the output uses while the value is invalid. */
  fallback?: string;
  /** Accessible name, for inputs without their own visible label. */
  label?: string;
  describedBy?: string;
}) {
  const value = state[field] || "";
  const invalid = value !== "" && !isValidValue(field, value);
  return (
    <div className="min-w-0">
      <Input
        id={field}
        aria-label={label}
        value={value}
        onChange={(e) => set(field, e.target.value.trim())}
        placeholder={placeholder}
        className={invalid ? "font-mono border-destructive" : "font-mono"}
        aria-invalid={invalid}
        aria-describedby={
          [describedBy, invalid && `${field}-error`].filter(Boolean).join(" ") || undefined
        }
      />
      {invalid && (
        <p id={`${field}-error`} className="mt-1 text-xs text-destructive" role="alert">
          {error} {fallback}
        </p>
      )}
    </div>
  );
}

function valueError(opt: ValueSpec): string {
  if (opt.type === "size") return "Enter a size with a unit, e.g. 8m or 2g.";
  if (opt.type === "duration") return "Enter a time with a unit, e.g. 60s, 5m or 1h.";
  if (opt.type === "path") {
    const patterns = opt.allowPattern === false ? "" : ", plus %p (process id) and %t (time)";
    return `Use only letters, digits and / . _ -${patterns}.`;
  }
  if (opt.max !== undefined) return `Enter a whole number from ${opt.min ?? 0} to ${opt.max}.`;
  return `Enter a whole number, ${opt.min ?? 0} or more.`;
}

function ChoiceSelect({
  option,
  value,
  onChange,
  baseVersion,
}: {
  option: GcSubOption;
  value: string | undefined;
  onChange: (v: string) => void;
  baseVersion: number;
}) {
  const choices = (option.choices ?? []).filter((c) => isInVersionRange(c, baseVersion));
  // A choice the selected JDK lacks is not emitted, so show it as unset.
  const selected = choices.some((c) => c.value === value) ? value : "__default";
  return (
    <Select value={selected} onValueChange={(v) => onChange(v === "__default" ? "" : v)}>
      <SelectTrigger
        id={option.id}
        aria-describedby={option.tooltip ? `${option.id}-help` : undefined}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="__default">JVM default</SelectItem>
        {choices.map((c) => (
          <SelectItem key={c.value} value={c.value}>
            {c.text}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function MemoryRow({
  label,
  minKey,
  maxKey,
  unitKey,
  state,
  set,
}: {
  label: string;
  minKey: string;
  maxKey: string;
  unitKey: string;
  state: JvmState;
  set: (k: string, v: unknown) => void;
}) {
  return (
    <Field label={label}>
      <div className="grid grid-cols-[1fr_1fr_80px] gap-2">
        <ValidatedInput
          field={minKey}
          state={state}
          set={set}
          placeholder="min"
          label="Minimum"
          error="Whole numbers only; pick the unit on the right."
        />
        <ValidatedInput
          field={maxKey}
          state={state}
          set={set}
          placeholder="max"
          label="Maximum"
          error="Whole numbers only; pick the unit on the right."
        />
        <Select value={state[unitKey] || ""} onValueChange={(v) => set(unitKey, v)}>
          <SelectTrigger aria-label="Unit">
            <SelectValue placeholder="unit" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="k">KB</SelectItem>
            <SelectItem value="m">MB</SelectItem>
            <SelectItem value="g">GB</SelectItem>
          </SelectContent>
        </Select>
      </div>
    </Field>
  );
}

const CheckGrid = memo(function CheckGrid({
  group,
  state,
  set,
  baseVersion,
}: {
  group: OptionGroup;
  state: JvmState;
  set: (k: string, v: string | boolean) => void;
  baseVersion: number;
}) {
  // Options below their minVersion stay visible when they have a pre-JDK 9
  // legacy form — the engine emits legacyValue for those.
  const items = group.children.filter(
    (c) =>
      (!c.minVersion || baseVersion >= c.minVersion || !!c.legacyValue) &&
      (!c.maxVersion || baseVersion <= c.maxVersion),
  );
  if (!items.length) {
    return (
      <p className="text-sm text-muted-foreground">No options available for JDK {baseVersion}.</p>
    );
  }
  // Options that differ only on older JDKs give the same flag here, so they share a card.
  const cards = new Map<string, JvmFlagOption[]>();
  for (const c of items) {
    const value = renderOption(c, state, baseVersion);
    cards.set(value, [...(cards.get(value) ?? []), c]);
  }
  const sections = [...new Set(items.map((c) => c.section))];
  return (
    <div className="space-y-6">
      {sections.map((section) => (
        <section key={section ?? ""} className="space-y-2">
          {section && <h3 className="text-sm font-medium">{section}</h3>}
          <div className="grid grid-cols-1 sm:grid-cols-2 items-start gap-2">
            {[...cards]
              .filter(([, [first]]) => first.section === section)
              .map(([value, options]) => (
                <CheckCard
                  key={options[0].id}
                  options={options}
                  value={value}
                  state={state}
                  set={set}
                />
              ))}
          </div>
        </section>
      ))}
    </div>
  );
});

function CheckCard({
  options,
  value,
  state,
  set,
}: {
  options: JvmFlagOption[];
  value: string;
  state: JvmState;
  set: (k: string, v: string | boolean) => void;
}) {
  const [option] = options;
  const checked = options.some((o) => state[o.id]);
  const toggle = (on: boolean) => {
    if (on) set(option.id, true);
    else options.forEach((o) => set(o.id, false));
  };
  return (
    <div className="rounded-lg border border-border/60 bg-muted/20 hover:border-primary/40 focus-within:border-primary/60 transition">
      <label className="flex items-start gap-3 rounded-lg hover:bg-muted/40 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary/50 transition p-3 cursor-pointer">
        <Checkbox
          checked={checked}
          onCheckedChange={(v) => toggle(!!v)}
          className="mt-0.5"
          aria-labelledby={`${option.id}-label`}
          aria-describedby={`${option.id}-about`}
        />
        <div className="min-w-0">
          <div id={`${option.id}-label`} className="text-sm font-medium leading-snug">
            {option.text}
          </div>
          <p id={`${option.id}-about`} className="mt-0.5 text-xs text-muted-foreground break-words">
            {option.tooltip}
          </p>
          <div className="text-[11px] font-mono text-muted-foreground truncate mt-1">{value}</div>
        </div>
      </label>
      {checked && option.params && (
        <div className="space-y-3 px-3 pb-3">
          {option.params.map((param) => (
            <ParamField key={param.id} param={param} state={state} set={set} />
          ))}
        </div>
      )}
    </div>
  );
}

function ParamField({
  param,
  state,
  set,
}: {
  param: OptionParam;
  state: JvmState;
  set: (k: string, v: string | boolean) => void;
}) {
  const helpId = `${param.id}-help`;
  return (
    <Field label={param.text} htmlFor={param.id} help={param.help} helpId={helpId}>
      {param.choices ? (
        <Select value={state[param.id] || param.default} onValueChange={(v) => set(param.id, v)}>
          <SelectTrigger id={param.id}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {param.choices.map((c) => (
              <SelectItem key={c.value} value={c.value}>
                {c.text}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : (
        <ValidatedInput
          field={param.id}
          state={state}
          set={set as (k: string, v: unknown) => void}
          placeholder={param.default ?? "JVM default"}
          error={valueError(param)}
          fallback={param.default && `Using ${param.default} instead.`}
          describedBy={param.help && helpId}
        />
      )}
    </Field>
  );
}

const CheckRow = memo(function CheckRow({
  id,
  label,
  state,
  set,
}: {
  id: string;
  label: string;
  state: JvmState;
  set: (k: string, v: string | boolean) => void;
}) {
  return (
    <label className="flex items-center gap-2 h-9 px-3 rounded-md border border-border/60 bg-muted/20 focus-within:ring-2 focus-within:ring-primary/50 cursor-pointer">
      <Checkbox checked={!!state[id]} onCheckedChange={(v) => set(id, !!v)} />
      <span className="text-sm">{label}</span>
    </label>
  );
});
