import { headers } from 'next/headers';
import { Station } from './Station';
import { readStationPort } from './port';
import { getLanguage } from '../get-language';

export default function StationPage({ searchParams }: { searchParams: { port?: string | string[] } }) {
  const requestedPort = typeof searchParams.port === 'string' ? searchParams.port : undefined;
  const port = readStationPort(process.env.PAPA_STATION_PORT) ??
    readStationPort(headers().get('x-station-port')) ?? readStationPort(requestedPort) ?? 4001;
  return <Station key={port} port={port} language={getLanguage()} />;
}
