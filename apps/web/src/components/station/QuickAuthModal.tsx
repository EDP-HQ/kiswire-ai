'use client';

import React, { useCallback, useState, useEffect, useRef } from 'react';

export type StationIdentity = { workerId: string; name: string; role: 'OPERATOR' | 'SUPERVISOR' };

interface AuthModalProps {
  stationPort: number;
  isOpen: boolean;
  purpose?: 'LOGIN' | 'SUPERVISOR_OVERRIDE';
  onSuccess: (userData: StationIdentity) => void;
  onCancel?: () => void;
}

export function QuickAuthModal({
  stationPort,
  isOpen,
  purpose = 'LOGIN',
  onSuccess,
  onCancel,
}: AuthModalProps) {
  const [pin, setPin] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string>('');
  const pending = useRef<AbortController | null>(null);
  const rfidBuffer = useRef<string>('');
  const lastKeyTime = useRef<number>(Date.now());

  const authenticate = useCallback(async (payload: { rfidCardId?: string; pin?: string }) => {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setErrorMsg('');
    try {
      const res = await fetch('/api/v1/auth/station-access', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stesenPort: stationPort, purpose, ...payload }),
        signal: controller.signal,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Pengesahan gagal.');
      setPin('');
      onSuccess(data);
    } catch (error) {
      if (controller.signal.aborted) return;
      setErrorMsg(error instanceof Error ? error.message : 'Pengesahan gagal.');
      setPin('');
    } finally { pending.current = null; }
  }, [onSuccess, purpose, stationPort]);

  useEffect(() => () => pending.current?.abort(), []);

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const now = Date.now();
      if (now - lastKeyTime.current > 60) rfidBuffer.current = '';
      lastKeyTime.current = now;

      if (e.key === 'Enter') {
        if (rfidBuffer.current.length >= 4) {
          void authenticate({ rfidCardId: rfidBuffer.current });
          rfidBuffer.current = '';
        }
      } else if (e.key.length === 1) {
        rfidBuffer.current += e.key;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [authenticate, isOpen]);

  const handleKeyPress = (num: string) => {
    if (!pending.current && pin.length < 4) {
      const newPin = pin + num;
      setPin(newPin);
      if (newPin.length === 4) void authenticate({ pin: newPin });
    }
  };

  if (!isOpen) return null;

  return (
    <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.85)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem', zIndex: 50 }}>
      <div style={{ backgroundColor: '#18181b', border: '2px solid #3f3f46', borderRadius: '1.5rem', padding: '1.5rem', width: '100%', maxWidth: '24rem', textAlign: 'center', color: '#fff' }}>
        <div style={{ fontSize: '0.8rem', backgroundColor: '#27272a', padding: '0.3rem 0.8rem', borderRadius: '9999px', display: 'inline-block', marginBottom: '1rem' }}>
          PORT {stationPort} • {purpose === 'SUPERVISOR_OVERRIDE' ? 'PENGESAHAN PENYELIA' : 'LOG MASUK OPERATOR'}
        </div>
        <h2 style={{ fontSize: '1.25rem', fontWeight: 'bold' }}>Tekap Kad RFID atau Masukkan PIN</h2>
        <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'center', margin: '1rem 0' }}>
          {[0, 1, 2, 3].map((idx) => (
            <div key={idx} style={{ width: '1.2rem', height: '1.2rem', borderRadius: '50%', border: '2px solid #52525b', backgroundColor: pin.length > idx ? '#10b981' : '#27272a' }} />
          ))}
        </div>
        {errorMsg && <div style={{ color: '#f43f5e', fontSize: '0.8rem', marginBottom: '0.5rem' }}>⚠️ {errorMsg}</div>}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.5rem', margin: '1rem 0' }}>
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
            <button key={digit} onClick={() => handleKeyPress(digit)} style={{ height: '4rem', fontSize: '1.5rem', fontWeight: 'bold', backgroundColor: '#27272a', color: '#fff', border: '1px solid #3f3f46', borderRadius: '0.75rem', cursor: 'pointer' }}>{digit}</button>
          ))}
          <button onClick={() => setPin('')} style={{ height: '4rem', fontSize: '0.85rem', fontWeight: 'bold', backgroundColor: '#451a1a', color: '#fda4af', border: '1px solid #9f1239', borderRadius: '0.75rem', cursor: 'pointer' }}>PADAM</button>
          <button onClick={() => handleKeyPress('0')} style={{ height: '4rem', fontSize: '1.5rem', fontWeight: 'bold', backgroundColor: '#27272a', color: '#fff', border: '1px solid #3f3f46', borderRadius: '0.75rem', cursor: 'pointer' }}>0</button>
          {onCancel && <button onClick={onCancel} style={{ height: '4rem', fontSize: '0.85rem', fontWeight: 'bold', backgroundColor: '#27272a', color: '#a1a1aa', border: '1px solid #3f3f46', borderRadius: '0.75rem', cursor: 'pointer' }}>BATAL</button>}
        </div>
        <div style={{ fontSize: '0.75rem', color: '#71717a' }}>💡 Pembaca RFID USB sedia di latar belakang</div>
      </div>
    </div>
  );
}
