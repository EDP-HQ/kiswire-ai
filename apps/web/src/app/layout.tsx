import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import Link from 'next/link';
import { readStationPort } from './station/port';
import { brand, copy } from './language';
import { getLanguage } from './get-language';
import { LanguageSelect } from './LanguageSelect';
import './globals.css';

export function generateMetadata(): Metadata {
  return { title: brand, description: copy[getLanguage()].description };
}

export default function Layout({ children }: { children: ReactNode }) {
  const localKiosk = readStationPort(process.env.PAPA_STATION_PORT);
  const language = getLanguage();
  const text = copy[language];
  return <html lang={language}><body>
    <header className="bar"><div className="shell bar-content">
      <Link className="brand" href="/">{brand}</Link>
      <nav aria-label={text.navigation}>
        {localKiosk ? <a href="http://localhost:4000/">{text.portal}</a> : <Link href="/">{text.portal}</Link>}
        <Link href="/station">{text.kiosk}</Link>
        <LanguageSelect language={language} />
      </nav>
    </div></header>
    <main className="shell">{children}</main>
  </body></html>;
}
