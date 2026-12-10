import { spawn } from 'node:child_process';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const DEV_URL = 'http://127.0.0.1:3000';

function checkServerReady() {
  return new Promise((resolve) => {
    const req = http.get(DEV_URL, (res) => {
      res.resume();
      resolve(res.statusCode && res.statusCode < 500);
    });
    req.on('error', () => resolve(false));
    req.setTimeout(1000, () => {
      req.destroy();
      resolve(false);
    });
  });
}

async function waitForServer(timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await checkServerReady()) return true;
    await new Promise((r) => setTimeout(r, 400));
  }
  return false;
}

async function run() {
  const alreadyRunning = await checkServerReady();
  let viteProc = null;

  if (!alreadyRunning) {
    viteProc = spawn(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'dev'], {
      cwd: rootDir,
      stdio: 'inherit',
      shell: false,
    });
  }

  const ready = await waitForServer();
  if (!ready) {
    console.error('Le serveur Vite local ne répond pas sur http://127.0.0.1:3000.');
    viteProc?.kill();
    process.exit(1);
  }

  const electronBin = path.join(
    rootDir,
    'node_modules',
    '.bin',
    process.platform === 'win32' ? 'electron.cmd' : 'electron'
  );

  const electronProc = spawn(electronBin, ['.'], {
    cwd: rootDir,
    stdio: 'inherit',
    env: {
      ...process.env,
      ELECTRON_START_URL: DEV_URL,
    },
  });

  const cleanup = () => {
    if (viteProc && !viteProc.killed) viteProc.kill();
    if (!electronProc.killed) electronProc.kill();
  };

  process.on('SIGINT', cleanup);
  process.on('SIGTERM', cleanup);

  electronProc.on('exit', (code) => {
    if (viteProc && !viteProc.killed) viteProc.kill();
    process.exit(code ?? 0);
  });
}

run();
