import Link from 'next/link';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { ApiStatus } from './ApiStatus';
import { readStationPort } from './station/port';

export default function ManagerPortal() {
  const stationPort = readStationPort(process.env.PAPA_STATION_PORT) ?? readStationPort(headers().get('x-station-port'));
  if (stationPort) redirect(`/station?port=${stationPort}`);

  return <>
    <h1>Portal Pengurus</h1>
    <p className="intro">Semak status API dan buka stesen operasi kilang.</p>
    <div className="grid">
      <section className="card"><h2>Gerbang API</h2><ApiStatus /></section>
      <section className="card"><h2>Stesen kerja</h2>
        <form action="/station" className="station-form">
          <label>Port stesen<input name="port" type="number" min="4001" max="4099" defaultValue="4001" required /></label>
          <button type="submit">Buka kiosk</button>
        </form>
      </section>
      <section className="card"><h2>Akses kiosk</h2><p>Log masuk demo direkodkan dalam pangkalan data.</p>
        <Link href="/station">Buka stesen lalai</Link>
      </section>
    </div>
  </>;
}
