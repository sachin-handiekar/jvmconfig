import { useEffect, useState, type RefObject } from "react";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * Keeps the result in reach on small screens, where it sits below a long form.
 * Hidden while the output itself is on screen.
 */
export function MobileBar({
  outputRef,
  flagCount,
  problems,
  copied,
  onCopy,
}: {
  outputRef: RefObject<HTMLElement | null>;
  flagCount: string;
  problems: number;
  copied: boolean;
  onCopy: () => void;
}) {
  const [outputVisible, setOutputVisible] = useState(false);
  useEffect(() => {
    if (!outputRef.current) return;
    const observer = new IntersectionObserver(([entry]) => setOutputVisible(entry.isIntersecting));
    observer.observe(outputRef.current);
    return () => observer.disconnect();
  }, [outputRef]);

  if (outputVisible) return null;
  return (
    <div
      role="region"
      aria-label="Result"
      className="fixed inset-x-0 bottom-0 z-20 flex items-center gap-2 border-t border-border bg-background/95 px-6 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-sm lg:hidden"
    >
      <p className="flex-1 text-sm">
        {flagCount}
        {problems > 0 && <span className="block text-xs text-destructive">Won't start as set</span>}
      </p>
      <Button
        variant="outline"
        onClick={() => outputRef.current?.scrollIntoView({ behavior: "smooth" })}
      >
        View
      </Button>
      <Button onClick={onCopy} className="gap-2">
        {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
        {copied ? "Copied" : "Copy"}
      </Button>
    </div>
  );
}
