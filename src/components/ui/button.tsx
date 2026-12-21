import type { ComponentProps } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 rounded-md font-medium text-sm transition-colors disabled:pointer-events-none disabled:opacity-35",
  {
    variants: {
      variant: {
        default: "bg-accent text-white hover:bg-indigo-800",
        ghost: "text-muted hover:bg-black/5 hover:text-ink",
        outline: "border border-line bg-white hover:bg-neutral-50",
      },
      size: { default: "h-9 px-3", icon: "size-8" },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

export function Button({ className, variant, size, ...props }:
  ComponentProps<"button"> & VariantProps<typeof buttonVariants>) {
  return <button type="button" className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}
