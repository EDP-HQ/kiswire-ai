import Link from 'next/link';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { ApiStatus } from './ApiStatus';
import { readStationPort } from './station/port';
import { copy } from './language';
import { getLanguage } from './get-language';

export default function ManagerPortal() {
  const stationPort = readStationPort(process.env.PAPA_STATION_PORT) ?? readStationPort(headers().get('x-station-port'));
  if (stationPort) redirect(`/station?port=${stationPort}`);
  const language = getLanguage();
  const text = copy[language];

  return <>
    <h1>{text.portal}</h1>
    <p className="intro">{text.intro}</p>
    <div className="grid">
      <section className="card"><h2>{text.gateway}</h2><ApiStatus language={language} /></section>
      <section className="card"><h2>{text.workstation}</h2>
        <form action="/station" className="station-form">
          <label>{text.stationPort}<input name="port" type="number" min="4001" max="4099" defaultValue="4001" required /></label>
          <button type="submit">{text.openKiosk}</button>
        </form>
      </section>
      <section className="card"><h2>{text.kioskAccess}</h2><p>{text.loginNotice}</p>
        <Link href="/station">{text.defaultStation}</Link>
      </section>
    </div>
  </>;
}
