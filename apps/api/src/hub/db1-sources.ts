import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseEnv } from 'node:util';

export type Db1Source = {
  id: string;
  type: string;
  server: string;
  port: string;
  database: string;
  user: string;
  password: string;
  discover: boolean;
  databaseNames?: string[];
  legacy?: boolean;
};

let configured: Db1Source[] | undefined;

export function db1Sources() {
  if (configured) return configured;
  const directory = resolve(__dirname, '../../../db');
  const files = (existsSync(directory) ? readdirSync(directory) : [])
    .filter(name => /^db[1-9]\d*\.env$/i.test(name))
    .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  if (files.length) {
    configured = files.map(file => {
      const env = parseEnv(readFileSync(join(directory, file), 'utf8'));
      const database = env.DB_DATABASE?.trim() || '';
      const databaseNames = [...new Set((env.DB_DATABASES ?? '').split(',').map(name => name.trim().toLowerCase()).filter(Boolean))];
      return {
        id: file.slice(0, -4), type: env.DB_TYPE?.trim() || 'SQL Server',
        server: env.DB_SERVER?.trim() || '', port: env.DB_PORT?.trim() || '', database,
        user: env.DB_USER?.trim() || '', password: env.DB_PASS ?? '',
        discover: database.toLowerCase() === 'master',
        databaseNames: databaseNames.length ? databaseNames : undefined,
      };
    });
  } else {
    configured = [{
      id: 'db1', type: 'SQL Server', server: process.env.DB1_SERVER?.trim() || process.env.KSB_SERVER?.trim() || '',
      port: process.env.DB1_PORT?.trim() || process.env.KSB_PORT?.trim() || '',
      database: process.env.DB1_DATABASE?.trim() || 'master', user: process.env.DB1_COLLECTION_USER?.trim() || '',
      password: process.env.DB1_COLLECTION_PASS ?? '', discover: true, legacy: true,
    }];
  }
  return configured;
}

export function db1SourceForDatabase(name: string) {
  const sources = db1Sources();
  const key = name.toLowerCase();
  const matches = sources.filter(source => source.discover
    ? source.databaseNames?.includes(key) : source.database.toLowerCase() === key);
  if (matches.length === 1) return matches[0];
  if (matches.length) return;
  const discovery = sources.filter(source => source.discover && !source.databaseNames);
  if (discovery.length === 1) return discovery[0];
}
