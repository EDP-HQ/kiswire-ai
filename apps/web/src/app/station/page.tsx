import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { Station } from './Station';
import { readStationPort } from './port';
import { getLanguage } from '../get-language';
import { getHubAccess } from '../hub-session';

export default async function StationPage({ searchParams }: { searchParams: { port?: string | string[] } }) {
  const requestedPort = typeof searchParams.port === 'string' ? searchParams.port : undefined;
  const localKiosk = readStationPort(process.env.PAPA_STATION_PORT);
  if (!localKiosk && !(await getHubAccess())?.kiosk) redirect('/');
  const port = localKiosk ??
    readStationPort(headers().get('x-station-port')) ?? readStationPort(requestedPort) ?? 4001;
  return <Station key={port} port={port} language={getLanguage()} />;
}
