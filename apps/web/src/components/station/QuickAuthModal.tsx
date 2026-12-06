'use client';

import { useCallback, useState, useEffect, useRef } from 'react';
import { copy, type Language } from '../../app/language';

export type StationIdentity = { workerId: string; name: string; role: 'OPERATOR' | 'SUPERVISOR'; sessionToken: string };

interface AuthModalProps {
  stationPort: number;
  isOpen: boolean;
  purpose?: 'LOGIN' | 'SUPERVISOR_OVERRIDE';
  currentSessionToken?: string;
  onSuccess: (userData: StationIdentity) => void;
  onCancel?: () => void;
  language: Language;
}

type SignInError = 'rejectedCredentials' | 'denied' | 'loginUnavailable' | 'loginFailed';
const signInErrors: Partial<Record<number, SignInError>> = { 400: 'rejectedCredentials', 403: 'denied', 503: 'loginUnavailable' };

export function QuickAuthModal({
  stationPort,
  isOpen,
  purpose = 'LOGIN',
  currentSessionToken,
  onSuccess,
  onCancel,
  language,
}: AuthModalProps) {
  const text = copy[language];
  const [pin, setPin] = useState<string>('');
  const [error, setError] = useState<SignInError>();
  const pending = useRef<AbortController | null>(null);
  const rfidBuffer = useRef<string>('');
  const lastKeyTime = useRef<number>(Date.now());

  const authenticate = useCallback(async (payload: { rfidCardId?: string; pin?: string }) => {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setError(undefined);
    try {
      const res = await fetch('/api/v1/auth/station-access', {
        method: 'POST', headers: {
          'Content-Type': 'application/json',
          ...(currentSessionToken ? { Authorization: `Bearer ${currentSessionToken}` } : {}),
        },
        body: JSON.stringify({ stesenPort: stationPort, purpose, ...payload }),
        signal: controller.signal,
      });
      setPin('');
      if (!res.ok) {
        setError(signInErrors[res.status] ?? 'loginFailed');
        return;
      }
      onSuccess(await res.json());
    } catch {
      if (controller.signal.aborted) return;
      setError('loginFailed');
      setPin('');
    } finally { pending.current = null; }
  }, [currentSessionToken, onSuccess, purpose, stationPort]);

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
          {text.station} {stationPort} · {purpose === 'SUPERVISOR_OVERRIDE' ? text.override : text.signIn}
        </div>
        <h2 style={{ fontSize: '1.25rem', fontWeight: 'bold' }}>{text.credentials}</h2>
        <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'center', margin: '1rem 0' }}>
          {[0, 1, 2, 3].map((idx) => (
            <div key={idx} style={{ width: '1.2rem', height: '1.2rem', borderRadius: '50%', border: '2px solid #52525b', backgroundColor: pin.length > idx ? '#10b981' : '#27272a' }} />
          ))}
        </div>
        {error && <div role="alert" style={{ color: '#f43f5e', fontSize: '0.8rem', marginBottom: '0.5rem' }}>{text[error]}</div>}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.5rem', margin: '1rem 0' }}>
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
            <button key={digit} onClick={() => handleKeyPress(digit)} style={{ height: '4rem', fontSize: '1.5rem', fontWeight: 'bold', backgroundColor: '#27272a', color: '#fff', border: '1px solid #3f3f46', borderRadius: '0.75rem', cursor: 'pointer' }}>{digit}</button>
          ))}
          <button onClick={() => setPin('')} style={{ height: '4rem', fontSize: '0.85rem', fontWeight: 'bold', backgroundColor: '#451a1a', color: '#fda4af', border: '1px solid #9f1239', borderRadius: '0.75rem', cursor: 'pointer' }}>{text.clear}</button>
          <button onClick={() => handleKeyPress('0')} style={{ height: '4rem', fontSize: '1.5rem', fontWeight: 'bold', backgroundColor: '#27272a', color: '#fff', border: '1px solid #3f3f46', borderRadius: '0.75rem', cursor: 'pointer' }}>0</button>
          {onCancel && <button onClick={onCancel} style={{ height: '4rem', fontSize: '0.85rem', fontWeight: 'bold', backgroundColor: '#27272a', color: '#a1a1aa', border: '1px solid #3f3f46', borderRadius: '0.75rem', cursor: 'pointer' }}>{text.cancel}</button>}
        </div>
        <div style={{ fontSize: '0.75rem', color: '#a1a1aa' }}>{text.rfid}</div>
      </div>
    </div>
  );
}
