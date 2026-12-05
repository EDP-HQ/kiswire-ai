const { existsSync } = require('node:fs');
const { join } = require('node:path');

if (process.platform === 'win32' && process.env.LOCALAPPDATA) {
  const local = join(process.env.LOCALAPPDATA, 'PapaBuilder');
  for (const path of [join(local, 'PostgreSQL', 'api.env'), join(local, 'sql-login.env')]) {
    if (existsSync(path)) process.loadEnvFile(path);
  }
}
process.env.HOST ??= '127.0.0.1';
