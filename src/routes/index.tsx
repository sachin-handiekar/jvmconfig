import { createFileRoute } from "@tanstack/react-router";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Coffee, Copy, Download, Cpu, Bug, Gauge, Settings2, MemoryStick, Check, Github, RotateCcw } from "lucide-react";
import _rawData from "@/data/jvm-data.json";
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
import { Badge } from "@/components/ui/badge";


import { ThemeToggle } from "@/components/theme-toggle";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "JVM Options Configurator — Build Tuned JVM Flags" },
      {
        name: "description",
        content:
          "A modern visual configurator for JVM flags: heap, garbage collector, debugging and performance tuning across JDK 8 through 26.",
      },
      { name: "keywords", content: "JVM flags, Java options, JVM tuning, JDK, garbage collector, heap size, G1, ZGC, Java performance" },
      { property: "og:title", content: "JVM Options Configurator" },
      {
        property: "og:description",
        content: "Build tuned JVM flags visually across JDK 8 through 26.",
      },
      { property: "og:url", content: "https://jvmconfig.in/" },
      { name: "twitter:title", content: "JVM Options Configurator" },
      { name: "twitter:description", content: "Build tuned JVM flags visually across JDK 8 through 26." },
    ],
    links: [
      { rel: "canonical", href: "https://jvmconfig.in/" },
    ],
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "WebApplication",
          name: "JVM Options Configurator",
          description:
            "A modern visual configurator for JVM flags: heap, garbage collector, debugging and performance tuning across JDK 8 through 26.",
          url: "https://jvmconfig.in/",
          applicationCategory: "DeveloperApplication",
          operatingSystem: "Any",
          offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
          author: { "@type": "Person", name: "Sachin Handiekar" },
        }),
      },
    ],
  }),
  component: Index,
});

/** Data model types for jvm-data.json */
interface JvmFlagOption {
  id: string;
  text: string;
  value: string;
  tooltip?: string;
  legacyValue?: string;
  minVersion?: number;
  maxVersion?: number;
}

interface GcSubOption {
  id: string;
  text: string;
  value: string;
  tooltip?: string;
  minVersion?: number;
  maxVersion?: number;
}

interface GarbageCollectorDef {
  id: string;
  value: string;
  text: string;
  minVersion?: number;
  maxVersion?: number;
  optionsTitle?: string;
  options?: GcSubOption[];
}

interface OptionGroup {
  id: string;
  children: JvmFlagOption[];
}

interface JvmData {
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

const data = _rawData as unknown as JvmData;
const cfg = data.configuration;

const GITHUB_REPO_URL = "https://github.com/sachin-handiekar/jvmconfig";

// State values are heterogeneous (strings for inputs, booleans for checkboxes).
// A fully discriminated union per key is impractical given the data-driven nature.
type JvmState = Record<string, any>;

const memUnits = ["", "k", "m", "g"];

const DEFAULT_STATE: JvmState = {
  JDKVersion: "21 (LTS)",
  heapSizeSelect: "m",
  permSizeSelect: "m",
  metaSpaceSelect: "m",
  garbageCollector: "g1",
};

function encodeState(state: JvmState): string {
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

function decodeState(raw: string | null): JvmState | null {
  if (!raw) return null;
  try {
    return JSON.parse(decodeURIComponent(escape(atob(raw))));
  } catch {
    return null;
  }
}

function parseBaseVersion(v: string) {
  return parseInt(v.split(/[\s/]/)[0], 10);
}

function buildFlags(state: JvmState): string {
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

function Index() {
  const [state, setState] = useState<JvmState>(() => {
    if (typeof window === "undefined") return DEFAULT_STATE;
    const fromUrl = decodeState(new URLSearchParams(window.location.search).get("c"));
    return fromUrl ? { ...DEFAULT_STATE, ...fromUrl } : DEFAULT_STATE;
  });
  const [copied, setCopied] = useState(false);
  const isFirstSync = useRef(true);

  const set = useCallback((k: string, v: any) => setState((s) => ({ ...s, [k]: v })), []);
  const flags = useMemo(() => buildFlags(state), [state]);
  const baseVersion = parseBaseVersion(state.JDKVersion);

  const tokens = useMemo(() => flags.split(" ").filter(Boolean), [flags]);
  const flagCount = tokens.length;

  // Sync state to URL (debounced)
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (isFirstSync.current) {
      isFirstSync.current = false;
      return;
    }
    const t = setTimeout(() => {
      const encoded = encodeState(state);
      const url = new URL(window.location.href);
      if (encoded) url.searchParams.set("c", encoded);
      else url.searchParams.delete("c");
      window.history.replaceState(null, "", url.toString());
    }, 300);
    return () => clearTimeout(t);
  }, [state]);

  const copy = useCallback(async () => {
    await navigator.clipboard.writeText(flags);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  }, [flags]);

  const download = useCallback(() => {
    const blob = new Blob([flags], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "jvm-config.txt";
    a.click();
    URL.revokeObjectURL(url);
  }, [flags]);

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
              <div className="text-xs text-muted-foreground font-mono">v2 · jdk 8 → 26</div>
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
            <a
              href={GITHUB_REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border/80 bg-background px-3 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              title="Clone on GitHub"
            >
              <Github className="h-4 w-4" />
              <span className="hidden lg:inline">Clone on GitHub</span>
            </a>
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
            <a
              href={GITHUB_REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border/80 bg-background text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              aria-label="Clone on GitHub"
              title="Clone on GitHub"
            >
              <Github className="h-4 w-4" />
            </a>
            <ThemeToggle />
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-6 py-10">
        {/* Hero */}
        <section className="mb-10 max-w-3xl">
          <Badge className="bg-primary/15 text-primary border border-primary/30 hover:bg-primary/20 mb-4">
            JVM Tuning · Made Visual
          </Badge>
          <h1 className="text-4xl sm:text-5xl font-bold tracking-tight">
            Build your <span className="text-primary">JVM flags</span>
            <br className="hidden sm:block" /> without grep-ing the docs.
          </h1>
          <p className="mt-4 text-muted-foreground text-base sm:text-lg">
            Configure heap, garbage collector, debugging and performance options for
            JDK 8 through 26 — and copy the result straight into your run script.
          </p>
        </section>

        <div className="grid lg:grid-cols-[1fr_420px] gap-6">
          {/* Configurator */}
          <div className="space-y-6">
            {/* Vendor + Version */}
            <Card title="Runtime" icon={<Cpu className="h-4 w-4" />}>
              <div className="grid sm:grid-cols-2 gap-4">
                <Field label="JVM Vendor">
                  <Select value={state.JVMVendor || "Oracle"} onValueChange={(v) => set("JVMVendor", v)}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {data.JVMVendor.children.map((c) => (
                        <SelectItem key={c.value} value={c.value}>{c.value}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
                <Field label="JDK Version">
                  <Select value={state.JDKVersion} onValueChange={(v) => set("JDKVersion", v)}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {data.JDKVersion.children.map((c) => (
                        <SelectItem key={c.value} value={c.value}>{c.value}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
              </div>
            </Card>

            {/* Tabs */}
            <Card>
              <Tabs defaultValue="memory" className="w-full">
                <TabsList className="bg-muted/60 w-full justify-start overflow-x-auto h-auto p-1">
                  <TabsTrigger value="memory" className="gap-2"><MemoryStick className="h-4 w-4" /> Memory</TabsTrigger>
                  <TabsTrigger value="gc" className="gap-2"><Cpu className="h-4 w-4" /> Garbage Collector</TabsTrigger>
                  <TabsTrigger value="debug" className="gap-2"><Bug className="h-4 w-4" /> Debugging</TabsTrigger>
                  <TabsTrigger value="perf" className="gap-2"><Gauge className="h-4 w-4" /> Performance</TabsTrigger>
                  <TabsTrigger value="extra" className="gap-2"><Settings2 className="h-4 w-4" /> Additional</TabsTrigger>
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
                  {baseVersion <= 7 ? (
                    <MemoryRow
                      label="Perm Gen (JDK ≤ 7)"
                      minKey="defaultPermSize"
                      maxKey="maxPermSize"
                      unitKey="permSizeSelect"
                      state={state}
                      set={set}
                    />
                  ) : (
                    <MemoryRow
                      label="Metaspace (JDK 8+)"
                      minKey="defaultMetaSpace"
                      maxKey="maxMetaSpace"
                      unitKey="metaSpaceSelect"
                      state={state}
                      set={set}
                    />
                  )}
                </TabsContent>

                <TabsContent value="gc" className="pt-6 space-y-6">
                  <Field label="Garbage Collector">
                    <Select value={state.garbageCollector} onValueChange={(v) => set("garbageCollector", v)}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {data.garbageCollector.children
                          .filter((c) => (!c.minVersion || baseVersion >= c.minVersion) && (!c.maxVersion || baseVersion <= c.maxVersion))
                          .map((c) => (
                            <SelectItem key={c.id} value={c.id}>{c.text}</SelectItem>
                          ))}
                      </SelectContent>
                    </Select>
                  </Field>

                  {(() => {
                    const gc = data.garbageCollector.children.find((c) => c.id === state.garbageCollector);
                    if (!gc?.options) return null;
                    return (
                      <div className="rounded-lg border border-border/60 bg-muted/30 p-4 space-y-4">
                        <div className="text-xs font-mono uppercase tracking-wider text-muted-foreground">
                          {gc.optionsTitle || `${gc.text} options`}
                        </div>
                        <div className="grid sm:grid-cols-2 gap-3">
                          {gc.options
                            .filter((o) => (!o.minVersion || baseVersion >= o.minVersion) && (!o.maxVersion || baseVersion <= o.maxVersion))
                            .map((opt) => (
                              <Field key={opt.id} label={opt.text} hint={opt.value}>
                                {opt.id === "zgcGenerational" ? (
                                  <CheckRow id={opt.id} label="Enable" state={state} set={set} />
                                ) : (
                                  <Input
                                    value={state[opt.id] || ""}
                                    onChange={(e) => set(opt.id, e.target.value)}
                                    placeholder="value"
                                    className="font-mono"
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
                  <CheckGrid group={data.debugging} state={state} set={set} baseVersion={baseVersion} />
                </TabsContent>

                <TabsContent value="perf" className="pt-6">
                  <CheckGrid group={data.performance} state={state} set={set} baseVersion={baseVersion} />
                </TabsContent>

                <TabsContent value="extra" className="pt-6 space-y-4">
                  <Field label="Hashcode algorithm" hint="-XX:hashCode=">
                    <Select
                      value={state.additional == null || state.additional === "" ? "__default" : String(state.additional)}
                      onValueChange={(v) => set("additional", v === "__default" ? "" : v)}
                    >
                      <SelectTrigger><SelectValue placeholder="default" /></SelectTrigger>
                      <SelectContent>
                        {data.additional.children.map((c) => {
                          const v = c.value === "" ? "__default" : String(c.value);
                          return (
                            <SelectItem key={c.id} value={v}>{c.text}</SelectItem>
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
          <aside className="lg:sticky lg:top-24 lg:self-start">
            <div className="rounded-xl border border-border bg-card shadow-[var(--shadow-card)] overflow-hidden">
              <div className="flex items-center justify-between px-4 py-3 border-b border-border/60 bg-muted/40">
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-primary shadow-[0_0_12px_currentColor]" />
                  <span className="text-xs font-mono uppercase tracking-wider text-muted-foreground">
                    jvm.flags
                  </span>
                </div>
                <span className="text-[10px] font-mono text-muted-foreground">{flagCount} args</span>
              </div>
              <pre className="px-4 py-4 text-[13px] leading-relaxed font-mono text-foreground/90 max-h-[420px] overflow-auto whitespace-pre-wrap break-all">
                {tokens.map((tok, i) => (
                  <span key={i}>
                    <span className={tok.startsWith("-") ? "text-primary" : "text-foreground/85"}>{tok}</span>{" "}
                  </span>
                ))}
              </pre>
              <div className="sr-only" aria-live="polite" aria-atomic="true">
                {copied ? "JVM flags copied to clipboard" : ""}
              </div>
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
              Flags update live as you tune. Version-incompatible options are hidden
              automatically based on your selected JDK. Press <kbd className="px-1.5 py-0.5 rounded border border-border/80 bg-muted/50 font-mono text-[10px]">⌘/Ctrl + Shift + C</kbd> to copy.
            </p>
          </aside>
        </div>

        <footer className="mt-16 pt-6 border-t border-border/60 text-xs text-muted-foreground grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
          <div className="hidden sm:block"></div>
          <div className="text-center">
            <span>Developed with ❤️ by Sachin Handiekar</span>
          </div>
          <div className="hidden sm:block"></div>
        </footer>
      </div>
    </main>
  );
}

function Card({ children, title, icon }: { children: React.ReactNode; title?: string; icon?: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-border bg-card shadow-[var(--shadow-card)]">
      {title && (
        <div className="flex items-center gap-2 px-5 py-3 border-b border-border/60 text-sm font-medium">
          <span className="text-primary">{icon}</span>
          {title}
        </div>
      )}
      <div className="p-5">{children}</div>
    </section>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5 min-w-0">
      <div className="flex items-baseline justify-between gap-2">
        <Label className="text-xs uppercase tracking-wider text-muted-foreground font-medium">{label}</Label>
        {hint && <span className="text-[10px] font-mono text-muted-foreground/70 truncate">{hint}</span>}
      </div>
      {children}
    </div>
  );
}

function MemoryRow({
  label, minKey, maxKey, unitKey, state, set,
}: { label: string; minKey: string; maxKey: string; unitKey: string; state: JvmState; set: (k: string, v: any) => void }) {
  return (
    <Field label={label}>
      <div className="grid grid-cols-[1fr_1fr_110px] gap-2">
        <Input placeholder="min" className="font-mono" value={state[minKey] || ""} onChange={(e) => set(minKey, e.target.value)} />
        <Input placeholder="max" className="font-mono" value={state[maxKey] || ""} onChange={(e) => set(maxKey, e.target.value)} />
        <Select value={state[unitKey] || ""} onValueChange={(v) => set(unitKey, v)}>
          <SelectTrigger><SelectValue placeholder="unit" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="k">kilobytes (k)</SelectItem>
            <SelectItem value="m">megabytes (m)</SelectItem>
            <SelectItem value="g">gigabytes (g)</SelectItem>
          </SelectContent>
        </Select>
      </div>
    </Field>
  );
}

const CheckGrid = memo(function CheckGrid({ group, state, set, baseVersion }: { group: OptionGroup; state: JvmState; set: (k: string, v: string | boolean) => void; baseVersion: number }) {
  const items = group.children.filter(
    (c) => (!c.minVersion || baseVersion >= c.minVersion) && (!c.maxVersion || baseVersion <= c.maxVersion),
  );
  if (!items.length) {
    return <p className="text-sm text-muted-foreground">No options available for JDK {baseVersion}.</p>;
  }
  return (
    <div className="grid sm:grid-cols-2 gap-2">
      {items.map((c) => (
        <label
          key={c.id}
          className="group flex items-start gap-3 rounded-lg border border-border/60 bg-muted/20 hover:bg-muted/40 hover:border-primary/40 focus-within:ring-2 focus-within:ring-primary/50 focus-within:border-primary/60 transition p-3 cursor-pointer"
          title={c.tooltip}
        >
          <Checkbox
            checked={!!state[c.id]}
            onCheckedChange={(v) => set(c.id, !!v)}
            className="mt-0.5"
          />
          <div className="min-w-0">
            <div className="text-sm font-medium leading-snug">{c.text}</div>
            <div className="text-[11px] font-mono text-muted-foreground truncate mt-0.5">{c.value}</div>
          </div>
        </label>
      ))}
    </div>
  );
});

const CheckRow = memo(function CheckRow({ id, label, state, set }: { id: string; label: string; state: JvmState; set: (k: string, v: string | boolean) => void }) {
  return (
    <label className="flex items-center gap-2 h-9 px-3 rounded-md border border-border/60 bg-muted/20 focus-within:ring-2 focus-within:ring-primary/50 cursor-pointer">
      <Checkbox checked={!!state[id]} onCheckedChange={(v) => set(id, !!v)} />
      <span className="text-sm">{label}</span>
    </label>
  );
});
