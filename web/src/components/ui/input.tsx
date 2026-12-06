import { forwardRef, type InputHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

/**
 * M3 outlined text field. Focus thickens the outline to 2px via an inset
 * shadow rather than a real border, so the field doesn't shift its content by a
 * pixel when you click into it.
 */
const base =
  "w-full rounded-lg border border-transparent bg-black/18 px-3 py-1.5 text-sm text-ink " +
  "placeholder:text-ink-faint " +
  "transition-[border-color,background-color,box-shadow] duration-200 ease-emphasized " +
  "hover:bg-black/24 " +
  "focus:border-primary/70 focus:shadow-[0_0_0_3px_color-mix(in_srgb,var(--color-primary)_18%,transparent)] " +
  "focus:outline-none disabled:opacity-50";

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  ({ className, ...props }, ref) => (
    <input ref={ref} className={cn(base, "h-9", className)} {...props} />
  ),
);
Input.displayName = "Input";

export const Textarea = forwardRef<
  HTMLTextAreaElement,
  TextareaHTMLAttributes<HTMLTextAreaElement>
>(({ className, ...props }, ref) => (
  <textarea ref={ref} className={cn(base, "min-h-[72px] resize-y", className)} {...props} />
));
Textarea.displayName = "Textarea";

export function Label({ className, ...props }: React.LabelHTMLAttributes<HTMLLabelElement>) {
  return (
    <label
      className={cn("m3-label-md mb-1 block font-semibold text-ink-muted", className)}
      {...props}
    />
  );
}
