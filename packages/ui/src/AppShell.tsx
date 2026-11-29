import * as React from "react";
export function AppShell({ title, user, children }: { title: string; user?: string; children: React.ReactNode }) {
  return (
    <div style={{ fontFamily: "system-ui", minHeight: "100vh" }}>
      <header style={{ display: "flex", justifyContent: "space-between", padding: "10px 20px", background: "#0b1f2a", color: "#fff" }}>
        <b>KISWIRE J.A.R.V.I.S. | {title}</b><span>{user}</span>
      </header>
      <main style={{ padding: 20 }}>{children}</main>
    </div>
  );
}
