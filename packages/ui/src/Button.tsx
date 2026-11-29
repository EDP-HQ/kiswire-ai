import * as React from "react";
export function Button(p: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button {...p} style={{ padding: "8px 14px", borderRadius: 6, border: "1px solid #0a6", background: "#0a6", color: "#fff", cursor: "pointer", ...p.style }} />;
}
