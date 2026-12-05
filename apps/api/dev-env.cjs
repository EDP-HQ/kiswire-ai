const { existsSync } = require('node:fs');
const { join } = require('node:path');

if (!process.env.DATABASE_URL && process.platform === 'win32' && process.env.LOCALAPPDATA) {
  const localEnv = join(process.env.LOCALAPPDATA, 'PapaBuilder', 'PostgreSQL', 'api.env');
  if (existsSync(localEnv)) process.loadEnvFile(localEnv);
}
process.env.HOST ??= '127.0.0.1';
