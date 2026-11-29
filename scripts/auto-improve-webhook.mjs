// 개선 요청 즉시 처리 웹훅 서버 (2시간 주기 스케줄 실행의 보완용)
//   POST /trigger 수신 → scripts/auto-improve.mjs 실행 (실행 중 들어온 요청은 종료 후 1회 재실행)
//
// 사용법: WEBHOOK_TOKEN=<토큰> node scripts/auto-improve-webhook.mjs
//   환경 변수: WEBHOOK_TOKEN(필수), WEBHOOK_HOST(기본 0.0.0.0), WEBHOOK_PORT(기본 8787)
import { spawn } from 'node:child_process';
import { timingSafeEqual } from 'node:crypto';
import { appendFileSync, mkdirSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEV_DATA_DIR = path.join(ROOT, '.dev-data');
const LOG_PATH = path.join(DEV_DATA_DIR, 'webhook.log');
const SCRIPT_PATH = path.join(ROOT, 'scripts', 'auto-improve.mjs');
const DEFAULT_PORT = 8787;

const TOKEN = process.env.WEBHOOK_TOKEN || '';
const HOST = process.env.WEBHOOK_HOST || '0.0.0.0';
const PORT = parsePort(process.env.WEBHOOK_PORT);

let running = false;
let pending = false;

function parsePort(value) {
  const text = String(value ?? '').trim();
  const port = /^\d+$/.test(text) ? Number(text) : 0;
  return port >= 1 && port <= 65535 ? port : DEFAULT_PORT;
}

function log(message) {
  const line = `[${new Date().toISOString()}] ${message}`;
  console.log(line);
  try {
    mkdirSync(DEV_DATA_DIR, { recursive: true });
    appendFileSync(LOG_PATH, `${line}\n`, 'utf8');
  } catch (error) {
    console.error(`로그 파일 기록 실패: ${error.message}`);
  }
}

// ---------------------------------------------------------------------------
// 자동 처리 실행
// ---------------------------------------------------------------------------

function enqueueRun() {
  if (running) {
    pending = true;
    log('자동 처리가 실행 중이어서 종료 후 다시 실행합니다.');
    return;
  }
  running = true;

  let finished = false;
  // 실행 실패 시 error와 close가 모두 발생할 수 있어 한 번만 처리한다.
  const finish = (message) => {
    if (finished) return;
    finished = true;
    log(message);
    running = false;
    if (pending) {
      pending = false;
      enqueueRun();
    }
  };

  try {
    log('자동 처리를 시작합니다.');
    // 상세 로그는 auto-improve.mjs가 .dev-data/auto-improve.log에 직접 기록한다.
    const child = spawn(process.execPath, [SCRIPT_PATH], { cwd: ROOT, windowsHide: true, stdio: 'ignore' });
    child.on('error', (error) => finish(`자동 처리 실행 실패: ${error.message}`));
    child.on('close', (code, signal) => finish(`자동 처리 종료 (${signal ? `시그널 ${signal}` : `종료 코드 ${code}`})`));
  } catch (error) {
    finish(`자동 처리 실행 실패: ${error.message}`);
  }
}

// ---------------------------------------------------------------------------
// HTTP 서버
// ---------------------------------------------------------------------------

function sendJson(res, status, data, headers = {}) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...headers,
  });
  res.end(JSON.stringify(data));
}

function isValidToken(value) {
  if (typeof value !== 'string') return false;
  const received = Buffer.from(value);
  const expected = Buffer.from(TOKEN);
  return received.length === expected.length && timingSafeEqual(received, expected);
}

function handleRequest(req, res) {
  req.resume(); // 요청 본문은 사용하지 않으므로 메모리에 쌓지 않고 버린다.
  const pathname = req.url.split('?')[0];

  if (pathname === '/health') {
    if (req.method !== 'GET') return sendJson(res, 405, { ok: false, error: 'method not allowed' }, { Allow: 'GET' });
    return sendJson(res, 200, { ok: true, running, pending });
  }

  if (pathname === '/trigger') {
    if (req.method !== 'POST') return sendJson(res, 405, { ok: false, error: 'method not allowed' }, { Allow: 'POST' });
    if (!isValidToken(req.headers['x-webhook-token'])) {
      log(`인증 실패: ${req.socket.remoteAddress}`);
      return sendJson(res, 401, { ok: false, error: 'unauthorized' });
    }
    sendJson(res, 202, { ok: true, queued: true });
    log(`실행 요청 수신: ${req.socket.remoteAddress}`);
    return enqueueRun();
  }

  return sendJson(res, 404, { ok: false, error: 'not found' });
}

if (!TOKEN) {
  console.error('WEBHOOK_TOKEN 환경 변수가 필요합니다. 값을 설정한 뒤 다시 실행하세요.');
  process.exit(1);
}

const server = http.createServer(handleRequest);

server.on('error', (error) => {
  log(`웹훅 서버 오류: ${error.message}`);
  process.exit(1);
});

server.listen(PORT, HOST, () => log(`웹훅 서버 시작: http://${HOST}:${PORT}`));

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => {
    log(`${signal} 수신, 웹훅 서버를 종료합니다.`);
    server.close(() => process.exit(0));
    server.closeAllConnections();
  });
}
