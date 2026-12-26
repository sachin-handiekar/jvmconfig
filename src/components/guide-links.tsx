import { Link } from "@tanstack/react-router";
import { GUIDES } from "@/lib/guides";

/** Links to every guide except `exclude`. */
export function GuideLinks({ heading, exclude }: { heading: string; exclude?: string }) {
  return (
    <section aria-labelledby="guides">
      <h2 id="guides" className="text-xl font-semibold tracking-tight">
        {heading}
      </h2>
      <ul className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        {GUIDES.filter((g) => g.slug !== exclude).map((g) => (
          <li key={g.slug}>
            <Link
              to="/guides/$slug"
              params={{ slug: g.slug }}
              className="block h-full rounded-lg border border-border bg-card p-4 transition hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
            >
              <span className="block text-sm font-medium">{g.title}</span>
              <span className="mt-1 block text-xs text-muted-foreground">{g.description}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
