const api = new URL(process.env.PAPA_API_URL ?? 'http://127.0.0.1:9000');
const stationPort = process.env.PAPA_STATION_PORT ?? '';

/** @type {import('next').NextConfig} */
const config = {
  distDir: /^40(?:0[1-9]|[1-9]\d)$/.test(stationPort) ? `.next-station-${stationPort}` : '.next',
  experimental: { proxyTimeout: 160_000 },
  async rewrites() {
    return [
      { source: '/api/health', destination: new URL('/health', api).href },
      { source: '/api/v1/:path*', destination: new URL('/api/v1/', api).href + ':path*' },
    ];
  },
};

export default config;
