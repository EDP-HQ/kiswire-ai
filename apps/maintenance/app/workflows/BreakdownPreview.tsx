"use client";

import { useRef, useState, type FormEvent } from "react";
import styles from "./workflows.module.css";

const fileTypes = ".pdf,.doc,.docx,.xls,.xlsx,.txt,.csv,.tsv,.md,.json,.log,.png,.jpg,.jpeg,.webp";
const fileLimit = 4 * 1024 * 1024;

export function BreakdownPreview() {
  const [files, setFiles] = useState<File[]>([]);
  const [reply, setReply] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const cameraPicker = useRef<HTMLInputElement>(null);

  function addFiles(incoming: File[]) {
    if (files.length + incoming.length > 4 || incoming.some(file => file.size > fileLimit)) {
      setError("Attach up to four files, with a maximum of 4 MB each.");
      return;
    }
    const extensions = fileTypes.split(",");
    if (incoming.some(file => !extensions.some(extension => file.name.toLowerCase().endsWith(extension)))) {
      setError("Choose a supported PDF, Word, Excel, text, or image file.");
      return;
    }
    setError("");
    setFiles(current => [...current, ...incoming]);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const machineId = String(fields.get("machineId") ?? "").trim();
    const observedAt = String(fields.get("observedAt") ?? "").trim();
    const symptom = String(fields.get("symptom") ?? "").trim();
    if (!machineId && !observedAt && !symptom && files.length === 0) {
      setError("Enter breakdown details, attach a file, or take a photo.");
      return;
    }

    const body = new FormData();
    body.set("division", "MAINTENANCE");
    body.set("message", [
      "Handle this as a machine breakdown report using the Maintenance breakdown-workflow.",
      "Return a Markdown checklist for the breakdown process: report details received, facts summarized, missing information to confirm, and supervisor review items. Separate supplied facts from suggestions; do not invent causes, downtime, or repair actions.",
      `Machine ID: ${machineId || "Not provided"}`,
      `Observed at (factory local time): ${observedAt || "Not provided"}`,
      `Technician observation: ${symptom || "Not provided; inspect the supplied attachment or image if present."}`,
    ].join("\n"));
    files.forEach(file => body.append("files", file));

    setPending(true);
    setError("");
    setReply("");
    try {
      const response = await fetch("/api/hub-chat", {
        method: "POST",
        headers: { "X-JARVIS-Composer": "1" },
        body,
      });
      const result = await response.json().catch(() => null);
      if (response.redirected || response.status === 401) throw new Error("Sign in again before sending the breakdown report.");
      if (!response.ok || typeof result?.reply !== "string") {
        throw new Error(result?.detail ?? result?.message ?? "The Maintenance agent could not prepare the draft.");
      }
      setReply(result.reply);
      setFiles([]);
      form.reset();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Unable to send the breakdown report.");
    } finally {
      setPending(false);
    }
  }

  return <section className={styles.panel}>
    <h2>Send breakdown to the Maintenance agent</h2>
    <p>The agent prepares a draft from your text and attachments. A maintenance supervisor must review it.</p>
    <form className={styles.form} onSubmit={submit}>
      <label>Machine ID
        <input name="machineId" type="text" maxLength={80} placeholder="Example: M-104" disabled={pending} />
      </label>
      <label>Observed at (factory local time)
        <input name="observedAt" type="datetime-local" disabled={pending} />
      </label>
      <label>What did you observe?
        <textarea name="symptom" maxLength={1000} rows={4} disabled={pending}
          placeholder="Describe the breakdown, warning, sound, or visible condition." />
      </label>
      <div className={styles.tools}>
        <button type="button" disabled={pending} onClick={() => picker.current?.click()}>Add files or image</button>
        <button type="button" disabled={pending} onClick={() => cameraPicker.current?.click()}>Take photo</button>
        <input ref={picker} hidden type="file" multiple accept={fileTypes}
          onChange={event => { addFiles(Array.from(event.target.files ?? [])); event.target.value = ""; }} />
        <input ref={cameraPicker} hidden type="file" accept="image/*" capture="environment"
          onChange={event => { addFiles(Array.from(event.target.files ?? [])); event.target.value = ""; }} />
        <button type="submit" disabled={pending}>{pending ? "Preparing draft…" : "Send to agent"}</button>
      </div>
      {files.length > 0 && <ul aria-label="Attached files">
        {files.map((file, index) => <li key={`${file.name}-${index}`}>
          {file.name} <button type="button" disabled={pending} aria-label={`Remove ${file.name}`}
            onClick={() => setFiles(current => current.filter((_, item) => item !== index))}>Remove</button>
        </li>)}
      </ul>}
    </form>
    {error && <p role="alert">{error}</p>}
    {reply && <section className={styles.result} aria-live="polite">
      <h3>Maintenance agent draft</h3>
      <div className={styles.agentReply}>{reply}</div>
      <p>Review and confirm the report with a maintenance supervisor before taking action.</p>
    </section>}
  </section>;
}
