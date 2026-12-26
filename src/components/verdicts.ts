import type { Verdict } from "@/lib/import";

/** How each verdict is shown, most serious first. */
export const VERDICTS: Record<Verdict, { label: string; className: string }> = {
  fatal: { label: "Won't start", className: "bg-destructive text-destructive-foreground" },
  ignored: { label: "Ignored", className: "bg-muted text-foreground" },
  deprecated: { label: "Deprecated", className: "bg-muted text-foreground" },
  unknown: { label: "Not checked", className: "bg-muted text-foreground" },
  ok: { label: "OK", className: "bg-primary/15 text-primary" },
};
