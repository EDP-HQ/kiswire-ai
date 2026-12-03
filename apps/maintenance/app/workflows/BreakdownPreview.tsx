"use client";

import { useState, type FormEvent } from "react";
import { breakdownForm, makeBreakdownPreview } from "./breakdown-workflow";
import styles from "./workflows.module.css";

export function BreakdownPreview() {
  const [preview, setPreview] = useState<ReturnType<typeof makeBreakdownPreview>>(null);
  const [error, setError] = useState("");

  function handlePreview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const output = makeBreakdownPreview({
      machineId: String(fields.get("machineId") ?? ""),
      observedAt: String(fields.get("observedAt") ?? ""),
      symptom: String(fields.get("symptom") ?? ""),
    });
    setPreview(output);
    setError(output ? "" : "Enter a machine ID, the time observed, and what happened.");
  }

  return <section className={styles.panel}>
    <h2>Technician form preview</h2>
    <p>Use sample data only. This preview stays on the page and does not call the AI or save a work order.</p>
    <form className={styles.form} onSubmit={handlePreview} onChange={() => { setPreview(null); setError(""); }}>
      {breakdownForm.fields.map(field => <label key={field.name}>
        {field.label}
        {field.type === "textarea" ?
          <textarea name={field.name} maxLength={field.maxLength} rows={4} required placeholder="Example: Unusual vibration was observed." /> :
          <input name={field.name} type={field.type} required
            {...(field.type === "text" ? { maxLength: field.maxLength, placeholder: "DEMO-MACHINE-01" } : {})} />}
      </label>)}
      <div><button type="submit">Preview report</button></div>
    </form>
    {error && <p role="alert">{error}</p>}
    <div aria-live="polite">
      {preview && <section className={styles.result}>
        <h3>Sample report</h3>
        <dl>
          <dt>Machine ID</dt><dd>{preview.machineId}</dd>
          <dt>Observed at</dt><dd>{preview.observedAt} (factory local time)</dd>
          <dt>Technician observation</dt><dd>{preview.symptom}</dd>
        </dl>
        <p>Cause and downtime were not assessed. No report was submitted.</p>
      </section>}
    </div>
  </section>;
}

