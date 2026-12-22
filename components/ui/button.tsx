import { cloneElement, isValidElement } from "react";
import { Button as ButtonPrimitive } from "@base-ui/react/button";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

// Heights: 44px by default. "sm" is for dense desktop rows and grows back to
// 44px on touch screens.
const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center rounded-md border border-transparent bg-clip-padding text-body-sm font-medium whitespace-nowrap no-underline transition-[color,background-color,border-color] outline-none select-none hover:no-underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:pointer-events-none disabled:border-transparent disabled:bg-surface-container-high disabled:text-on-surface-variant data-disabled:pointer-events-none data-disabled:bg-surface-container-high data-disabled:text-on-surface-variant [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        // The accent: one per page, for the page's main action.
        default:
          "bg-primary-container font-semibold text-on-primary-container hover:bg-[color-mix(in_srgb,var(--primary-container)_88%,black)]",
        ink: "bg-on-surface text-surface hover:bg-on-surface/85",
        outline:
          "border-input/60 bg-surface-container-lowest text-on-surface hover:border-input hover:bg-surface-container-low aria-expanded:bg-surface-container",
        secondary:
          "bg-surface-container-high text-on-surface hover:bg-surface-container-highest",
        ghost:
          "text-on-surface hover:bg-surface-container-high aria-expanded:bg-surface-container-high",
        destructive:
          "border-error/40 bg-surface-container-lowest text-error hover:border-error hover:bg-error/8",
        link: "h-auto px-0 text-primary underline decoration-current/40 underline-offset-4 hover:decoration-current",
      },
      size: {
        default: "h-11 gap-2 px-4",
        xs: "h-8 gap-1 px-2.5 text-label-sm pointer-coarse:h-11 [&_svg:not([class*='size-'])]:size-3.5",
        sm: "h-9 gap-1.5 px-3 pointer-coarse:h-11",
        lg: "h-12 gap-2 px-5 text-body-md",
        icon: "size-11",
        "icon-xs": "size-8 pointer-coarse:size-11",
        "icon-sm": "size-9 pointer-coarse:size-11",
        "icon-lg": "size-12",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

type ButtonProps = Omit<ButtonPrimitive.Props, "render" | "nativeButton"> &
  VariantProps<typeof buttonVariants> & {
    /** A link to draw as a button. It stays a link for keyboards and screen readers. */
    render?: React.ReactElement<{ className?: string }>;
  };

function Button({
  className,
  variant = "default",
  size = "default",
  render,
  ...props
}: ButtonProps) {
  const classes = cn(buttonVariants({ variant, size }), className as string | undefined);
  // Base UI would add role="button" to the link, which hides where it goes.
  if (isValidElement(render)) {
    return cloneElement(render, {
      ...props,
      "data-slot": "button",
      className: cn(classes, render.props.className),
    } as object);
  }
  return <ButtonPrimitive data-slot="button" className={classes} {...props} />;
}

export { Button, buttonVariants };
