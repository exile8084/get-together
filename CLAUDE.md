# get-together 친목모임 기록 앱 프로젝트 규칙

## 1. 기본 원칙
- 한국어로 간결하게 응답한다.
- 수정 전 요청 범위와 영향 파일만 정확히 변경하고, 불필요한 리팩터링은 피한다.
- Gemini 등으로부터 구체적인 계획서·지시서를 전달받아 실행(`claude -p` 위임 등)할 때는 전달받은 계획 범위만 엄격히 수행한다.
- 당장 처리할 일이 아닌 후속·보류·확인 작업이 발견되면 임의로 범위를 넓혀 수정하지 말고 `TODO.md`에 기록할 수 있도록 보고한다.

## 2. 실행 환경
- **운영**: Synology DS214play NAS (32비트 `i686`, Apache HTTP Server 2.4 + PHP 7.4/8.0 + `pdo_sqlite`)
- **로컬 개발**: Windows + Node.js 22.13 이상 (`dev-server.mjs`의 `node:sqlite` 사용, PHP 불필요)
  - `npm run dev`: API 개발 서버(3001)와 Vite 동시 실행
  - `npm run build`: 타입 검사 후 `dist/` 생성
- **배포**: `main` push 시 `.github/workflows/deploy.yml`이 빌드해 `deploy` 브랜치에 반영하고, NAS(`/volume1/web/get-together`)에서 `git pull`로 갱신

## 3. 핵심 구성
- `src/`: 화면 (React + TypeScript + Vite + Tailwind CSS)
- `public/api/index.php`: 운영용 API (PHP + SQLite)
- `dev-server.mjs`: 로컬 개발용 API 서버
- `.github/workflows/deploy.yml`: 자동 빌드 및 배포 워크플로우

## 4. 코딩 컨벤션
- **API 계약 동일 유지**: `public/api/index.php`와 `dev-server.mjs`는 한쪽을 수정하면 다른 쪽도 함께 수정한다.
  - 라우팅: `index.php?action=...` 쿼리 방식 (URL 재작성 없음)
  - 인증: 멤버별 고유 비밀번호로 로그인하며, 쿠키 기반 세션 토큰(`TOKEN_TTL` 120일)을 사용한다.
  - 권한: 로그인한 멤버 누구나 모임 기록을 작성·수정·삭제할 수 있다(위키 방식). 멤버 추가·삭제·비밀번호 초기화 및 앱 제목 변경은 관리자만 수행하며, 본인의 비밀번호 변경은 각 멤버가 직접 수행한다.
  - 사진 저장: 원본 화질 그대로 `api/data/uploads/originals/`에 저장하고, 브라우저 표시용 최적화 썸네일(`api/data/uploads/thumbs/`)을 함께 저장·서빙한다.
- **32비트 PHP / PDO_SQLite 호환성**:
  - 시각은 ISO 8601 문자열로 저장
  - PDO_SQLite가 숫자를 문자열로 돌려줄 수 있으므로 `(int)`로 명시적 변환
  - 쓰기 작업은 `transaction()`의 `BEGIN IMMEDIATE` 트랜잭션으로 처리
  - PHP 7.4에서 동작하지 않는 PHP 8 전용 문법·함수는 사용하지 않음
- **DB 스키마 변경**: 기존 DB의 데이터가 유지되도록 `PRAGMA table_info`로 컬럼 존재를 확인한 뒤 추가하고, 트랜잭션 안에서 다시 확인한다.
- **화면 문구**: 화면 문구는 `src/phrases.ts`(`PHRASES`)를 단일 출처로 관리한다. 문구 추가·수정 시 `src/phrases.ts`에 반영하고, 사용자가 `src/phrases.ts`를 수정한 경우 해당 문구를 그대로 유지한다.
- **모바일 대응**: 360px~375px 화면에서 가로 넘침이 없어야 한다.
- **검증**: 수정 후 `npm run build` 통과를 확인한다.

## 5. Git 커밋 메시지 규칙
커밋이 필요한 경우 아래 형식을 따른다. 성격이 다른 파일·작업(`CLAUDE.md`, `GEMINI.md`, `README.md`, 백엔드, 프론트엔드 등)은 각각 별도 커밋으로 분리한다.

- **커밋 제목**: `Update <파일명>: <핵심 변경 요약>` (신규 파일은 `Add <파일명>: ...`, 여러 파일을 묶는 경우 백엔드는 `api`, 프론트엔드는 `src/`)
- **커밋 설명**: `- `로 시작하는 한국어 불릿 리스트로 작성하며, 함수명·옵션·동작 방식을 구체적으로 적고 명사형 어미(`~ 추가`, `~ 개선`, `~ 변경`, `~ 수정`, `~ 유지`)로 끝낸다.
