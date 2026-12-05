'use client';

import { useEffect, useState } from 'react';
import { copy, type Language } from './language';

export function ApiStatus({ language }: { language: Language }) {
  const [status, setStatus] = useState<number | 'checking' | 'unavailable'>('checking');
  const text = copy[language];
  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/health', { cache: 'no-store', signal: controller.signal })
      .then(async response => {
        const health = response.ok ? await response.json() : null;
        if (!controller.signal.aborted) {
          setStatus(health?.status === 'OK' && typeof health.port === 'number' ? health.port : 'unavailable');
        }
      })
      .catch(() => { if (!controller.signal.aborted) setStatus('unavailable'); });
    return () => controller.abort();
  }, []);
  return <p role="status" className="status">{typeof status === 'number' ? `${text.online} · Port ${status}` : text[status]}</p>;
}
