import { forwardRef, type ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

type Variant = "primary" | "secondary" | "ghost" | "danger" | "outlined";
type Size = "sm" | "md" | "icon";

/**
 * The M3 button set. `primary` is the filled button, `secondary` the tonal one,
 * `ghost` the text button — the old names are kept because every call site uses
 * them. Hover/press tints come from the `state-layer` utility (currentColor at
 * the M3 opacities) rather than a hard-coded white overlay, so the veil is
 * always in the button's own on-colour.
 */
const variants: Record<Variant, string> = {
  primary: "bg-primary text-on-primary hover:bg-primary-hover",
  secondary: "bg-white/8 text-ink hover:bg-white/12",
  ghost: "text-ink hover:bg-white/8",
  danger: "bg-err/16 text-err hover:bg-err/22",
  outlined: "border border-outline/70 text-primary hover:border-primary/60",
};

const sizes: Record<Size, string> = {
  sm: "h-8 gap-1.5 rounded-md px-3 text-xs",
  md: "h-9 gap-1.5 rounded-lg px-4 text-sm",
  icon: "h-9 w-9 rounded-lg inline-flex items-center justify-center",
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = "secondary", size = "md", ...props }, ref) => (
    <button
      ref={ref}
      className={cn(
        "state-layer inline-flex cursor-pointer items-center justify-center font-semibold whitespace-nowrap",
        "transition-[background-color,box-shadow,color,transform,border-color]",
        "duration-150 ease-standard active:scale-[0.98]",
        "disabled:pointer-events-none disabled:opacity-40",
        "focus-visible:ring-2 focus-visible:ring-primary/45 focus-visible:ring-offset-2",
        "focus-visible:ring-offset-surface-dim focus-visible:outline-none",
        variants[variant],
        sizes[size],
        className,
      )}
      {...props}
    />
  ),
);
Button.displayName = "Button";

/**
 * Icon button: a 32px round target whose glyph is the whole label. Same
 * tones as Button, minus the text metrics.
 */
export const IconButton = forwardRef<
  HTMLButtonElement,
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; dense?: boolean }
>(({ className, variant = "ghost", dense = false, ...props }, ref) => (
  <button
    ref={ref}
    className={cn(
      "state-layer inline-flex cursor-pointer items-center justify-center rounded-pill",
      "transition-[background-color,box-shadow,color,transform] duration-200 ease-emphasized",
      "active:scale-[0.94] disabled:pointer-events-none disabled:opacity-40",
      "focus-visible:ring-2 focus-visible:ring-primary/45 focus-visible:outline-none",
      dense ? "h-7 w-7" : "h-8 w-8",
      variants[variant],
      className,
    )}
    {...props}
  />
));
IconButton.displayName = "IconButton";
