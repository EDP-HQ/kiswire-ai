import { NextResponse } from 'next/server';
import { readStationPort } from '../../../station/port';

export const dynamic = 'force-dynamic';

export function GET() {
  return NextResponse.json({ port: readStationPort(process.env.PAPA_STATION_PORT) ?? 4000 });
}
