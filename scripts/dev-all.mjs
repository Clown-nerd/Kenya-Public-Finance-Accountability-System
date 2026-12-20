import { spawn } from 'node:child_process';

const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const children = [
  spawn(npm, ['run', 'dev'], { stdio: 'inherit' }),
  spawn(npm, ['run', 'dev:web'], { stdio: 'inherit' }),
];
let stopping = false;

function stopChildren(exitCode = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) {
    if (child.exitCode === null) child.kill('SIGTERM');
  }
  process.exitCode = exitCode;
}

for (const child of children) {
  child.on('error', (error) => {
    console.error('Unable to start a development server:', error);
    stopChildren(1);
  });
  child.on('exit', (code, signal) => {
    if (!stopping) {
      console.error(
        `A development server exited (${signal ?? code ?? 'unknown status'}).`,
      );
      stopChildren(code ?? 1);
    }
  });
}

process.on('SIGINT', () => stopChildren());
process.on('SIGTERM', () => stopChildren());
