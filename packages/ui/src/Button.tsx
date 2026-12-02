import * as React from "react";
import styles from "./theme.module.css";

export function Button({ className, variant = "primary", ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary";
}) {
  return <button {...props} className={[styles.button, className].filter(Boolean).join(" ")} data-variant={variant} />;
}
