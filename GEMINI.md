# get-together 친목모임 기록 앱 프로젝트 규칙

## 1. 프로젝트 개요 및 환경
- **개요**: 친구들의 친목모임 기록(일시·장소·참석자·먹은 메뉴·사진)을 남기는 웹 앱 (멤버별 고유 비밀번호 로그인, 로그인한 멤버 누구나 위키 방식으로 기록 작성·수정·삭제)
- **실행 환경**: Synology DS214play NAS (DSM 7.1.1, Web Station + Apache HTTP Server 2.4 + PHP 7.4/8.0 + PDO_SQLite, 32비트 `i686` 호환성 고려)
- **배포 경로**: `/volume1/web/get-together`
  - `main` push 시 GitHub Actions가 빌드한 `dist/` 내용물을 `deploy` 브랜치에 반영
  - NAS는 `--separate-git-dir`로 저장소를 웹 폴더 밖에 두고 `deploy` 브랜치를 추적하며, `git pull`로 갱신
  - DB, `secret.php`, 업로드된 사진(`api/data/uploads/`)이 삭제되므로 NAS에서 `git clean -x` 실행 금지

## 2. 핵심 파일 구성
- `src/`: 화면 (React + TypeScript + Vite + Tailwind CSS)
- `public/api/index.php`: 운영용 API (PHP + SQLite, 사진 원본·썸네일 저장 및 서빙)
- `dev-server.mjs`: 로컬 개발용 API 서버 (Node.js 22.13+, `node:sqlite`)
- `.github/workflows/deploy.yml`: `main` push 시 자동 빌드 및 `deploy` 브랜치 배포

## 3. 작업 및 위임 규칙
- 한국어로 간결하게 응답한다.
- 명확한 수정 지시가 있기 전에는 코드를 수정하지 않는다.
- **역할 분담**: Gemini는 질문 응답·분석·계획 수립을 담당하고, 코드 수정은 `claude -p` CLI에 위임한다. (직접 수정이나 터미널 전달을 명시적으로 지시한 경우는 예외)
  - `--model sonnet` (기본): 단순한 작업 및 판단이 애매한 작업
  - `--model opus`: 구조·로직 변경이 명백히 복잡한 작업에만 사용
  - `*.md` 문서 파일 생성·수정 및 프로젝트 규칙 정리는 위임 없이 Gemini가 직접 처리한다.
- 위임 작업이 끝나면 Gemini가 변경 내용을 검토한 뒤 커밋하고 GitHub에 `push`한다.
- `public/api/index.php`와 `dev-server.mjs`의 API 명세는 항상 동기화한다 (한쪽을 수정하면 다른 쪽도 함께 수정).
- 화면 문구는 `src/phrases.ts`(`PHRASES`)를 단일 출처로 관리한다. 문구 추가·수정 시 `src/phrases.ts`에 반영하고, 사용자가 `src/phrases.ts`를 수정한 경우 해당 문구를 그대로 유지한다.
- 변경 후에는 `npm run build` 통과를 확인한다.
- 당장 처리할 일이 아닌 후속·보류·확인 작업은 `TODO.md`에 기록했다가 다음 작업 때 한꺼번에 처리하며, 해결한 항목은 완료 표시로 남기지 않고 `TODO.md`에서 삭제한다. (사용자 요청 끝에 `> todo`가 붙으면 즉시 구현하지 않고 `TODO.md`에 추가한다.)
- Mac 저장소(`~/Documents/GitHub/get-together`)는 `auto-improve.mjs`가 매 실행 시 자동으로 `git pull`하므로, 외부에서 수동 `git pull`이 필요한 경우 반드시 `.dev-data/auto-improve.lock` 파일이 없는지(실행 중이 아닌지) 확인한 뒤 실행한다.

---

# Git 커밋 메시지 규칙

Git 커밋을 생성할 때는 아래 제목과 설명 형식을 따른다. 성격이 다른 파일·작업(`GEMINI.md`, `CLAUDE.md`, `README.md`, 백엔드, 프론트엔드 등)은 각각 별도 커밋으로 분리한다.

## 커밋 제목
- 형식: `Update <파일명>: <핵심 변경 요약>` (신규 파일 추가 시 `Add <파일명>: ...` 등 작업 성격에 맞게 표기)
- 같은 작업으로 여러 파일을 함께 바꾸면 `<파일명>` 자리에 묶음 이름을 쓴다: 백엔드(`public/api/index.php` + `dev-server.mjs`)는 `api`, 프론트엔드는 `src/`
- 한국어로 핵심 변경 사항을 간결하게 요약한다.
- 예시:
  - `Add GEMINI.md: 프로젝트 작업·위임 및 Git 커밋 메시지 규칙 추가`
  - `Update api: 모임 기록 및 사진 업로드 API 추가`
  - `Update src/: 모임 타임라인 및 상세 사진 뷰어 UI 구현`

## 커밋 설명
- `- `로 시작하는 항목별 한국어 불릿 리스트로 작성한다.
- 각 항목에는 구체적인 변경 내용(함수명, 옵션, 동작 방식 등)을 포함하고, 명사형 어미(`~ 추가`, `~ 개선`, `~ 변경`, `~ 수정`, `~ 유지`)로 끝낸다.
