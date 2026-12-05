import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#D3F36B] disabled:pointer-events-none disabled:opacity-45 cursor-pointer",
  {
    variants: {
      variant: {
        default:
          "border border-[#2C2D31] bg-[#202125] text-[#F4F4F5] hover:border-[#494A52] hover:bg-[#292A30]",
        primary:
          "border border-[#D3F36B] bg-[#D3F36B] text-[#141610] hover:bg-[#E0FF88] font-bold",
        purple:
          "border border-[#7765BD] bg-[#59468D] text-[#F0ECFF] hover:bg-[#6A54A6]",
        ghost:
          "border border-transparent bg-transparent text-[#C8C9D0] hover:bg-[#202125] hover:text-[#F4F4F5]",
        danger:
          "border border-[#5A2D32] bg-[#2E1A1D] text-[#FCA5A5] hover:bg-[#3F2126]",
      },
      size: {
        default: "h-9 px-3.5 py-2",
        sm: "h-7 px-2.5 text-[11px]",
        lg: "h-10 px-4 text-sm",
        icon: "h-8 w-8 p-0",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, ...props }, ref) => (
    <button
      ref={ref}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
);
Button.displayName = "Button";
