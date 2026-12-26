import { useEffect, useMemo, useState } from "react";
import { FileInput } from "lucide-react";
import { Card } from "@/components/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { VERDICTS } from "@/components/verdicts";
import { importFlags, type FlagTable, type Verdict } from "@/lib/import";
import { parseBaseVersion, type JvmState } from "@/lib/jvm";

const ORDER = Object.keys(VERDICTS) as Verdict[];

/**
 * Two grid cells: the text box, and the results across the full width.
 * Paste existing flags, see how the selected JDK treats each, and load them into the form.
 */
export function ImportPanel({
  JDKVersion,
  JVMVendor,
  onApply,
}: {
  JDKVersion: string;
  JVMVendor?: string;
  onApply: (state: JvmState) => void;
}) {
  const [text, setText] = useState("");
  const [table, setTable] = useState<FlagTable>();
  const [failed, setFailed] = useState(false);
  const [applied, setApplied] = useState(false);

  // The table is only needed here, so keep it out of the initial page load.
  useEffect(() => {
    if (!text.trim() || table) return;
    setFailed(false);
    import("@/data/hotspot-flags.json").then(
      (m) => setTable(m.default as FlagTable),
      () => setFailed(true),
    );
  }, [text, table]);

  const result = useMemo(
    () => table && text.trim() && importFlags(text, { JDKVersion, JVMVendor }, table),
    [table, text, JDKVersion, JVMVendor],
  );
  const args = result
    ? [...result.args].sort((a, b) => ORDER.indexOf(a.verdict) - ORDER.indexOf(b.verdict))
    : [];
  const inForm = args.filter((a) => a.inForm).length;
  const fatal = args.filter((a) => a.verdict === "fatal").length;
  const version = parseBaseVersion(JDKVersion);

  return (
    <>
      <Card title="Import and check existing flags" icon={<FileInput className="h-4 w-4" />}>
        <div className="space-y-1.5">
          <label htmlFor="importFlags" className="block text-xs text-muted-foreground">
            Paste a java command, JAVA_OPTS, Dockerfile line or @argfile. It is checked in your
            browser against the JDK selected above, and never sent anywhere.
          </label>
          <textarea
            id="importFlags"
            rows={5}
            spellCheck={false}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setApplied(false);
            }}
            placeholder="java -Xmx4g -XX:+UseConcMarkSweepGC -XX:+PrintGCDetails -jar app.jar"
            className="w-full rounded-md border border-input bg-transparent px-3 py-2 font-mono text-sm shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          />
        </div>

        {failed && (
          <p role="alert" className="text-xs text-destructive">
            Could not load the flag list. Change the text to try again.
          </p>
        )}
        {result && !args.length && (
          <p className="text-sm text-muted-foreground">No JVM flags found in this text.</p>
        )}
      </Card>
      {result && args.length > 0 && (
        <div className="space-y-4 rounded-xl border border-border bg-card p-5 sm:col-span-2">
          <p role="status" className="text-sm font-medium">
            {fatal > 0
              ? `JDK ${version} won't start with ${fatal === 1 ? "1 of these flags" : `${fatal} of these flags`}.`
              : `No flag here is known to stop JDK ${version} from starting.`}
          </p>
          <ul className="divide-y divide-border/60 rounded-lg border border-border/60">
            {args.map((a, i) => (
              <li key={i} className="flex items-start gap-3 px-3 py-2">
                <Badge className={`${VERDICTS[a.verdict].className} shrink-0`}>
                  {VERDICTS[a.verdict].label}
                </Badge>
                <div className="min-w-0 flex-1">
                  <div className="font-mono text-xs break-all">{a.arg}</div>
                  {a.note && <p className="text-xs text-muted-foreground mt-0.5">{a.note}</p>}
                </div>
                {!a.inForm && (
                  <span className="shrink-0 text-xs text-muted-foreground">Not in form</span>
                )}
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center gap-3">
            <Button
              size="sm"
              disabled={!inForm}
              onClick={() => {
                onApply(result.state);
                setApplied(true);
              }}
            >
              Load {inForm} of {args.length} into the form
            </Button>
            <p role="status" className="text-xs text-muted-foreground">
              {applied
                ? "Loaded."
                : "Replaces the current settings. Flags marked “Not in form” are left out."}
            </p>
          </div>
        </div>
      )}
    </>
  );
}
