import { useState } from "react";
import { Button } from "@/components/ui/button";
import { buildFlags, parseBaseVersion, type JvmState } from "@/lib/jvm";
import { applyPreset, PRESETS } from "@/lib/presets";

export function PresetPicker({
  state,
  onApply,
}: {
  state: JvmState;
  onApply: (state: JvmState) => void;
}) {
  const [last, setLast] = useState<{ before: JvmState; after: JvmState }>();
  const flags = buildFlags(state);
  const active = PRESETS.find((p) => buildFlags(applyPreset(p, state)) === flags);
  // Any later edit replaces the state object, and undoing would then lose that edit.
  const canUndo = last?.after === state;

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        {PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            aria-pressed={preset === active}
            onClick={() => {
              if (preset === active) return;
              const after = applyPreset(preset, state);
              setLast({ before: state, after });
              onApply(after);
            }}
            className="rounded-lg border border-border/60 bg-muted/20 p-3 text-left transition hover:border-primary/40 hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 aria-pressed:border-primary aria-pressed:bg-primary/10"
          >
            <span className="block text-sm font-medium">{preset.name}</span>
            <span className="mt-0.5 block text-xs text-muted-foreground">{preset.description}</span>
          </button>
        ))}
      </div>
      <div className="flex items-center gap-3">
        <p role="status" className="flex-1 text-xs text-muted-foreground">
          {active
            ? active.note(parseBaseVersion(state.JDKVersion))
            : "Replaces the settings below. Your JDK and vendor stay as they are."}
        </p>
        {canUndo && (
          <Button size="sm" variant="outline" onClick={() => onApply(last.before)}>
            Undo
          </Button>
        )}
      </div>
    </div>
  );
}
