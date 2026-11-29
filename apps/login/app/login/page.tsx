"use client";
import { useState } from "react";
import { Button, FormField } from "@kiswire/ui";

export default function Login() {
  const [u, setU] = useState(""); const [p, setP] = useState(""); const [err, setErr] = useState("");
  async function submit() {
    const r = await fetch("/api/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username: u, password: p }) });
    if (!r.ok) return setErr("Invalid user or password");
    const { divisionHome } = await r.json();
    const next = new URLSearchParams(location.search).get("next");
    location.href = next ?? divisionHome ?? "/";
  }
  return (
    <div style={{ maxWidth: 360, margin: "10vh auto", fontFamily: "system-ui" }}>
      <h2>Kiswire J.A.R.V.I.S.</h2>
      <FormField label="User ID"><input value={u} onChange={(e) => setU(e.target.value)} /></FormField>
      <FormField label="Password"><input type="password" value={p} onChange={(e) => setP(e.target.value)} /></FormField>
      <Button onClick={submit}>Login</Button> <span style={{ color: "red" }}>{err}</span>
    </div>
  );
}
