// API 개발 서버(dev-server.mjs)와 Vite를 동시에 실행한다.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const commands = [['dev-server.mjs'], ['node_modules/vite/bin/vite.js']];

const children = commands.map((args) =>
  spawn(process.execPath, args, { cwd: root, stdio: 'inherit' }),
);

let stopping = false;

function stop(code) {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  for (const child of children) child.kill();
}

for (const child of children) {
  child.on('error', (error) => {
    console.error(error);
    stop(1);
  });
  // 한쪽이 종료되면 다른 쪽도 함께 종료한다.
  child.on('exit', (code) => stop(code ?? 1));
}

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => stop(0));
}
