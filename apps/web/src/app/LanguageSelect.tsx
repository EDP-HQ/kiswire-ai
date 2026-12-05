'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState, useTransition } from 'react';
import { copy, isLanguage, languageCookie, languages, type Language } from './language';

export function LanguageSelect({ language }: { language: Language }) {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [pending, startTransition] = useTransition();
  useEffect(() => { setReady(true); }, []);

  return <label className="language-select">
    {copy[language].language}
    <select value={language} disabled={!ready || pending} onChange={(event) => {
      const value = event.target.value;
      if (!isLanguage(value)) return;
      document.cookie = `${languageCookie}=${value}; Path=/; Max-Age=31536000; SameSite=Lax`;
      startTransition(() => router.refresh());
    }}>
      {Object.entries(languages).map(([code, label]) => <option key={code} value={code} lang={code}>{label}</option>)}
    </select>
  </label>;
}
