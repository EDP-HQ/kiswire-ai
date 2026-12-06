const { existsSync } = require('node:fs');
const { join } = require('node:path');

const config = join(__dirname, '..', 'db');
const local = process.platform === 'win32' && process.env.LOCALAPPDATA
  ? join(process.env.LOCALAPPDATA, 'PapaBuilder') : undefined;
for (const [projectFile, previousFile] of [
  ['postgres.env', local && join(local, 'PostgreSQL', 'api.env')],
  ['sql-login.env', local && join(local, 'sql-login.env')],
]) {
  const preferred = join(config, projectFile);
  const path = existsSync(preferred) ? preferred : previousFile;
  if (path && existsSync(path)) process.loadEnvFile(path);
}
if (process.platform === 'win32' || process.env.NODE_ENV !== 'production') {
  process.env.HOST ??= '127.0.0.1';
}
