import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import EmbeddedPostgres from 'embedded-postgres';
import dotenv from 'dotenv';

const execFileAsync = promisify(execFile);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const backendRoot = path.resolve(__dirname, '..');

dotenv.config({ path: path.join(backendRoot, '.env') });

export const PG_PORT = Number(process.env.PG_PORT || 5432);
export const PG_USER = process.env.PG_USER || 'postgres';
export const PG_PASSWORD = process.env.PG_PASSWORD || 'postgres';
export const PG_DATABASE = process.env.PG_DATABASE || 'datastraw_workforce';
export const PG_DATA_DIR = path.join(backendRoot, '.pgdata');

function resolvePgCtlPath() {
  const candidates = [
    path.join(backendRoot, 'node_modules', '@embedded-postgres', 'windows-x64', 'native', 'bin', 'pg_ctl.exe'),
    path.join(backendRoot, 'node_modules', '@embedded-postgres', 'linux-x64', 'native', 'bin', 'pg_ctl'),
    path.join(backendRoot, 'node_modules', '@embedded-postgres', 'darwin-arm64', 'native', 'bin', 'pg_ctl'),
    path.join(backendRoot, 'node_modules', '@embedded-postgres', 'darwin-x64', 'native', 'bin', 'pg_ctl'),
  ];
  return candidates.find((candidate) => fs.existsSync(candidate)) || null;
}

export function isPortOpen(port, host = '127.0.0.1') {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    socket.setTimeout(1000);
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('timeout', () => {
      socket.destroy();
      resolve(false);
    });
    socket.once('error', () => {
      socket.destroy();
      resolve(false);
    });
    socket.connect(port, host);
  });
}

async function stopWithPgCtl(pg) {
  const pgCtlPath = resolvePgCtlPath();
  if (pgCtlPath && fs.existsSync(path.join(PG_DATA_DIR, 'postmaster.pid'))) {
    try {
      await execFileAsync(pgCtlPath, ['-D', PG_DATA_DIR, '-m', 'fast', 'stop'], { timeout: 10000 });
      if (pg) {
        pg.process = undefined;
      }
      return;
    } catch {
      // fall through to embedded-postgres stop
    }
  }
  if (pg) {
    await Promise.race([
      pg.stop().catch(() => {}),
      new Promise((resolve) => setTimeout(resolve, 4000)),
    ]);
    pg.process = undefined;
  }
}

export async function startEmbeddedPostgres({ quiet = false } = {}) {
  const alreadyOpen = await isPortOpen(PG_PORT);
  if (alreadyOpen) {
    if (!quiet) {
      console.log(`[db] PostgreSQL already listening on 127.0.0.1:${PG_PORT}`);
    }
    return { external: true, stop: async () => {} };
  }

  fs.mkdirSync(PG_DATA_DIR, { recursive: true });

  // Clean up orphaned postmaster.pid if the port is closed and no server is active
  const pidFile = path.join(PG_DATA_DIR, 'postmaster.pid');
  if (fs.existsSync(pidFile)) {
    const pgCtlPath = resolvePgCtlPath();
    let isRunning = false;
    if (pgCtlPath) {
      try {
        await execFileAsync(pgCtlPath, ['-D', PG_DATA_DIR, 'status'], { timeout: 3000 });
        isRunning = true;
      } catch {
        isRunning = false;
      }
    }
    if (!isRunning) {
      fs.rmSync(pidFile, { force: true });
    }
  }

  const isInitialized = fs.existsSync(path.join(PG_DATA_DIR, 'PG_VERSION'));

  const pg = new EmbeddedPostgres({
    databaseDir: PG_DATA_DIR,
    user: PG_USER,
    password: PG_PASSWORD,
    port: PG_PORT,
    persistent: true,
    initdbFlags: ['--encoding=UTF8', '--locale=C'],
    onLog: (msg) => {
      if (!quiet && process.env.PG_VERBOSE === 'true') {
        console.log('[pg]', msg);
      }
    },
    onError: (err) => {
      console.error('[pg-error]', err);
    },
  });

  if (!isInitialized) {
    if (!quiet) console.log('[db] Initializing local PostgreSQL cluster in .pgdata...');
    await pg.initialise();
  }

  if (!quiet) console.log(`[db] Starting local PostgreSQL on 127.0.0.1:${PG_PORT}...`);
  await pg.start();

  const client = pg.getPgClient('postgres', '127.0.0.1');
  try {
    await client.connect();
    const res = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [PG_DATABASE]);
    if (res.rowCount === 0) {
      await client.query(`CREATE DATABASE "${PG_DATABASE.replace(/"/g, '""')}"`);
      if (!quiet) console.log(`[db] Created database "${PG_DATABASE}"`);
    }
  } finally {
    await client.end().catch(() => {});
  }

  if (!quiet) {
    console.log(
      `[db] PostgreSQL ready at postgresql://${PG_USER}:***@127.0.0.1:${PG_PORT}/${PG_DATABASE}`
    );
  }

  return {
    external: false,
    pg,
    stop: () => stopWithPgCtl(pg),
  };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isMain) {
  const instance = await startEmbeddedPostgres();
  if (instance.external) {
    console.log('[db] Keeping running external database untouched.');
    process.exit(0);
  }

  const shutdown = async () => {
    console.log('\n[db] Shutting down local PostgreSQL...');
    await instance.stop();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
