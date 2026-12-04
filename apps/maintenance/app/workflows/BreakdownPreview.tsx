"use client";

import { useRef, useState, type FormEvent } from "react";
import styles from "./workflows.module.css";

const fileTypes = ".pdf,.doc,.docx,.xls,.xlsx,.txt,.csv,.tsv,.md,.json,.log,.png,.jpg,.jpeg,.webp";
const fileLimit = 4 * 1024 * 1024;

export function BreakdownPreview() {
  const [files, setFiles] = useState<File[]>([]);
  const [reply, setReply] = useState("");
  const [conversationContext, setConversationContext] = useState("");
  const [followUp, setFollowUp] = useState("");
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
    const message = [
      "Handle this as a machine breakdown report using the Maintenance breakdown-workflow.",
      "Follow the approved Machine Breakdown workflow: summarize only evidence supplied by the user, ask for missing machine ID or observation time, separate facts from suggestions, and do not infer a cause or repair action.",
      "Return a draft with RemarkTitle, RemarkIMachine, DateReport, EvidanceReport, and RemarkReport. Mark RemarkID as pending. Do not claim the record was saved; a supervisor reviews the draft outside this form.",
      `Machine ID: ${machineId || "Not provided"}`,
      `Observed at (factory local time): ${observedAt || "Not provided"}`,
      `Technician observation: ${symptom || "Not provided; inspect the supplied attachment or image if present."}`,
    ].join("\n");
    body.set("message", message);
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
      setConversationContext(message);
      setFiles([]);
      form.reset();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Unable to send the breakdown report.");
    } finally {
      setPending(false);
    }
  }

  async function addDetails(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || (!followUp.trim() && files.length === 0)) return;
    const body = new FormData();
    body.set("division", "MAINTENANCE");
    body.set("message", [
      "Continue the existing Machine Breakdown Report; do not start a new report.",
      "Merge the new details and attachments with the prior report. Keep facts tied to their evidence, state what remains missing or unclear, and do not guess the cause.",
      "Update the draft fields RemarkTitle, RemarkIMachine, DateReport, EvidanceReport, and RemarkReport. Leave RemarkID pending and do not claim that anything was saved.",
      `Prior report: ${conversationContext}`,
      `Prior draft: ${reply}`,
      `Additional technician information: ${followUp.trim() || "No additional text."}`,
    ].join("\n\n"));
    files.forEach(file => body.append("files", file));
    setPending(true);
    setError("");
    try {
      const response = await fetch("/api/hub-chat", { method: "POST", headers: { "X-JARVIS-Composer": "1" }, body });
      const result = await response.json().catch(() => null);
      if (response.redirected || response.status === 401) throw new Error("Sign in again before adding breakdown details.");
      if (!response.ok || typeof result?.reply !== "string") throw new Error(result?.detail ?? result?.message ?? "The Maintenance agent could not update the draft.");
      setConversationContext(current => `${current}\nAdditional technician information: ${followUp.trim() || "See attached evidence."}`);
      setReply(result.reply);
      setFollowUp("");
      setFiles([]);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Unable to update the breakdown draft.");
    } finally {
      setPending(false);
    }
  }

  return <section className={styles.panel}>
    <h2>Send breakdown to the Maintenance agent</h2>
    <p>The agent prepares a draft from your text and attachments. A maintenance supervisor must review it.</p>
    <form className={styles.form} onSubmit={submit}>
      <label>Machine ID
        <input name="machineId" type="text" maxLength={80} placeholder="Example: M-104" required disabled={pending} />
      </label>
      <label>Observed at (factory local time)
        <input name="observedAt" type="datetime-local" required disabled={pending} />
      </label>
      <label>What did you observe?
        <textarea name="symptom" maxLength={1000} rows={4} required disabled={pending}
          placeholder="Describe the breakdown, warning, sound, or visible condition." />
      </label>
      {reply && <label>Tell me more?
        <textarea name="followUp" maxLength={1000} rows={3} value={followUp} onChange={event => setFollowUp(event.target.value)} disabled={pending}
          placeholder="Add another detail from the technician." />
      </label>}
      <div className={styles.tools}>
        <button type="button" disabled={pending} onClick={() => picker.current?.click()}>Add files or image</button>
        <button type="button" disabled={pending} onClick={() => cameraPicker.current?.click()}>Take photo</button>
        <input ref={picker} hidden type="file" multiple accept={fileTypes}
          onChange={event => { addFiles(Array.from(event.target.files ?? [])); event.target.value = ""; }} />
        <input ref={cameraPicker} hidden type="file" accept="image/*" capture="environment"
          onChange={event => { addFiles(Array.from(event.target.files ?? [])); event.target.value = ""; }} />
        {!reply && <button type="submit" disabled={pending}>{pending ? "Preparing draft…" : "Send to agent"}</button>}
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
      <form onSubmit={addDetails}>
        <button type="submit" disabled={pending || (!followUp.trim() && files.length === 0)}>{pending ? "Updating draft…" : "Add details to this report"}</button>
      </form>
    </section>}
  </section>;
}
