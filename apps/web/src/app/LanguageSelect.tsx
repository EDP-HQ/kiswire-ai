'use client';

import { useRouter } from 'next/navigation';
import { copy, languageCookie, type Language } from './language';

export function LanguageSelect({ language }: { language: Language }) {
  const router = useRouter();
  return <label className="language-select">
    {copy[language].language}
    <select value={language} onChange={(event) => {
      document.cookie = `${languageCookie}=${event.target.value}; Path=/; Max-Age=31536000; SameSite=Lax`;
      router.refresh();
    }}>
      <option value="en" lang="en">English</option>
      <option value="ms" lang="ms">Bahasa Melayu</option>
    </select>
  </label>;
}
