import type { ReactNode } from "react";

export function Card({
  children,
  title,
  icon,
}: {
  children: ReactNode;
  title?: string;
  icon?: ReactNode;
}) {
  return (
    <section className="rounded-xl border border-border bg-card shadow-[var(--shadow-card)]">
      {title && (
        <h2 className="flex items-center gap-2 px-5 py-3 border-b border-border/60 text-sm font-medium">
          <span className="text-primary">{icon}</span>
          {title}
        </h2>
      )}
      <div className="p-5">{children}</div>
    </section>
  );
}
