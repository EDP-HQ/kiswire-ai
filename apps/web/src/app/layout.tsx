import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import Link from 'next/link';
import { readStationPort } from './station/port';
import './globals.css';

export const metadata: Metadata = { title: 'Papa Builder Core', description: 'Portal operasi dan kiosk kilang.' };

export default function Layout({ children }: { children: ReactNode }) {
  const localKiosk = readStationPort(process.env.PAPA_STATION_PORT);
  return <html lang="ms"><body>
    <header className="bar"><div className="shell bar-content">
      <Link className="brand" href="/">Papa Builder Core</Link>
      <nav aria-label="Navigasi utama">
        {localKiosk ? <a href="http://localhost:4000/">Portal Pengurus</a> : <Link href="/">Portal Pengurus</Link>}
        <Link href="/station">Kiosk Operator</Link>
      </nav>
    </div></header>
    <main className="shell">{children}</main>
  </body></html>;
}
