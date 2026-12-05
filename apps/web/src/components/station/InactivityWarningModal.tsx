'use client';

import { copy, type Language } from '../../app/language';

interface WarningProps {
  isOpen: boolean;
  secondsRemaining: number;
  onStayLoggedIn: () => void;
  language: Language;
}

export function InactivityWarningModal({ isOpen, secondsRemaining, onStayLoggedIn, language }: WarningProps) {
  if (!isOpen) return null;
  const text = copy[language];

  return (
    <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.85)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem', zIndex: 45 }}>
      <div style={{ backgroundColor: '#18181b', border: '2px solid #f59e0b', borderRadius: '1.5rem', padding: '2rem', width: '100%', maxWidth: '20rem', textAlign: 'center', color: '#fff' }}>
        <div style={{ width: '4rem', height: '4rem', borderRadius: '50%', border: '2px solid #f59e0b', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto', fontSize: '1.5rem', fontWeight: 'bold', color: '#f59e0b' }}>
          {secondsRemaining}s
        </div>
        <h3 style={{ fontSize: '1.1rem', fontWeight: 'bold', marginTop: '1rem' }}>{text.inactivity}</h3>
        <p style={{ fontSize: '0.8rem', color: '#a1a1aa', margin: '0.5rem 0 1.5rem 0' }}>{text.inactivityDetail}</p>
        <button onClick={onStayLoggedIn} style={{ width: '100%', height: '3.5rem', backgroundColor: '#f59e0b', color: '#000', fontWeight: 'bold', fontSize: '1rem', borderRadius: '1rem', border: 'none', cursor: 'pointer' }}>
          {text.stay}
        </button>
      </div>
    </div>
  );
}
