import { GitFork } from "lucide-react";

/** Netlify's open source plan requires its link to stay on the main page. */
export function SiteFooter() {
  return (
    <footer className="mt-16 flex flex-wrap items-center justify-center gap-4 border-t border-border/60 pt-10">
      <a
        href="https://www.netlify.com"
        className="rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
      >
        {/* A local copy, since the Content-Security-Policy blocks images from other sites. */}
        <img
          src="/netlify-badge.svg"
          alt="Built with Netlify"
          width={168}
          height={40}
          className="h-10 w-auto"
        />
      </a>
      <a
        href="https://github.com/sachin-handiekar/jvmconfig/fork"
        className="inline-flex h-10 items-center gap-2 rounded-full border border-border bg-card px-5 text-sm font-medium transition hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
      >
        <GitFork aria-hidden="true" className="h-4 w-4" />
        Fork me on GitHub
      </a>
    </footer>
  );
}
