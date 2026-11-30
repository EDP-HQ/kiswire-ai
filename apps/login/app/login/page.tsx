"use client";
import { useState, type FormEvent } from "react";
import { Button, FormField } from "@factory_ai/ui";
import { loginDestination } from "../divisions";

export default function Login() {
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    const form = new FormData(event.currentTarget);
    try {
      const response = await fetch("/api/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          groupId: String(form.get("groupId") ?? "").trim(),
          userId: String(form.get("userId") ?? "").trim(),
          password: form.get("password"),
        }),
      });
      if (!response.ok) {
        setError(response.status === 503
          ? "Sign-in is unavailable. Please try again shortly."
          : "Check your Group ID, User ID, and password.");
        return;
      }
      const { divisionHome } = await response.json();
      const next = new URLSearchParams(location.search).get("next");
      location.href = loginDestination(next, location.href) ?? loginDestination(divisionHome, location.href) ?? "/";
    } catch {
      setError("Sign-in is unavailable. Please try again shortly.");
    } finally {
      setSubmitting(false);
    }
  }
  return (
    <div style={{ maxWidth: 360, margin: "10vh auto", fontFamily: "system-ui" }}>
      <h2>Kiswire J.A.R.V.I.S.</h2>
      <form method="post" onSubmit={submit}>
        <FormField label="Group ID"><input name="groupId" maxLength={2} required /></FormField>
        <FormField label="User ID"><input name="userId" autoComplete="username" maxLength={20} required /></FormField>
        <FormField label="Password">
          <input name="password" type="password" autoComplete="current-password" maxLength={20} required />
        </FormField>
        <Button type="submit" disabled={submitting}>{submitting ? "Signing in…" : "Login"}</Button>
        {error && <p role="alert" style={{ color: "red" }}>{error}</p>}
      </form>
    </div>
  );
}
