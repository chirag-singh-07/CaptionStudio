import * as React from "react";
import { cn } from "@/lib/utils";

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, ...props }, ref) => (
    <input
      ref={ref}
      className={cn(
        "flex h-8 w-full rounded-lg border border-[#2C2D31] bg-[#202125] px-2.5 py-1 text-xs text-[#F4F4F5] placeholder:text-[#6E7078] focus:border-[#D3F36B]/70 focus:outline-none disabled:cursor-not-allowed disabled:opacity-50",
        className
      )}
      {...props}
    />
  )
);
Input.displayName = "Input";

export const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(({ className, ...props }, ref) => (
  <textarea
    ref={ref}
    className={cn(
      "flex min-h-[54px] w-full rounded-lg border border-[#2C2D31] bg-[#202125] px-2.5 py-1.5 text-xs text-[#F4F4F5] placeholder:text-[#6E7078] focus:border-[#D3F36B]/70 focus:outline-none disabled:cursor-not-allowed disabled:opacity-50",
      className
    )}
    {...props}
  />
));
Textarea.displayName = "Textarea";

export const Label = React.forwardRef<HTMLLabelElement, React.LabelHTMLAttributes<HTMLLabelElement>>(
  ({ className, ...props }, ref) => (
    <label
      ref={ref}
      className={cn("block text-[11px] font-semibold text-[#92939C] mb-1.5", className)}
      {...props}
    />
  )
);
Label.displayName = "Label";
