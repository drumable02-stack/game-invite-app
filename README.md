# 겜초대모아 - 게임 친구초대 코드

Node 22.18 이상에서 `npm ci` 후 `npm start`를 실행합니다. 웹은 w 키로 엽니다.
환경 설정이 없으면 게임별 예시 초대 3건 또는 예시 쿠폰 1건이 있는 로컬 테스트 모드로 시작합니다.
기기에 저장한 테스트 기록과 제안은 서버에 동기화되지 않습니다.

## 서버 연결

1. 새 Supabase 프로젝트의 Authentication 설정에서 Anonymous Sign-Ins를 켭니다.
2. 신규 DB는 SQL Editor에서 `supabase/schema.sql`을 한 번 실행합니다. 1차 버전 DB는 `supabase/upgrade.sql`만 한 번 실행합니다. 기존 supabase_realtime publication에 재고 변경 신호만 추가합니다.
3. `.env.example`을 `.env`로 복사하고 프로젝트 URL과 공개 anon 키를 입력한 뒤 앱을 다시 시작합니다. 서비스 역할 키는 사용하지 않습니다.

잔여 건수는 본인 소유 및 이미 받은 초대를 제외한 배정 가능 인원의 합입니다.
동일 초대장은 계정당 한 번 받을 수 있습니다. 삭제하면 모집이 종료되고 이전 수신자의 기록은 유지됩니다.
서로 다른 수신자 3명이 신고하면 등록자가 직접 재개할 수 없습니다.

## 광고와 배포

Android에서 `npx expo run:android`로 네이티브 앱을 빌드하면 기본 Google 테스트 광고를 사용합니다.
운영 시 .env의 세 광고 ID를 교체합니다. 앱 ID 변경 후에는 네이티브 재빌드가 필요합니다.
Android에서 EARNED_REWARD 수신 후 광고를 닫아야 작업을 실행합니다. 웹과 Expo Go, 광고 로드 실패, 중도 취소 시에는 작업이 잠깁니다. 로컬 모드에도 동일하게 적용합니다.
히든코드는 등록당 한 명에게 배정합니다. 보기와 복사는 각각 광고가 필요하며 목록에는 원문을 반환하지 않습니다.
이벤트 D-N은 한국 날짜 기준입니다. 종료 시각이 지나면 목록과 내역에서 숨기고 서버에서도 등록과 배정을 차단합니다.
시청 확인은 클라이언트에서 처리합니다. 직접 RPC 호출까지 검증하려면 AdMob 서버 측 검증(SSV) 연동이 필요합니다. 운영 전 광고 동의 요건, 익명 가입 남용 방지, 게임별 이벤트 조건과 메뉴를 확인하세요.

## 검증

- `npm test`는 형식 검사와 PGlite 기반 RPC 통합 테스트를 실행합니다. Supabase 인증 역할과 auth.uid()를 로컬에서 모사합니다.
- `npx tsc --noEmit`, `npm run lint`
- `npx expo export -p android`, `npx expo export -p web --output-dir dist-web`
