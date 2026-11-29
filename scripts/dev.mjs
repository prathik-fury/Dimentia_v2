import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const distDir = process.env.NEXT_DIST_DIR || '.next-dev';
const lockFile = path.resolve(process.cwd(), distDir, 'dev', 'lock');

// Clean up any stale Next.js dev lock if writable
try {
  if (fs.existsSync(lockFile)) {
    fs.unlinkSync(lockFile);
  }
} catch {
  // Ignore if locked or inaccessible
}

const nextBin = path.resolve(process.cwd(), 'node_modules', '.bin', 'next');

const env = {
  ...process.env,
  PORT: '3000',
  HOSTNAME: '0.0.0.0',
  NEXT_DIST_DIR: distDir,
};

const child = spawn(nextBin, ['dev', '-p', '3000', '-H', '0.0.0.0'], {
  stdio: 'inherit',
  env,
});

child.on('exit', (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }
  process.exit(code ?? 0);
});

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    child.kill(sig);
  });
}
