import * as React from "react";
// Shared form field so every division looks the same
export function FormField({ label, children }: { label: string; children: React.ReactNode }) {
  return <label style={{ display: "block", marginBottom: 12 }}><div style={{ fontSize: 12, opacity: .7 }}>{label}</div>{children}</label>;
}
