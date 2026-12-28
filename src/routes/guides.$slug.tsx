import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { Coffee } from "lucide-react";
import { GuideBlock } from "@/components/guide-content";
import { GuideLinks } from "@/components/guide-links";
import { SiteFooter } from "@/components/site-footer";
import { ThemeToggle } from "@/components/theme-toggle";
import { findGuide } from "@/lib/guides";

export const Route = createFileRoute("/guides/$slug")({
  beforeLoad: ({ params }) => {
    if (!findGuide(params.slug)) throw notFound();
  },
  head: ({ params }) => {
    const guide = findGuide(params.slug);
    if (!guide) return {};
    const url = `https://jvmconfig.in/guides/${guide.slug}`;
    return {
      meta: [
        { title: `${guide.title} | jvmconfig.in` },
        { name: "description", content: guide.description },
        { property: "og:type", content: "article" },
        { property: "og:title", content: guide.title },
        { property: "og:description", content: guide.description },
        { property: "og:url", content: url },
      ],
      links: [{ rel: "canonical", href: url }],
    };
  },
  component: GuidePage,
});

function GuidePage() {
  const guide = findGuide(Route.useParams().slug)!;
  return (
    <>
      <header className="border-b border-border/60">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-6 py-4">
          <Link to="/" className="flex items-center gap-3 text-sm font-semibold">
            <span className="grid h-9 w-9 place-items-center rounded-lg border border-primary/30 bg-primary/15 text-primary">
              <Coffee className="h-5 w-5" />
            </span>
            JVM Configurator
          </Link>
          <ThemeToggle />
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-6 py-10">
        <article className="space-y-10">
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{guide.title}</h1>
          {guide.sections.map((section, i) => (
            <section key={i} className="space-y-4">
              {section.heading && (
                <h2 className="text-xl font-semibold tracking-tight">{section.heading}</h2>
              )}
              {section.blocks.map((block, j) => (
                <GuideBlock key={j} block={block} />
              ))}
            </section>
          ))}
        </article>
        <div className="mt-16 border-t border-border/60 pt-10">
          <GuideLinks heading="More guides" exclude={guide.slug} />
        </div>
        <SiteFooter />
      </main>
    </>
  );
}
