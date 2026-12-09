// PHP syntax check with the production PHP (8.0) on the NAS, as one fixed command.
//
//   node .team/php-lint.cjs
//
// Every *.php file that Git does not ignore is sent over SSH standard input to
// `php80 -l`; nothing is written on the NAS. NAS_SSH_HOST overrides the host `nas`.
// On Windows, Git's ssh.exe is used when present, because the built-in OpenSSH can crash
// on exit when driven from Node. NAS_SSH_BIN overrides the ssh program.
// `-l` checks syntax only: functions added in PHP 8.1+ still need a code review.
// Exit code: 0 = passed (or no PHP files), 1 = syntax error, 2 = NOT checked.
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const HOST = process.env.NAS_SSH_HOST || 'nas';
const PHP = '/usr/local/bin/php80';
const GIT_SSH = path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Git', 'usr', 'bin', 'ssh.exe');
const SSH = process.env.NAS_SSH_BIN
  || (process.platform === 'win32' && fs.existsSync(GIT_SSH) ? GIT_SSH : 'ssh');

function ssh(args, input) {
  return spawnSync(SSH, ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=8', HOST, PHP, ...args],
    { input, encoding: 'utf8', timeout: 60000 });
}
function skip(reason) {
  console.error(`PHP 문법 검사를 하지 못했습니다(검사 통과 아님): ${reason}`);
  process.exit(2);
}

const list = spawnSync('git', ['ls-files', '-z', '-co', '--exclude-standard', '--', '*.php'],
  { cwd: ROOT, encoding: 'utf8' });
if (list.status !== 0) skip('git 파일 목록을 읽지 못했습니다.');
const files = list.stdout.split('\0').filter((f) => f && fs.existsSync(path.join(ROOT, f)));
if (!files.length) {
  console.log('검사할 PHP 파일이 없습니다.');
  process.exit(0);
}
if (ssh(['-v']).status !== 0) skip(`SSH 접속 "${HOST}"에서 ${PHP}를 실행할 수 없습니다.`);

let failed = 0;
for (const f of files) {
  const r = ssh(['-l'], fs.readFileSync(path.join(ROOT, f)));
  const out = `${r.stdout || ''}${r.stderr || ''}`;
  if (r.status === 0) console.log(`통과  ${f}`);
  else if (/Errors parsing/.test(out)) {
    failed += 1;
    console.error(`실패  ${f}\n${out.trim()}`);
  } else skip(`${f} 검사 중 연결이 실패했습니다. ${out.trim()}`);
}
console.log(`PHP 8.0 문법 검사: ${files.length - failed} / ${files.length} 통과`);
process.exit(failed ? 1 : 0);
