# 박지민 Portfolio

Next.js App Router · React · TypeScript · MongoDB/Mongoose · Auth.js 기반 개인 포트폴리오입니다.

## 실행

Node.js 24 권장. `.env.local`이 이미 있다면 덮어쓰지 마세요.

```powershell
npm.cmd install
# 최초 실행 시 .env.example을 .env.local로 복사하고 MONGODB_URI 설정
npm.cmd run setup:auth
npm.cmd run seed
npm.cmd run dev
```

`setup:auth`는 랜덤 AUTH_SECRET를 로컬 환경변수 파일에 생성하고 값을 출력하지 않습니다. AUTH_SECRET가 없거나 너무 짧으면 인증 설정이 명확한 오류로 중단됩니다. 환경변수 파일은 Git에서 제외됩니다.

## 기말 개선 사항

- Auth.js Credentials 로그인, bcrypt 해시 저장, JWT 세션과 httpOnly 쿠키
- 회원가입은 무조건 `user`, 관리자 승격은 서버 접근이 가능한 운영자만 수행
- 프로젝트 등록·수정·삭제, 진행 상태 변경, 받은 메시지 조회는 관리자 전용
- 댓글 작성자 이름·ID는 로그인 계정에서 결정 (클라이언트 작성자 값 무시)
- 댓글 수정은 본인만 가능, 삭제는 본인 또는 관리자 가능
- 기존 익명 댓글은 그대로 보존하며 관리자만 삭제 가능
- DB 조건에 프로젝트 ID·댓글 ID·작성자 ID를 함께 넣어 IDOR 수정·삭제 차단
- 서버에서 현재 DB 역할을 재확인하여 기존 로그인 세션에도 권한 회수 반영
- 기존의 공통 관리자 비밀번호 방식은 제거

| 구분   | 권한                                                              |
| ------ | ----------------------------------------------------------------- |
| 방문자 | 페이지·프로젝트·댓글 열람, 좋아요, 비공개 메시지 전송             |
| user   | 방문자 기능 + 댓글 작성·본인 댓글 수정/삭제                       |
| admin  | user 기능 + 프로젝트 관리, 진행 상태 관리, 메시지 조회, 댓글 삭제 |

UI 버튼 표시뿐 아니라 각 API에서 서버 권한을 검사합니다. 관리자가 다른 회원의 댓글을 대신 수정할 수는 없습니다.

## 관리자 계정 설정

1. `/register`에서 실제 관리자 이메일로 회원가입합니다. 비밀번호는 사이트에서 직접 설정합니다.
2. 로컬에서 해당 계정을 승격합니다.

```powershell
npm.cmd run admin -- 실제가입한이메일
```

임의 이메일을 자동으로 관리자로 만들거나 첫 가입자를 관리자로 지정하지 않습니다. 스크립트는 이미 가입한 계정만 변경합니다. 로그인 후 프로젝트 상세에서 수정/삭제, Current Project에서 진행 상태 수정, About Me에서 받은 메시지 조회를 사용할 수 있습니다.

## 데이터

- `projects`: 기존 프로젝트와 좋아요·댓글. 기존 데이터·익명 댓글 보존
- `users`: 이름·이메일·비밀번호 해시·역할. 비밀번호 해시는 공개 반환하지 않음
- `messages`: 비공개 메시지. 관리자만 조회
- `currentstatuses`: 현재 프로젝트 상태. 미등록 상태에서는 기존 기획·진행 내역을 표시하고 관리자 저장 시 DB에 기록

진행 단계 변경은 실제 완료 여부에 맞춰 입력합니다. 좋아요는 기존 방문자 쿠키 기반이며 계정 기반 좋아요로 바꾸지 않았습니다. 쿠키 초기화까지 막는 장치는 아닙니다.

## 검증

```powershell
npm.cmd run build
npm.cmd run start -- --port 3001
# 다른 터미널
npm.cmd run verify:auth
```

검증 스크립트는 임시 user A·B·admin을 만들어 실제 Auth.js 로그인 과정을 거칩니다. role 입력 조작, 비로그인 401, 일반회원 403, 타인 댓글 IDOR 404, 본인 댓글 수정/삭제, 관리자 프로젝트 관리·메시지 조회·진행 상태 저장, 권한 회수 반영을 검사합니다. 기존 데이터는 유지하고 검증용 계정과 프로젝트만 정리하며, 진행 상태는 원래 값으로 복원합니다. 실제 메시지 내용은 출력하지 않습니다.

다른 주소 검사 시 `TEST_BASE_URL`을 지정합니다. `node scripts/verify-db.mjs`도 같은 검증을 실행합니다.

## 배포

GitHub main 브랜치에 push하면 Vercel이 자동 배포합니다. Vercel의 Production 환경에는 `MONGODB_URI`, `MONGODB_DB`, `AUTH_SECRET`를 설정해야 합니다. Preview에서도 인증을 쓰려면 별도로 환경변수를 등록해야 합니다. AUTH_SECRET는 배포마다 재생성하지 않습니다.

Vercel CLI 로그인 및 프로젝트 연결 후 `node scripts/configure-vercel.mjs`를 실행하면 로컬의 위 3개 값을 stdin으로 전달하여 운영 환경에 등록합니다. 값은 로그나 명령 인자로 출력하지 않습니다.

Auth.js 참고: https://authjs.dev/getting-started/authentication/credentials · https://authjs.dev/guides/role-based-access-control

## 12~14주차 보안 보완

| 항목                      | 구현                                                                                                                           |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| 로그인 반복 제한          | 정규화한 이메일별 1분 5회 + IP별 1분 60회. Auth.js의 실제 credentials POST 처리 전에 검사                                      |
| 메시지·회원가입 도배 방지 | IP별 메시지 1분 3회, 회원가입 1시간 10회                                                                                       |
| 댓글 도배 방지            | 로그인 사용자별 댓글 작성 1분 5회                                                                                              |
| 제한 응답                 | HTTP 429, Retry-After 헤더와 대기 시간. 로그인 폼에도 비밀번호 오류와 구분한 안내                                              |
| 공유 카운터               | MongoDB `ratebuckets`의 고유 `_id`와 원자적 `$inc`. 다중 서버에서도 공유. 이메일·IP는 HMAC 해시로 저장                         |
| 만료                      | 시각을 포함한 고정 윈도우 키로 제한 초기화. TTL 인덱스는 오래된 데이터 정리용이며 삭제 시점을 제한 해제 조건으로 사용하지 않음 |
| 입력 검증                 | 문자열·객체·허용값·길이·URL 검증 통일. JSON 배열/null 및 32KB 초과 요청 거부. 로그인은 8KB 제한                                |
| XSS                       | 댓글·메시지는 공통 UserText로 텍스트 렌더링. HTML을 직접 주입하지 않으며 줄바꿈은 CSS로 처리                                   |
| 헤더                      | nosniff, X-Frame-Options DENY, Referrer-Policy, Permissions-Policy를 전역 적용                                                 |
| 자동 검사                 | GitHub push/PR 때 단위 테스트·빌드·타입 검사·격리 MongoDB 통합 테스트·Git 변경 이력 시크릿 스캔                                |

고정 윈도우는 경계 직전·직후에 요청이 몰릴 수 있는 한계가 있습니다. IP는 Vercel에서 제공하는 `x-vercel-forwarded-for`만 사용하며, 로컬에서는 하나의 `local` IP 버킷을 공유합니다. 이메일별 제한은 표적 계정의 정상 로그인도 잠시 제한할 수 있으므로 실제 운영 규모에 따라 기준을 조정해야 합니다. DB 장애 시 제한 검사를 생략해 저장·인증을 허용하지 않습니다. CSP는 기존 Google Fonts·테마 스크립트 등의 별도 조정이 필요하므로 이번 범위에서 강제 적용하지 않았습니다.

```powershell
npm.cmd test
# 별도의 테스트 DB에서 서버와 검증 스크립트를 실행 (운영 DB 사용 금지)
$env:MONGODB_DB='portfolio_security_test'
npm.cmd run build
npm.cmd run start -- --port 3002
# 다른 터미널에도 동일한 MONGODB_DB와 TEST_BASE_URL 설정
$env:MONGODB_DB='portfolio_security_test'
$env:TEST_BASE_URL='http://localhost:3002'
npm.cmd run verify:security
```

보안 검증은 `_test` 또는 `_ci`로 끝나는 DB에서만 실행합니다. 테스트 DB의 ratebuckets는 검증 전후 초기화합니다. 운영 DB·실제 관리자 계정은 수정하지 않습니다. 일반 Auth.js 검증에 더해 동시 댓글8회 중5회만 저장, 메시지5회 중3회만 저장, 실제 로그인6번째429, 윈도우 경계 제한 해제, XSS 텍스트 렌더링, 잘못된 객체·배열·초대형 입력과 헤더4종을 검사합니다.

자동 검사 실패가 Vercel의 별도 Git 자동 배포를 자동으로 중단시키지는 않습니다. 배포 차단까지 강제하려면 저장소의 main 보호 규칙에 필수 검사로 지정하고 PR 병합 방식으로 운영해야 합니다. 이번 변경에서는 저장소 보호 설정을 임의로 바꾸지 않았습니다.

발표 시에는 ‘로그인6회 → 대기 안내’, ‘메시지 반복 전송 →429’, ‘Network에서 헤더4종 확인’, ‘댓글에 HTML 입력 → 글자로 표시’, ‘GitHub Actions 성공 화면’을 시연할 수 있습니다. 취약한 버전을 공개 배포해서 시연하지 않습니다.

시크릿 스캐너: https://github.com/gitleaks/gitleaks-action · MongoDB TTL: https://www.mongodb.com/docs/manual/core/index-ttl/

이메일 인증·비밀번호 재설정·CSP 세부 조정은 별도 확장 과제입니다.
