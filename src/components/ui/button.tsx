import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";

const styles = cva("button", {
  variants: { variant: { primary: "button-primary", outline: "button-outline", ghost: "button-ghost", danger: "button-danger" }, size: { default: "", small: "button-small" } },
  defaultVariants: { variant: "primary", size: "default" },
});

export function Button({ asChild, variant, size, className, ...props }: ComponentProps<"button"> & VariantProps<typeof styles> & { asChild?: boolean }) {
  const Component = asChild ? Slot : "button";
  return <Component className={styles({ variant, size, className })} {...props} />;
}
