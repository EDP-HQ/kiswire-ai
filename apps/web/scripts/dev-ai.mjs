import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const windows = process.platform === 'win32';
const python = windows ? 'py' : 'python3';
const args = windows ? ['-3'] : [];
const worker = spawnSync(python, [...args, '-X', 'utf8', '-u', 'app/collector.py', ...process.argv.slice(2)], {
  cwd: fileURLToPath(new URL('../../ai-agent/', import.meta.url)),
  stdio: 'inherit',
});

if (worker.error) {
  console.error(`Could not start Python 3 (${python}): ${worker.error.message}`);
}
process.exitCode = worker.status ?? 1;
