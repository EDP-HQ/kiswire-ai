import * as React from "react";
import styles from "./theme.module.css";

export function FormField({ label, children, className }: {
  label: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return <label className={[styles.field, className].filter(Boolean).join(" ")}><span>{label}</span>{children}</label>;
}
