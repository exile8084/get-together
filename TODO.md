# TODO (후속 작업 목록)

당장 처리하지 않는 후속·보류·확인 작업은 이 파일에 기록했다가 다음 작업 때 함께 처리한다.

## DS214play NAS / 운영 환경

- [ ] DS214play Web Station 실제 PHP 버전 확인(7.4 vs 8.0) 및 `scripts/auto-improve.mjs` 문법 검사 우선순위(`php74`/`php80`) 일치화
- [ ] Mac 상시 자동 처리를 위한 잠자기 방지(Amphetamine 등) 동작 확인 및 Windows 기존 작업 스케줄러(`GetTogetherAutoImprove`) 최종 삭제 여부 결정

## 개선 요청 자동화 / 알림

- [ ] `exile8084@me.com` 테스트 메일 수신 여부 확인 및 필요 시 발송 방식 보완
- [ ] `create_feedback` 빈 제목 Gemini 자동 생성 호출에 전용 짧은 타임아웃(예: 10초) 적용 검토
- [ ] `scripts/auto-improve.mjs`의 `buildCommitMessage()` 기본 bullet 문구를 백엔드 변경 시에도 자연스럽게 분기
