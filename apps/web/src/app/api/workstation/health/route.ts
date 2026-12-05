import { NextResponse } from 'next/server';
import { readStationPort } from '../../../station/port';

export const dynamic = 'force-dynamic';

export function GET() {
  const port = readStationPort(process.env.PAPA_STATION_PORT);
  return port ? NextResponse.json({ port }) : new NextResponse(null, { status: 404 });
}
