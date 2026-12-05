import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

const port = process.argv[2];
if (!['4000', '4001', '4002', '4099'].includes(port)) {
  throw new Error('Development port must be 4000, 4001, 4002, or 4099.');
}

if (port === '4000' && process.platform === 'win32' && process.env.LOCALAPPDATA) {
  const localEnv = join(process.env.LOCALAPPDATA, 'PapaBuilder', 'hub.env');
  if (existsSync(localEnv)) process.loadEnvFile(localEnv);
}

const cli = new URL('../node_modules/next/dist/bin/next', import.meta.url);
process.env.PAPA_STATION_PORT = port === '4000' ? '' : port;
process.argv = [process.execPath, fileURLToPath(cli), 'dev', '--hostname', '127.0.0.1', '--port', port];
await import(cli.href);
