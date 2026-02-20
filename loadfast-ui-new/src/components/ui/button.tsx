// src/components/ui/button.tsx

import * as React from "react";
import { cn } from "../../lib/utils";

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "default" | "ghost" | "outline" | "link";
  size?: "default" | "sm" | "lg" | "icon";
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = "default", size = "default", ...props }, ref) => (
    <button
      ref={ref}
      className={cn(
        "inline-flex items-center justify-center rounded-md text-sm font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-slate-400 focus:ring-offset-2 disabled:opacity-50 disabled:pointer-events-none",
        // Variant styles
        {
          "bg-slate-900 text-white hover:bg-slate-800 dark:bg-slate-200 dark:text-slate-900 dark:hover:bg-slate-100":
            variant === "default",
          "bg-transparent hover:bg-slate-100 dark:hover:bg-slate-800":
            variant === "ghost",
          "border border-slate-200 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800":
            variant === "outline",
          "text-slate-900 underline-offset-4 hover:underline dark:text-slate-100":
            variant === "link",
        },
        // Size styles
        {
          "h-10 px-4 py-2": size === "default",
          "h-9 px-3 rounded-md": size === "sm",
          "h-11 px-8 rounded-md": size === "lg",
          "h-10 w-10": size === "icon",
        },
        className // User-provided classes
      )}
      {...props}
    />
  )
);

Button.displayName = "Button";

export { Button };
