'use client';

import { useEffect, useState } from 'react';

export function ApiStatus() {
  const [status, setStatus] = useState('Menyemak…');
  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/health', { cache: 'no-store', signal: controller.signal })
      .then(async response => {
        const health = response.ok ? await response.json() : null;
        if (!controller.signal.aborted) setStatus(health?.status === 'OK' ? `Dalam talian · Port ${health.port}` : 'Tidak tersedia');
      })
      .catch(() => { if (!controller.signal.aborted) setStatus('Tidak tersedia'); });
    return () => controller.abort();
  }, []);
  return <p role="status" className="status">{status}</p>;
}
