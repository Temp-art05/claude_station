import type { ButtonHTMLAttributes, HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

/**
 * Filter chip. The same folder filter row was hand-rolled in four places
 * (knowledge, workflows, attach-from-library) and had already drifted apart, so
 * it lives here once. Chips sit inside a `ChipGroup` card: plain text when
 * idle, a white pill when selected.
 */
export function FilterChip({
  selected = false,
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { selected?: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      className={cn(
        "m3-label-md h-8 cursor-pointer rounded-lg px-3.5 font-semibold whitespace-nowrap",
        "transition-[background-color,color] duration-200 ease-emphasized",
        selected
          ? "bg-inverse-surface text-on-inverse-surface"
          : "text-ink-muted hover:bg-white/8 hover:text-ink",
        className,
      )}
      {...props}
    />
  );
}

/** The card a row of filter chips sits in. Wraps onto more rows when narrow. */
export function ChipGroup({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div role="group" className={cn("segment flex-wrap", className)} {...props} />;
}
