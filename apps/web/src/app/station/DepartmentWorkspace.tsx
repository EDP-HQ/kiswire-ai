'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { Language } from '../language';
import { workplaceCopy } from './workplace-copy';

type Workflow = { code: string; name: string; description: string | null; version: number };
type Turn = { role: 'user' | 'assistant'; content: string; files?: string[] };
const fileLimit = 4 * 1024 * 1024;

function encodeFile(file: File): Promise<{ name: string; data: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    reader.onload = () => resolve({ name: file.name, data: String(reader.result).split(',')[1] });
    reader.readAsDataURL(file);
  });
}

export function DepartmentWorkspace({ department, language, token }: {
  department: string; language: Language; token: string;
}) {
  const text = workplaceCopy[language];
  const [workflows, setWorkflows] = useState<Workflow[] | 'unavailable'>();
  const [message, setMessage] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [camera, setCamera] = useState<MediaStream>();
  const [cameraReady, setCameraReady] = useState(false);
  const stream = useRef<MediaStream>();
  const openingCamera = useRef(false);
  const video = useRef<HTMLVideoElement>(null);
  const request = useRef<AbortController>();
  const log = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    void fetch('/api/v1/workplace/workflows', {
      headers: { Authorization: `Bearer ${token}` }, signal: controller.signal, cache: 'no-store',
    }).then(async (response) => {
      if (!response.ok) throw new Error();
      setWorkflows(await response.json());
    }).catch(() => {
      if (!controller.signal.aborted) setWorkflows('unavailable');
    });
    return () => {
      controller.abort();
      request.current?.abort();
      stream.current?.getTracks().forEach((track) => track.stop());
    };
  }, [token]);

  useEffect(() => {
    if (video.current && camera) video.current.srcObject = camera;
  }, [camera]);

  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [turns, sending]);

  function addFiles(added: File[]) {
    if (files.length + added.length > 3 || added.some((file) =>
      !file.size || file.size > fileLimit || !/\.(pdf|xls|xlsx|jpe?g|png|webp)$/i.test(file.name))) {
      setError(text.fileError);
      return;
    }
    setFiles([...files, ...added]);
    setError('');
  }

  function closeCamera() {
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = undefined;
    setCamera(undefined);
    setCameraReady(false);
  }

  async function openCamera() {
    if (openingCamera.current || stream.current) return;
    openingCamera.current = true;
    setError('');
    try {
      const active = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
      if (!log.current) {
        active.getTracks().forEach((track) => track.stop());
        return;
      }
      stream.current = active;
      setCamera(active);
    } catch {
      setError(text.cameraError);
    } finally {
      openingCamera.current = false;
    }
  }

  function capturePhoto() {
    const source = video.current;
    if (!source?.videoWidth) return;
    const scale = Math.min(1, 1280 / Math.max(source.videoWidth, source.videoHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(source.videoWidth * scale);
    canvas.height = Math.round(source.videoHeight * scale);
    const context = canvas.getContext('2d');
    if (!context) {
      setError(text.cameraError);
      return;
    }
    context.drawImage(source, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((photo) => {
      if (!photo) {
        setError(text.cameraError);
        return;
      }
      addFiles([new File([photo], `camera-${Date.now()}.jpg`, { type: 'image/jpeg' })]);
      closeCamera();
    }, 'image/jpeg', 0.83);
  }

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (request.current || camera || (!message.trim() && !files.length)) return;
    const controller = new AbortController();
    request.current = controller;
    setError('');
    setSending(true);
    const question = message.trim();
    try {
      const response = await fetch('/api/v1/workplace/chat', {
        method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: question, language, attachments: await Promise.all(files.map(encodeFile)),
          history: turns.slice(-10).map((turn) => ({
            role: turn.role, content: (turn.content || turn.files?.join(', ') || '').slice(0, 3000),
          })),
        }),
        signal: controller.signal,
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (response.status === 401) setError(text.expired);
        else if (response.status === 429) setError(text.busy);
        else if (result.code === 'ATTACHMENT_UNREADABLE') setError(`${text.unreadable} · ${result.filename}`);
        else if (result.code === 'VISION_UNAVAILABLE') setError(text.visionError);
        else setError(text.chatError);
        return;
      }
      setTurns([...turns, { role: 'user', content: question, files: files.map((file) => file.name) },
        { role: 'assistant', content: result.answer }]);
      setFiles([]);
      setMessage('');
    } catch {
      if (!controller.signal.aborted) setError(text.chatError);
    } finally {
      request.current = undefined;
      if (!controller.signal.aborted) setSending(false);
    }
  }

  const upload = (label: string, accept: string) => (
    <label className="workplace-upload">
      <input className="sr-only" type="file" accept={accept} multiple disabled={sending || !!camera}
        onChange={(event) => {
          addFiles(Array.from(event.currentTarget.files ?? []));
          event.currentTarget.value = '';
        }} />
      <span>{label}</span>
    </label>
  );

  return <div className="department-workspace">
    <aside className="card workplace-workflows" aria-labelledby="workplace-workflows">
      <h2 id="workplace-workflows">{text.workflows}</h2>
      {workflows === undefined || workflows === 'unavailable' || !workflows.length
        ? <p className="workplace-muted" role="status">
          {workflows === undefined ? text.loading : workflows === 'unavailable' ? text.workflowError : text.noWorkflows}
        </p>
        : <ul>{workflows.map((workflow) => <li key={workflow.code}>
          <strong>{workflow.name}</strong>
          <small>{workflow.code} · v{workflow.version}</small>
          {workflow.description && <p>{workflow.description}</p>}
        </li>)}</ul>}
    </aside>
    <section className="card workplace-chat" aria-labelledby="workplace-assistant">
      <h2 id="workplace-assistant">{text.assistant(department)}</h2>
      <div className="workplace-log" ref={log} role="log" aria-label={text.assistant(department)}>
        {turns.map((turn, index) => <article className={`workplace-turn workplace-${turn.role}`} key={index}>
          <strong>{turn.role === 'user' ? text.you : text.assistant(department)}</strong>
          {turn.content && <p>{turn.content}</p>}
          {!!turn.files?.length && <small>{turn.files.join(' · ')}</small>}
        </article>)}
        {sending && <article className="workplace-turn workplace-user">
          <strong>{text.you}</strong>
          {message.trim() && <p>{message.trim()}</p>}
          {!!files.length && <small>{files.map((file) => file.name).join(' · ')}</small>}
        </article>}
        {sending && <p role="status" className="workplace-muted">{text.thinking}</p>}
      </div>
      <form className="workplace-composer" onSubmit={send}>
        {camera && <div className="workplace-camera">
          <video ref={video} autoPlay playsInline muted onLoadedData={() => setCameraReady(true)} />
          <div className="actions">
            <button type="button" onClick={capturePhoto} disabled={!cameraReady}>{text.capture}</button>
            <button className="sign-out" type="button" onClick={closeCamera}>{text.close}</button>
          </div>
        </div>}
        <ul className="workplace-files">{files.map((file, index) => <li key={index}>
          <span>{file.name}</span>
          <button type="button" disabled={sending || !!camera} aria-label={`${text.remove} · ${file.name}`}
            onClick={() => { setFiles(files.filter((_, position) => position !== index)); setError(''); }}>×</button>
        </li>)}</ul>
        {error && <p role="alert" className="form-error">{error}</p>}
        <label>
          <span className="sr-only">{text.question}</span>
          <textarea rows={3} maxLength={3000} value={message} placeholder={text.question}
            disabled={sending} onChange={(event) => setMessage(event.target.value)} />
        </label>
        <div className="workplace-controls">
          <button className="sign-out" type="button" onClick={openCamera} disabled={sending || !!camera}>{text.camera}</button>
          {upload(text.photo, '.jpg,.jpeg,.png,.webp')}
          {upload('PDF', '.pdf')}
          {upload('Excel (.xls, .xlsx)', '.xls,.xlsx')}
          <button className="workplace-send" type="submit" disabled={sending || !!camera || (!message.trim() && !files.length)}>{text.send}</button>
        </div>
      </form>
    </section>
  </div>;
}
