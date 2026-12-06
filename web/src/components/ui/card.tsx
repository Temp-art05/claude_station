import type { HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

/**
 * An M3 surface-container sheet in liquid glass. `interactive` adds the hover
 * sheen and press squash — use it only where the whole card is clickable, so
 * the motion means "this responds" rather than being decoration.
 */
export function Card({
  className,
  interactive = false,
  ...props
}: HTMLAttributes<HTMLDivElement> & { interactive?: boolean }) {
  return (
    <div
      className={cn(
        "liquid rounded-xl p-5",
        interactive && "liquid-interactive cursor-pointer",
        className,
      )}
      {...props}
    />
  );
}

/**
 * M3 label chip. Tonal fill, no outline — the outline was what made these read
 * as small buttons. `glow` keeps the lit ring for status that must carry across
 * a long list.
 */
export function Badge({
  className,
  tone = "default",
  glow = false,
  ...props
}: HTMLAttributes<HTMLSpanElement> & {
  tone?: "default" | "accent" | "ok" | "warn" | "err" | "think";
  /** Lit border + halo in the tone's own colour, for status seen at a glance. */
  glow?: boolean;
}) {
  const tones = {
    default: "bg-white/10 text-ink",
    accent: "bg-primary/22 text-on-primary-container",
    ok: "bg-ok/20 text-ok",
    warn: "bg-warn/20 text-warn",
    err: "bg-err/20 text-err",
    think: "bg-tertiary/20 text-tertiary",
  };
  return (
    <span
      className={cn(
        "m3-label-sm inline-flex items-center rounded-pill px-2 py-0.5 font-semibold",
        tones[tone],
        // currentColor keeps the halo in sync with whichever tone is applied.
        glow && "border border-current/50 px-2 font-semibold",
        className,
      )}
      {...props}
    />
  );
}
