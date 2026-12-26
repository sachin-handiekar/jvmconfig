import type { ReactNode } from "react";
import { VERDICTS } from "@/components/verdicts";
import { Badge } from "@/components/ui/badge";
import { OUTPUT_FORMATS, renderFormat } from "@/lib/formats";
import type { Block } from "@/lib/guides";
import { buildFlags, encodeState } from "@/lib/jvm";

const linkClass = "text-primary underline underline-offset-4 hover:no-underline";

/** Lets a line break between arguments, but not after the dash that starts one. */
function Code({ children }: { children: string }) {
  return children.split(/(\s+)/).map((token, i) =>
    token.trim() ? (
      <span key={i} data-token className="inline-block max-w-full break-words">
        {token}
      </span>
    ) : (
      token
    ),
  );
}

/** Renders `code`, **bold** and [links](/path). */
function Text({ children }: { children: string }): ReactNode {
  return children.split(/(`[^`]+`|\*\*[^*]+\*\*|\[[^\]]+\]\([^)]+\))/).map((part, i) => {
    if (part.startsWith("`")) {
      return (
        <code key={i} className="rounded bg-muted px-1 py-0.5 font-mono text-[0.9em] break-words">
          <Code>{part.slice(1, -1)}</Code>
        </code>
      );
    }
    if (part.startsWith("**")) return <strong key={i}>{part.slice(2, -2)}</strong>;
    const link = part.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
    if (!link) return part;
    return (
      <a key={i} href={link[2]} className={linkClass}>
        {link[1]}
      </a>
    );
  });
}

function Table({ head, rows }: { head: string[]; rows: ReactNode[][] }) {
  return (
    // Focusable, so a keyboard can scroll it on a narrow screen.
    <div
      className="overflow-x-auto rounded-lg border border-border"
      tabIndex={0}
      role="region"
      aria-label={head.filter(Boolean).join(", ")}
    >
      <table className="w-full text-left text-sm">
        <thead className="bg-muted/60 text-xs text-muted-foreground">
          <tr>
            {head.map((h) => (
              <th key={h} scope="col" className="px-3 py-2 font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border/60">
          {rows.map((row, i) => (
            <tr key={i}>
              {row.map((cell, j) => (
                <td key={j} className="px-3 py-2 align-top">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function GuideBlock({ block }: { block: Block }) {
  if (typeof block === "string") {
    return (
      <p className="leading-relaxed">
        <Text>{block}</Text>
      </p>
    );
  }
  if ("list" in block) {
    return (
      <ul className="list-disc space-y-2 pl-5 leading-relaxed">
        {block.list.map((item) => (
          <li key={item}>
            <Text>{item}</Text>
          </li>
        ))}
      </ul>
    );
  }
  if ("table" in block) {
    const rows = block.table.rows.map((row) => row.map((c, i) => <Text key={i}>{c}</Text>));
    return <Table head={block.table.head} rows={rows} />;
  }
  if ("flags" in block) {
    const jdk = block.flags.JDKVersion.split(" ")[0];
    const rows = block.flags.rows.map(([flag, verdict, advice]) => [
      <code key="flag" className="font-mono text-xs break-all">
        {flag}
      </code>,
      <Badge key="verdict" className={`${VERDICTS[verdict].className} whitespace-nowrap`}>
        {VERDICTS[verdict].label}
      </Badge>,
      <Text key="advice">{advice}</Text>,
    ]);
    return <Table head={["Flag", `On JDK ${jdk}`, "Instead"]} rows={rows} />;
  }
  const { label, state, format = "shell" } = block.example;
  const output = renderFormat(
    OUTPUT_FORMATS.find((f) => f.id === format)!,
    buildFlags(state),
  );
  return (
    <figure className="overflow-hidden rounded-xl border border-border bg-card">
      <figcaption className="border-b border-border/60 bg-muted/40 px-4 py-2 text-sm font-medium">
        {label}
      </figcaption>
      <pre className="whitespace-pre-wrap break-words px-4 py-4 font-mono text-[13px] leading-relaxed">
        <Code>{output}</Code>
      </pre>
      <a
        href={`/?c=${encodeURIComponent(encodeState(state))}`}
        className={`block border-t border-border/60 px-4 py-3 text-sm ${linkClass}`}
      >
        Open in the configurator
      </a>
    </figure>
  );
}
