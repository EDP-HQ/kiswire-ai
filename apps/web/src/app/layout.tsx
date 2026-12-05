import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import Link from 'next/link';
import { readStationPort } from './station/port';
import { brand, copy } from './language';
import { getLanguage } from './get-language';
import { LanguageSelect } from './LanguageSelect';
import { getHubIdentity } from './hub-session';
import { signOut } from './hub-actions';
import './globals.css';

export function generateMetadata(): Metadata {
  return { title: brand, description: copy[getLanguage()].description };
}

export default function Layout({ children }: { children: ReactNode }) {
  const localKiosk = readStationPort(process.env.PAPA_STATION_PORT);
  const language = getLanguage();
  const text = copy[language];
  const signedIn = !localKiosk && getHubIdentity();
  return <html lang={language}><body>
    <header className="bar"><div className="shell bar-content">
      <Link className="brand" href="/">{brand}</Link>
      <nav aria-label={text.navigation}>
        {localKiosk && <a href="http://localhost:4000/">{text.hubLogin}</a>}
        {signedIn && <form action={signOut}><button type="submit" className="sign-out">{text.hubSignOut}</button></form>}
        <LanguageSelect language={language} />
      </nav>
    </div></header>
    <main className="shell">{children}</main>
  </body></html>;
}
