import { spawn } from 'node:child_process';
import { startEmbeddedPostgres } from './local-db.js';

const args = process.argv.slice(2);
if (args.length === 0) {
  console.error('Usage: node scripts/run-with-db.js <command> [args...]');
  process.exit(1);
}

const instance = await startEmbeddedPostgres();

const command = args.join(' ');
const child = spawn(command, {
  stdio: 'inherit',
  shell: true,
  env: process.env,
});

child.on('exit', async (code, signal) => {
  await instance.stop();
  process.exitCode = signal ? 1 : (code ?? 1);
});

child.on('error', async (err) => {
  console.error('Failed to spawn command:', err);
  await instance.stop();
  process.exitCode = 1;
});
