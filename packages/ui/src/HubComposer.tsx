"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Markdown from "react-markdown";
import { Button } from "./Button";
import styles from "./composer.module.css";

const fileTypes = ".pdf,.doc,.docx,.xls,.xlsx,.txt,.csv,.tsv,.md,.json,.log,.png,.jpg,.jpeg,.webp";
const maximumSize = 4 * 1024 * 1024;
const reportSummaryPrompt = "Summarize the attached operations report into findings and next steps.";
const starterPrompts = [
  ["Draft a shift handover", "Give me a concise shift handover template for a production line."],
  ["Summarize a report", reportSummaryPrompt],
  ["Plan a maintenance check", "Outline a preventive maintenance checklist for a packaging line."],
];

type ChatInput = {
  message: string;
  reference: string;
  files: string[];
};

type ChatTurn = ChatInput & {
  agent: string;
  reply: string;
};

function UserMessage({ message, reference, files }: ChatInput) {
  return (
    <article className={styles.userMessage} aria-label="Your message">
      {message && <p>{message}</p>}
      {files.length > 0 && <p>{files.join(", ")}</p>}
      {reference && <p>{reference}</p>}
    </article>
  );
}

export function HubComposer() {
  const [message, setMessage] = useState("");
  const [reference, setReference] = useState("");
  const [showReference, setShowReference] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [division, setDivision] = useState("GENERAL");
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [error, setError] = useState("");
  const [pendingInput, setPendingInput] = useState<ChatInput | null>(null);
  const pending = pendingInput !== null;
  const summarizingReport = message.trim() === reportSummaryPrompt;
  const missingReport = summarizingReport && files.length === 0;
  const [camera, setCamera] = useState<MediaStream | null>(null);
  const [openingCamera, setOpeningCamera] = useState(false);
  const filePicker = useRef<HTMLInputElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const cameraStream = useRef<MediaStream | null>(null);
  const cameraRequest = useRef(0);
  const chatRequest = useRef<AbortController | null>(null);
  const addMenu = useRef<HTMLDetailsElement>(null);
  const question = useRef<HTMLTextAreaElement>(null);
  const timeline = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (video.current) video.current.srcObject = camera;
  }, [camera]);

  useEffect(() => () => {
    cameraRequest.current++;
    cameraStream.current?.getTracks().forEach(track => track.stop());
    chatRequest.current?.abort();
  }, []);

  useEffect(() => {
    if (timeline.current) timeline.current.scrollTop = timeline.current.scrollHeight;
  }, [pending, turns]);

  function addFiles(incoming: File[]) {
    if (files.length + incoming.length > 4 || incoming.some(file => file.size > maximumSize)) {
      setError("Attach up to four files, with a maximum of 4 MB each.");
      return;
    }
    const allowed = fileTypes.split(",");
    if (incoming.some(file => !allowed.some(extension => file.name.toLowerCase().endsWith(extension)))) {
      setError("Choose a supported PDF, Word, Excel, text or image file.");
      return;
    }
    setError("");
    setFiles(current => [...current, ...incoming]);
  }

  function closeAddMenu() {
    if (addMenu.current) addMenu.current.open = false;
  }

  function stopCamera() {
    cameraRequest.current++;
    cameraStream.current?.getTracks().forEach(track => track.stop());
    cameraStream.current = null;
    setCamera(null);
    setOpeningCamera(false);
  }

  async function openCamera() {
    closeAddMenu();
    setError("");
    setOpeningCamera(true);
    const request = ++cameraRequest.current;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
      if (request !== cameraRequest.current) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      cameraStream.current = stream;
      setCamera(stream);
    } catch {
      if (request === cameraRequest.current) setError("Camera unavailable. Allow browser camera access or attach a photo.");
    } finally {
      if (request === cameraRequest.current) setOpeningCamera(false);
    }
  }

  function capture() {
    const source = video.current;
    if (!source?.videoWidth) {
      setError("Wait for the camera preview before taking a photo.");
      return;
    }
    const canvas = document.createElement("canvas");
    const ratio = Math.min(1, 1600 / Math.max(source.videoWidth, source.videoHeight));
    canvas.width = Math.round(source.videoWidth * ratio);
    canvas.height = Math.round(source.videoHeight * ratio);
    const context = canvas.getContext("2d");
    if (!context) return;
    context.drawImage(source, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(blob => {
      if (!blob) return;
      addFiles([new File([blob], "Camera photo.jpg", { type: "image/jpeg" })]);
      stopCamera();
    }, "image/jpeg", 0.86);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (chatRequest.current || missingReport || (!message.trim() && !reference.trim() && files.length === 0)) return;
    if (reference.trim() && !/^https?:\/\//i.test(reference.trim())) {
      setError("Use an HTTP or HTTPS web address.");
      return;
    }
    const body = new FormData();
    body.set("division", division);
    body.set("message", summarizingReport
      ? `${reportSummaryPrompt} If the attachment is a blank form, template, or guide, use Markdown headings for Purpose, Key sections, and Next steps. List only sections and fields shown in the document. Use the document for facts and recorded actions. Label any inferred next steps as suggestions. Do not invent findings or speculate about causes.`
      : message.trim());
    if (reference.trim()) body.set("reference", reference.trim());
    files.forEach(file => body.append("files", file));

    const controller = new AbortController();
    const input = { message: message.trim(), reference: reference.trim(), files: files.map(file => file.name) };
    chatRequest.current = controller;
    setPendingInput(input);
    setError("");
    try {
      const response = await fetch("/api/hub-chat", {
        method: "POST",
        headers: { "X-JARVIS-Composer": "1" },
        body,
        signal: controller.signal,
      });
      if (response.redirected || response.status === 401) throw new Error("Sign in again before sending your request.");
      const result = await response.json().catch(() => null);
      if (!response.ok || typeof result?.reply !== "string" || typeof result.agent !== "string") {
        throw new Error(result?.detail ?? result?.message ?? "OpenJarvis could not complete the request.");
      }
      setTurns(current => [...current, {
        ...input, agent: result.agent, reply: result.reply,
      }]);
      setMessage("");
      setReference("");
      setShowReference(false);
      setFiles([]);
    } catch (failure) {
      if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : "Unable to send your request.");
    } finally {
      if (!controller.signal.aborted) setPendingInput(null);
      chatRequest.current = null;
    }
  }

  return (
    <section className={styles.composer} aria-label="JARVIS conversation">
      <div className={styles.timeline} ref={timeline}>
        {turns.length === 0 && !pending && (
          <div className={styles.welcome}>
            <span className={styles.signature} aria-hidden="true"><i /><i /><i /></span>
            <h1>What are we working on?</h1>
            <p>Ask JARVIS about workflows, documents, or your next shift.</p>
            <div className={styles.starters}>
              {starterPrompts.map(([label, prompt]) => (
                <button type="button" key={label} onClick={() => {
                  setMessage(prompt);
                  question.current?.focus();
                }}>{label}<span aria-hidden="true">↗</span></button>
              ))}
            </div>
          </div>
        )}
        <div className={styles.transcript} role="log" aria-label="Messages">
          {turns.map((turn, index) => (
            <div className={styles.turn} key={index}>
              <UserMessage {...turn} />
              <article className={styles.reply} aria-label={`JARVIS ${turn.agent} reply`}>
                <strong>JARVIS <span>{turn.agent}</span></strong>
                <div className={styles.replyContent}>
                  <Markdown skipHtml disallowedElements={["img"]}>{turn.reply}</Markdown>
                </div>
              </article>
            </div>
          ))}
          {pendingInput && (
            <div className={styles.turn}>
              <UserMessage {...pendingInput} />
              <p className={styles.waiting} role="status">Waiting for OpenJarvis…</p>
            </div>
          )}
        </div>
      </div>
      <form onSubmit={submit} aria-busy={pending} className={styles.composerForm}>
        <label className={styles.question}>
          <textarea aria-label="Ask JARVIS" ref={question} value={message}
            onChange={event => setMessage(event.target.value)} rows={2}
            placeholder="Message JARVIS…" maxLength={8000} disabled={pending}
            onKeyDown={event => {
              if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
              event.preventDefault();
              event.currentTarget.form?.requestSubmit();
            }} />
        </label>
        {showReference && (
          <label className={styles.question}>
            <span>Web reference</span>
            <input type="url" value={reference} onChange={event => setReference(event.target.value)}
              placeholder="https://" maxLength={2048} disabled={pending} />
          </label>
        )}
        {missingReport && (
          <div className={styles.reportNotice}>
            <Button type="button" variant="secondary" onClick={() => filePicker.current?.click()}>Attach report</Button>
            <span>Attach an operations report to enable Send.</span>
          </div>
        )}
        {files.length > 0 && (
          <ul className={styles.attachments} aria-label="Attached files">
            {files.map((file, index) => (
              <li key={`${file.name}-${index}`}>
                <span>{file.name}</span>
                <button type="button" aria-label={`Remove ${file.name}`} disabled={pending}
                  onClick={() => setFiles(current => current.filter((_, item) => item !== index))}>×</button>
              </li>
            ))}
          </ul>
        )}
        {openingCamera && <p role="status">Opening camera…</p>}
        {camera && <div className={styles.camera}>
          <video ref={video} autoPlay playsInline muted aria-label="Camera preview" />
          <div className={styles.tools}>
            <Button type="button" onClick={capture}>Take photo</Button>
            <Button type="button" variant="secondary" onClick={stopCamera}>Close camera</Button>
          </div>
        </div>}
        <div className={styles.tools}>
          <details ref={addMenu} className={styles.addMenu}>
            <summary><span aria-hidden="true">+</span> Add input</summary>
            <div>
              <button type="button" onClick={() => { closeAddMenu(); setShowReference(true); }} disabled={pending}>Web link</button>
              <button type="button" onClick={() => { closeAddMenu(); filePicker.current?.click(); }} disabled={pending}>Browse files</button>
              <button type="button" onClick={openCamera} disabled={pending || openingCamera || Boolean(camera)}>Camera</button>
            </div>
          </details>
          <input type="file" hidden multiple ref={filePicker} accept={fileTypes}
            onChange={event => { addFiles(Array.from(event.target.files ?? [])); event.target.value = ""; }} />
          <label className={styles.agent}>
            <span>Agent</span>
            <select value={division} onChange={event => setDivision(event.target.value)} disabled={pending}>
              {["GENERAL", "KNOWLEDGE", "MAINTENANCE", "IT", "FINANCE", "CODE", "OPS", "SYSTEM"].map(id => <option key={id}>{id}</option>)}
            </select>
          </label>
          <Button type="submit" disabled={pending || missingReport || (!message.trim() && !reference.trim() && files.length === 0)}>
            {pending ? "Sending…" : "Send"}
          </Button>
        </div>
        {error && <p role="alert" className={styles.error}>{error}</p>}
      </form>
    </section>
  );
}
