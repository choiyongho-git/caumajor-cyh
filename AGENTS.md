# AGENTS.md — CAU Major Pro (중앙대 복전·전과 학점계산기)

> 어떤 AI 도구(ChatGPT · Claude Code · Cursor · Codex · GitHub Copilot 등)가 이 저장소를 열어도
> 바로 구조·규칙·배포·검증 방법을 이해하고 이어서 작업할 수 있도록 정리한 인수인계 문서다.
> **작업 전에 이 파일을 끝까지 읽어라.** 실제 키·개인정보·개인 성적을 절대 코드/문서/커밋에 넣지 않는다.

## 0. 한눈에

| 항목 | 내용 |
|---|---|
| 서비스 | 중앙대학교 **복수전공(복전) · 전과** 전용 학점·졸업요건 계산기 (한국어, 모바일 390px 우선) |
| 라이브 | https://cau.choiyongho.kr (Vercel 기본 주소 caumajor-pro-cyh.vercel.app 도 동일 배포) |
| 저장소 | https://github.com/choiyongho-git/caumajor-cyh (기본 브랜치 `main`) |
| 스택 | 빌드 없는 정적 사이트(`index.html` 단일 파일, HTML/CSS/바닐라 JS 인라인) + 데이터(`data/cau-courses.json`) + 선택적 Vercel Serverless Function(`api/ai.js`, `api/lib/llm.js`) |
| 배포 | `git push origin main` → Vercel 자동 배포 (`vercel.json` 포함) |
| 검색 허용 | `robots.txt`: `User-agent: *` Allow + `Google-Extended` 허용 + Sitemap |
| 검증 | `node --check api/ai.js api/lib/llm.js`, `node --test tests/llm.test.js tests/ai-handler.test.js` |

## 1. 절대 규칙 (깨면 안 되는 것)

1. **키·개인정보 금지**: API 키는 서버(`api/*.js` 의 `process.env`)에서만 읽는다. 브라우저(`index.html`)·응답·로그·문서·Git 에 절대 노출하지 않는다.
   (예외: 하단 관리자 문의로 공개하기로 한 `cyh050404@naver.com` 1개만 노출 허용 — 다른 이메일·연락처는 금지.)
   공개 저장소이므로 **특정인의 개인 성적·이수 과목·재학 상태·학교·군 복무 등 개인정보를 하드코딩하지 않는다.** (예시 데이터도 일반적인 가상 데이터만)
2. **없는 숫자 창작 금지**: 공식 커트라인·합격자 평점·통계를 만들어 넣지 않는다.
   - 공식 발표(`kind:"official"` / `standard`)와 **수기 기반 추정**(`est`, 주황 배지 + 면책 문구 + 출처 링크)은 반드시 분리 표기.
   - 공식 자료가 없으면 "공식 컷 비공개"로 표시하고 단과대학 공지 링크만 안내.
   - 평점·학점 계산은 실제 입력값 기준으로만.
3. **무키 동작 100% 유지**: 외부 AI(LLM)는 선택 사항이다. `/api/ai` 에서 키가 없거나 실패·타임아웃이면 즉시 로컬 폴백(`provider:"local"`, `fallback:true`, `answer:null`)하고, 화면은 **내장 분석 엔진 결과를 즉시** 그대로 보여 준다. 네트워크 실패·지연으로 답변이 멈추거나 에러가 뜨면 안 된다.
4. **5개 탭 즉시 최신화**: 성적·과목·설정이 바뀌면 `compute()` 후 `renderAll()`/`refreshCalc()` 가 대시보드·합격진단·준비·전략·졸업요건·커트라인·✨ AI(이전 답변 재계산)까지 한 번에 갱신한다. 이 흐름을 깨지 않는다.
5. **중앙대 공식 규칙** (구현 위치와 함께 유지):
   - **평점 엔진**: 4.5 만점, 소수 **셋째 자리 버림**(`gpaInfo`: `Math.floor(s2*100 / Math.round(den*2)) / 100`), 백분위 `55 + 평균평점 × 10`. 과목 평점 맵 `GP`: A+ 4.5 · A 4.0 · B+ 3.5 · B 3.0 · C+ 2.5 · C 2.0 · D+ 1.5 · D 1.0 · F 0.0. P/NP 는 취득학점만 반영, 평점 제외.
   - **재수강**: C+ 이하 과목, 과목별 1회, 매 학기 기본 신청학점 범위 내. 재수강 성적 최고 **A(4.0)** (A+ 입력 시 자동 A, `state.retakeCap`). 기존·재수강 중 높은 성적만 인정(동일하면 기존), 낮은 성적은 졸업학점 계산 제외. 재학 중 총 횟수·학점 상한 규정 없음(2026 수강 및 학사안내 14·35.재수강, 학사운영규정 I 제20조).
   - **CAU세미나(1)·(2)**: 0학점 P/NP, 평점·졸업학점에 산입하지 않음(이수 여부만 체크). 과목명 입력 시 0학점·P로 자동 처리.
   - **교양 상한**: 교필·핵심·선택교양 합쳐 최대 45학점까지만 졸업학점 인정(초과분 감산).
   - **졸업학점**: 전 학과 132 / 창의ICT공과대학·소프트웨어대학 140 / 건축학전공 160 / 의과대학 265 / 약학대학 230 / 외국인 전담 120.
   - **졸업 평점**: 전 학년 평균평점 2.00 이상(컴퓨터공학부·소프트웨어학부 재학생 2.20 이상).
   - **복수전공 신청 자격**: 신입학 2학기 이상(편입 1학기 이상) 이수. 2026년 5월 신청부터 평균평점 2.00 제한 폐지, 차세대반도체학과는 3.00 이상. 의과·약학·적십자간호·건축학전공 등은 복전 신청 대상 제외.
   - **전과**: 2027학년도 전과(부) 모집요강(2026.12 공고) 반영 — 지원 자격 2학년 이상·평균평점 2.00 이상·해당 학년 수료 인정학점 80%·매년 1월 초 접수·재학 중 1회, 전형 학업성적 30% + 면접(지필·실기 포함) 70%, 공식 커트라인 비공개.
   - **취득학점 포기제도**(2026.9.16 신설, 학사운영규정 제20조의2) — 아래 4장 참조.
6. **용어 통일**: 공통교양은 UI·문서·AI 답변에서 **`교필`(공통교양)** 로 통일한다. 체크리스트 `⑤-2 교필(공통교양) 7과목 이수` (`GEN_COURSES` 7과목 + CAU세미나)와 `📘 교필 빠르게 담기` 칩을 유지.
7. **빌드 도구 없음**: `index.html` 단일 파일 그대로 배포. 번들러·프레임워크·외부 JS 파일로 쪼개지 말 것.

## 2. 디렉터리 / 아키텍처

```
cau-gpa/
├── index.html               # 전체 앱 (HTML+CSS+JS 인라인). 상태 localStorage 'cau-gpa.state.v1', 테마 'cau-gpa.theme'
├── data/
│   ├── cau-courses.json     # 중앙대 96개 학과 공식 과목 DB + 교필(공통교양) 기준 (meta·genEd·departments)
│   └── README.md            # DB 수집 출처·커버리지 정의·학과별 현황
├── api/
│   ├── ai.js                # GET/POST /api/ai — 외부 LLM 보조 (키 없으면 즉시 local 폴백)
│   └── lib/llm.js           # LLM 프로바이더 어댑터 (OpenAI·Gemini·Anthropic·OpenAI 호환 custom·local)
├── tests/
│   ├── llm.test.js          # 어댑터 단위 테스트 (Mock fetch)
│   ├── ai-handler.test.js   # /api/ai 핸들러 단위 테스트
│   └── abandon-combined.test.js  # 포기+재수강 4가지 시나리오·상호 배제 순수 로직 테스트 (index.html 원문 추출)
├── vercel.json              # functions: api/ai.js maxDuration 10 + 루트 캐시 헤더
├── README.md / robots.txt / sitemap.xml
└── CLAUDE.md / .env.example / .gitignore
```

### 데이터 `data/cau-courses.json` (2026-12-22 기준, 직접 집계)
- `meta`: 제목·생성일·설명·출처 목록. `genEd`: 교필(공통교양) 기준. `departments`: 96개 학과 배열.
- 학과 필드: `id, college, name, coverage, coverageNote, curriculumUrl, sourceUrls, variants, courses[]`.
- 과목 필드: `category`(전필/전선/전기), `credits`(숫자 또는 null), `gradeLevel`, `summary`, `code`, `variantNote`, `note`, `rawCategory`.
- **현재 통계(JSON 집계, 2026-12-24)**: 총 **3,112과목** — 전필 **653** / 전선 **2,169** / 전기 **290**. 수록 학과 96개 중 과목 보유 87개.
  커버리지 `full` **76** / `partial` **11** / `unavailable` **9**. 96/96 학과 `minCredits`(2026 기준 최소 이수학점) 수록.
  (`data/README.md` 상단 요약 일부가 이전 수치와 섞여 있을 수 있으니 **수치는 JSON·코드 기준**으로 확인.)
- 커버리지 정의: `full` = 전공필수 + 전공선택(또는 전공) 확인 / `partial` = 2026 수강 및 학사안내의 전공필수만 수록 / `unavailable` = 공개 공식 자료에서 자동 확인 못 함(`courses: []`, 안내 링크만).
- 교필 7과목(2026 기준): 글쓰기 · Communication in English · 앙트레프레너십시대의회계 · 창의와소통 · 컴퓨팅사고와인공지능리터러시(비공학) / AI시대문제해결을위한디자인사고(공학) · ACT · 한국사.

### 화면 구조 (`index.html`)
- **디자인(2026-12-26)**: 레이아웃·구조는 `71df325` 그대로 유지하고 색만 순수 검정/흰색 모노크롬(무채색 그레이)으로 교체 — 라이트 `--paper #F7F7F7 · --card #FFFFFF · --card2 #F2F2F2 · --ink #000000 · --muted #595959 · --line #E5E5E5 · --blue #000000 · --on-blue #FFFFFF`, 다크 `--paper #000000 · --card #111111 · --card2 #1A1A1A · --ink #FFFFFF · --muted #A3A3A3 · --line #2A2A2A · --blue #FFFFFF · --on-blue #000000`. `--green/--amber/--red/--purple` 도 무채색 명암으로만 구분한다. 상단바는 `.topbar`(sticky, `.brand .mark` + 테마 버튼), 서브 탭 5개는 상단 sticky `.subtabs > .subtab`. 히어로·하단 탭 바 없음.
- 상단 모드: **🎓 복수전공 ↔ 🔄 전과**. 서브 탭 5개: `📝 학점·성적(grades)` → `🎯 준비·전략(prep)` → `📚 졸업요건(grad)` → `📈 커트라인(cut)` → `✨ AI(ai)`. (`state.tab`, `data-act="set-tab"`)
- `학점·성적`: 최상단 3초 입력(`#q2gpa`, `#q2cr`) · `🧪 성적 시뮬레이션(가상)`(`#simTopCard`, `renderWhatIf()` · `whatIfBase()`/`whatIfState()`/`whatIfResultHTML()`/`whatIfCardHTML()`) · 대시보드(`#dashCard`) · 합격 진단(`#verdictCard`) · 설정(`#app`) · 상세 입력(OCR/PDF 캡처, 포탈 텍스트 붙여넣기, 학기별 간편입력, 과목별 추가). 가상 과목은 `state.whatIfCourses`에만 저장하고 `whatIfForecast(whatIf, base)`로 현재 평점(s2·den) 위에 얹어 예상 평점·백분위(`back`)·평점반영 학점(`den`)·취득학점(`earned`, P 포함·F 제외)을 계산하며, 재수강·포기 선택이 있으면 `abandonPlan().applied` 위에 얹는다. 과목 행에는 `data-act="whatif-add"`·`whatif-preset`·`whatif-del`·`whatif-clear`.
- `📚 학과별 필수 과목` 퀵 버튼(`#deptQuickBar .qdept`) → 모달 시트(`#deptModal`).
- `준비·전략`: `#wishCompareCard`(희망학과 최대 3개 비교) · `#prepCard`(① 합격에 필요한 평점 ② 필수 준비사항 ③ 복전 학점 플랜·합격 후 이수 과목 + 📚 학과 실제 과목 DB) · `#strategyCard`(1️⃣ 지원 타이밍 2️⃣ 재수강 필요량·ROI 3️⃣ 학년별 로드맵 4️⃣ 군 복무·복학 팁 + **🏳️ 취득학점 포기제도 시뮬레이션**).
- `졸업요건`: `#progCard`(달성률·10항목 체크리스트, 그중 `⑤-2 교필(공통교양) 7과목 이수`) · `#checkCard` · `#simCard`(목표 학점 시뮬레이터).
- `커트라인`: `#cutCard`(3년 추이·공식/수기 추정 구분·전과 모집 정보).
- `✨ AI`: `#aiChat` · 추천 질문 칩 7개(`AI_CHIPS`) · `#aiInput` · `#aiBadge`(내장 분석 / AI: 프로바이더 · 모델).
- 하단 고정(모든 탭 공통, 탭 패널 밖) — `#reviewCard` **⭐ 리뷰 & 피드백**(기본 접힘 `#rvFold`; 별점 1~5·닉네임(기본 익명)·300자 리뷰 → **공용 DB(Upstash Redis · `api/reviews.js`, 키 `reviews:cau`)**, 최신순 목록·본인 리뷰 삭제, `작성한 리뷰는 모든 방문자에게 함께 보여요.` 안내·배지 `모두와 공유`, `메일로 보내기`(`#rvMail`)는 클릭 시에만 `mailto:` 조합 — 제목 `[CAU Major Pro 리뷰]`). **리뷰가 3개 미만이면 평균 별점·개수(`#rvAvg`)를 숨기고 `소중한 피드백을 기다리고 있어요.` 문구 + 등록된 리뷰 목록만, 3개 이상일 때만 평균·개수 노출.** `#adminContact` **관리자 문의** (`관리자 문의` 라벨 + `이메일 복사`/`메일 보내기` 두 버튼만 — HTML·초기 화면에 이메일 평문 금지, 버튼 클릭 시에만 `['cyh050404', 'naver.com'].join('@')` 조합, 복사 토스트 `복사했어요`).
  - 공용 DB: `GET/POST/DELETE /api/reviews`, `GET` 응답 `{ id, rating, nickname, project, text, createdAt }` 만(deleteToken·ipHash 비노출), 내 리뷰의 deleteToken 은 `localStorage['caumajor-review-tokens-v1']` 에만 저장해 삭제 버튼이 내 리뷰에만 보임. env 없을 때(`mode:'local'`)만 `localStorage['caumajor-reviews-v1']` 폴백.

### OCR 파이프라인 (`해당 함수: preprocessForOcr / ocrImageCanvas / handleCaptureFile`)
- 이미지: **3배 업스케일**(최대 4800px) + 그레이스케일(`gray`) → Tesseract.js(`kor+eng`, PSM **6**) 1차 → 결과 0건이면 흑백(`bw`) + PSM **4** 2차 재시도.
- PDF: `pdfjs-dist` 로 텍스트 추출. HEIC/HEIF: 변환 경로 지원.
- 인식 즉시 자동 반영(별도 확인 버튼 없음) + `인식된 과목 수정 카드` + `↩ 되돌리기`.
- 실패·저품질 시 폴백 4버튼: **🔄 다시 인식 / ✏️ 직접 입력으로 옮기기(또는 인식된 글자로 직접 수정) / 📋 인식된 글자 복사 / ✏️ 과목별 추가**.
- 외부 라이브러리는 jsDelivr CDN 로드(무료·클라이언트 처리, 성적 데이터는 서버로 전송하지 않음).

## 3. 환경변수 (현재 서버 필수 환경변수 없음)

이 사이트는 **현재 정적 사이트만으로 100% 동작**하며 서버 필수 환경변수는 없다. 아래는 선택 확장용이다. 값은 절대 커밋하지 않는다(`.env.local` 은 ignore).

| 변수 | 필수 | 사용처 | 용도 |
|---|---|---|---|
| `AI_PROVIDER` | 선택 | api/lib/llm.js (ai.js) | `auto`(기본) / `openai` / `gemini` / `anthropic` / `custom` / `local` |
| `AI_MODEL` | 선택 | llm.js | 모델명 오버라이드(미설정 시 기본값) |
| `AI_BASE_URL` | 선택(custom만) | llm.js | OpenAI 호환 엔드포인트 기준 URL (예: `https://openrouter.ai/api/v1`) |
| `AI_API_KEY` | 선택(custom만) | llm.js | custom 용 키(없으면 `OPENAI_API_KEY` 대체) |
| `OPENAI_API_KEY` | 선택 | llm.js | OpenAI 키 |
| `GEMINI_API_KEY` | 선택 | llm.js | Google Gemini 키 |
| `ANTHROPIC_API_KEY` | 선택 | llm.js | Anthropic Claude 키 |
| `AI_TIMEOUT_MS` | 선택 | llm.js | LLM 타임아웃 ms (기본 8000, 100~9000 보정) |
| `KV_REST_API_URL` | 선택(리뷰 공유) | api/reviews.js | Upstash Redis REST URL — Vercel Upstash 연동(`yongho-reviews-db`)이 자동 주입 |
| `KV_REST_API_TOKEN` | 선택(리뷰 공유) | api/reviews.js | Upstash Redis REST 토큰(서버에서만). 없으면 `mode:'local'` 폴백 |
| `NOTIFY_WEBHOOK_URL` | 선택 | api/reviews.js | 새 리뷰를 JSON으로 POST할 웹훅 |
| `RESEND_API_KEY` | 선택 | api/reviews.js | 새 리뷰를 `NOTIFY_TO_EMAIL`(기본 `cyh050404@naver.com`)로 메일 발송(Resend) |
| `NOTIFY_TO_EMAIL` / `NOTIFY_FROM_EMAIL` | 선택 | api/reviews.js | 알림 메일 수신/발신 주소 |

### `/api/reviews` 계약
- `GET /api/reviews` → `{ ok:true, mode:'shared', site, count, reviews:[ { id, rating, nickname, project, text, createdAt } ] }` 최신순 최대 200개(deleteToken·ipHash 절대 미포함). env 없으면 `{ ok:true, mode:'local', site, count:0, reviews:[] }`.
- `POST /api/reviews` body `{ rating(1~5 정수), text(1~300자), nickname?(기본 익명, 20자), project? }` → `201 { ok:true, mode:'shared', review, deleteToken }`(deleteToken은 만든 사람에게 1회만). IP 해시 기준 10초에 1개·1시간에 10개 제한(`429 rate_limited` + `retryAfter`).
- `DELETE /api/reviews?id=<id>` + 헤더 `X-Delete-Token` → 토큰 일치 시에만 삭제(`403 invalid_token`, `404 not_found`).
- 알림 훅(선택·실패해도 저장·응답 영향 없음): `NOTIFY_WEBHOOK_URL` 또는 `RESEND_API_KEY`.

### `/api/ai` 계약
- `GET /api/ai` → `{ ok:true, configured:boolean, provider, model|null, fallback:!configured }` (키·URL 미노출). 프런트는 ✨ AI 탭을 열 때 1회 호출해 배지(`내장 분석` / `AI: OpenAI · gpt-4o-mini`)를 결정한다.
- `POST /api/ai` body `{ question, context, history }`
  - 입력 제한: `question` 500자, 히스토리 최근 6개·각 400자, `context`는 재귀 정리 후 6,000자 상한(프롬프트 폭탄 방지).
  - 키 없음/실패/타임아웃: HTTP 200 `{ ok:true, engine:'local', provider:'local', model:null, fallback:true, answer:null }` (에러 원문 없음).
  - 성공: `{ ok:true, engine:'llm', provider, model, fallback:false, answer }`.
- 프런트 동작: 질문 즉시 **내장 분석 엔진(`aiAnswer`) 결과를 표시** → 외부 AI가 설정돼 있으면 백그라운드로 `POST /api/ai` 호출 → 성공 시 답변을 부드럽게 교체하고 메시지에 `AI: 프로바이더 · 모델` 배지, 실패/미설정 시 `내장 분석` 유지. 로컬 답변 재계산(`renderAI`)은 remote 답변을 덮어쓰지 않는다.

## 4. 🏳️ 취득학점 포기제도 시뮬레이션 (2026.9.16 신설 · 학사운영규정 제20조의2)

**공식 규정(반드시 이대로 유지)** — 출처: 중앙대 인문대·경영경제대·체육대·예술대 2026-2 취득학점 포기제도 시행 안내, 중대신문(2026-10-06, 2026-11-02).
- **대상**: 정규학기 **7회(편입생 3회) 이상** 등록한 학부 재학생. 약학대학 **11회 이상**. **휴학생·수료생·학사학위취득유예생·의과대학·적십자간호대학 불가**.
- **한도**: 재학 중 **1회, 최대 6학점 이하**. **3+3 분할 신청 불가**, 신청 기간 종료 후 **철회·복구 불가**.
- **성적 처리**: 포기 과목은 **평균평점·졸업학점 계산에서 제외**, 성적증명서에 **과목명은 남고 학점·성적란에 `W` 표기**. **석차·학사경고·장학 이력은 유지**. 포기한 과목은 **재수강 불가**.
- **포기 불가(자동 제외)** — *공식 규정상 불가이며, 시뮬레이터에서는 예상 선택을 허용하되 `⚠ 규정상 불가(사유)` 로 표시한다*: 공통교양(**교필** — 글쓰기, Communication in English, 창의와소통, 컴퓨팅사고와AI리터러시, AI시대문제해결을위한디자인사고, 한국사, ACT, 앙트레프레너십시대의회계 등), **전공기초·전공필수**(졸업요건 초과 이수분은 소속 대학 승인 후 이수구분 변경 시 예외 가능), 교직과목, **A+·P·F** 취득 과목, **재수강 과목**(재수강 중 포함), 신청 시점 이수 중 과목, **CAU세미나**, 학문단위별 졸업 필수 이수 과목.
- **포기 가능 예시**: 핵심교양(영역별 1과목 최소 충족 유지), 선택교양(24학번+ 2학점 최소 충족 유지), 전공선택(졸업필수 지정 제외), 자유선택, 타대학 학점교류(불가 과목 제외).

**구현 위치** (`index.html`, `=== 🏳️ 취득학점 포기제도` 섹션)
- `abandonResolveSelection(rows, rawAb, rawRt, maxCr)` — 순수 선택 검증. `state.abandonSel`(포기 계획(예상) 과목 id 배열, **모든 수강 과목 선택 가능 · 6학점 초과도 막지 않고 `overCap` 플래그로 경고**)과 `state.abandonRetakeSel`(재수강 시뮬레이션 과목 id 배열, C+ 이하·`_inc`·이미 재수강 표시/채택된 과목 제외)을 검증한다. **같은 과목은 양쪽 동시 선택 불가**(제20조의2 ③·④) — 양쪽에 있으면 포기에서 제외(재수강 우선). 규정상 포기 불가(`ok:false`) 과목은 `ineligible: [id...]` 로 표시(선택은 허용, UI 에서 `⚠ 규정상 불가(사유)` 경고).
- `abandonCombineScenarios(before, rawEarned, rawLib, libMax, rem, retake)` — 순수 4가지 시나리오 계산(현재 / 포기만 / 재수강만 / 동시 적용). 평점은 `Math.floor((s2*100)/Math.round(den*2))/100`(셋째 자리 버림), 재수강은 C+ 이하 과목을 **목표 성적**(기본 A(4.0), `state.retakeTargetGrade`로 B+(3.5)·B0(3.0) 선택)으로 재수강 가정(den 유지, F→이수학점 취득 반영), 취득학점·졸업 인정학점(교양 45 상한) 재계산. 순수 함수들은 `tests/abandon-combined.test.js` 에서 `index.html` 원문을 추출해 단위 테스트한다.
- `abandonRecommend(pl)` — `추천 조합` 버튼용: 포기 가능 과목을 낮은 성적 순으로 최대 6학점 + 겹치지 않는 C+ 이하 과목을 재수강 후보로 선택.
- `abandonPlan(ovAb?, ovRt?)` — 대상 자격 계산: `completedSemesters()` + `state.status==='active'?1:0` 를 등록 횟수(`regSem`)로 보고 `semNeed`(기본 7, 약학 11)와 비교. 의과·적십자간호(`med_med`, `nur_nur`), 휴학(`leave`), 1회 한도 사용(`state.abandonUsed`)도 불가 사유에 포함.
  과목별 행 필드: 포기 판정(`ok`, `code`, `label`, `short`, `why`) 순서는 CAU세미나 → 0학점 → A+·P·NP·F → 재수강(같은 과목명 그룹에 `retake` 포함) → 전공필수·전공기초 → 교양(공통교양 이름·`GEN_COURSES` 매칭 시 `교필 불가`, 그 외 핵심·선택교양은 가능) → 교직과목 → 전공선택 → 자유선택 → 기타. `ok` 는 공식 규정상 판정이며, 시뮬레이터에서는 `ok:false` 과목도 포기 계획(예상)으로 선택 가능하고 `⚠ 규정상 불가(why)` 로 표시한다. 재수강 판정(`canRetake`, `retakeWhy`)은 C+ 이하(`_pts<=2.5`)·`_inc`·`!c.retake`·0학점/CAU세미나 제외. 반환값에 `sim:{cur, onlyAb, onlyRt, both}`(각 `gpa, den, earned, gradCredit, delta`), `after`(=onlyAb, 기존 호환), `retakeIds/retakeRows`, `overCap`, `ineligibleIds/ineligibleRows` 포함.
- `abandonCardHTML(pl)` / `abandonFoldHTML()` — `🎯 준비·전략` 탭의 재수강 ROI 카드 바로 다음에 접이식(`details.strat-fold.aban-fold`, `state.abandonOpen`, 기본 닫힘)으로 **미니멀하게** 표시.
  구성: 한 줄 상태(미리 보기면 `정규학기 N/7회 · 재수강은 지금 가능` / 충족이면 `신청 가능`) → **4칸 요약** `현재 / 포기만 / 재수강만 / 동시 적용`(평점 2자리 + Δ + `N학점`, 목표 커트라인 도달 시 ✓·초록) → 취득·졸업인정 학점 한 줄 → 6학점 초과·규정상 불가 과목 선택 시 `⚠` 경고 박스 → `추천 조합` / `초기화` 버튼 → **수강 과목 전체** 목록(제외 접이식 없음)에서 과목별 `[재수강]` `[포기]` 토글 pill(`재수강`은 C+ 이하만 가능하고 불가 사유는 `C+ 이하만`·`P/NP 불가`·`재수강 중` 등으로 비활성, `포기`는 모든 수강 과목 선택 가능하며 규정상 불가는 선택 시 `⚠ 규정상 불가(사유)` · 6학점 초과는 `⚠ 규정상 최대 6학점 초과` 경고; 같은 과목은 `재수강 선택`/`포기 선택`으로 상호 배타) → `규정 보기` 접이식(전체 조항 + `이미 사용했어요` 체크 `#abandonUsed`).
- 이벤트: 클릭 `[data-act="abandon-fold"]`(접기/펼치기), `"aban-abandon"` / `"aban-retake"`(pill 토글, `data-id`), `"aban-recommend"`, `"abandon-clear"`(포기·재수강 모두 초기화); 변경 `#abandonUsed`.
- `✨ AI` 내장 엔진: `aiAnswer()` 의 `abandon` 의도에서 `ap` 를 답하고, 질문에 `재수강` 이 함께 있으면 4가지 시나리오(현재/포기만/재수강만/동시 적용)와 취득·졸업인정 학점, 같은 과목 상호 배제(제20조의2 ③ 2호·Q9·④)를 답한다(선택이 없으면 추천 조합 기준으로 계산). 추천 질문 칩에 `학점포기+재수강 같이 하면?` 추가. 외부 LLM 시스템 프롬프트(`api/ai.js`)와 요청 컨텍스트(`creditAbandon.combinedSummary`·`retakeSelected`·`combinedRule`)에도 동일 규정이 들어 있다.
- `state`: `abandonSel: []`, `abandonRetakeSel: []`, `retakeTargetGrade: 'A'`, `abandonOpen: false`, `abandonUsed: false` (`defaultState`·`loadState`·`importJsonFile` 에서 정리).

### 🔁 재수강 과목 직접 선택 (2️⃣/4️⃣ 재수강 필요량 · 실시간 학점 반영)
- **단일 진실 원천**: `state.abandonRetakeSel`(과목 id 배열) + `state.retakeTargetGrade`(`'A'|'B+'|'B'`, B0는 내부 `'B'`). 재수강 카드·🏳️ 취득학점 포기·재수강 계산 카드·✨ AI 탭이 모두 같은 상태를 읽어 자동 동기화된다.
- `RETAKE_TARGETS` / `retakeTargetKey(v)` / `retakeTargetInfo(v)` / `retakeTargetShort(v)` — 목표 성적 표(A 4.0·pts2 8, B+ 3.5·7, B0 3.0·6). 규정상 최고는 A(4.0)이며 B+/B0는 사용자가 가정을 낮춰 보는 시뮬레이션.
- `retakeSimCalc(cur, sel, target)` — 순수 함수(테스트 추출 대상). 현재 `{gpa,s2,den,earned,lib,libMax,gradCredit}` + 선택 `{pts,credits,earned,isLib}[]` + `{pts2}` → `cur/after{gpa,delta,earned,gradCredit,den}`. 평점은 `gpaFloorOf`와 같은 셋째 자리 버림, F→이수학점 취득, 교양 45학점 상한 재계산(den 유지).
- `retakeSimLive(cutGpa)` — `derived` + **`abandonPlan()` 단일 진실 원천**(해결된 포기 `selIds`·재수강 `retakeIds`·`sim` 4시나리오)을 그대로 사용한 통합 실시간 예상치: 선택 상태에 따라 `after` = 포기만/재수강만/동시 적용, `abActive/rtActive, abCount/abTotalCr/abRows, count/totalCr/rows(재수강), usedCr, overCap, ineligibleRows, target, hit/gap` 반환. `simKindOf(sim)`·`simSelSummary(sim)`·`retakeSimLineText(sim, cutGpa)` 가 포기만/재수강만/둘 다에 맞는 라벨(🏳️/🔁/🏳️🔁)과 6학점 초과·규정상 불가 경고를 붙인다. `retakeAbandonedSet()`은 포기 선택된 id 집합.
- `retakePlan(m)` 은 후보에 `id` 포함·`x.retake`(이미 재수강 중) 제외, 누적표/가정표도 목표 성적 기준으로 계산.
- `retakeCardHTML(pl, opts)` 상단: 목표 성적 pill(`data-act="retake-target"`) → 실시간 스트립(`현재 → 포기·재수강 반영 후` 평점+Δ·목표 도달/부족·취득학점·졸업인정학점) → `C+ 이하 전부`(`retake-all`)/`선택 해제`(`retake-none`, 포기·재수강 모두 해제) → **수강 과목 전체** 목록(재수강 후보 C+ 이하 먼저, `그 외 들은 과목 전체` 구분선 아래 나머지)에서 과목별 `[재수강]`·`[포기]` pill(`aban-retake`/`aban-abandon`, `planPillPairHTML` 공용) 토글. 기존 자동 ROI·가정표·규정은 `details.rc-auto-fold`(자동 ROI·가정표 보기)로 접힘.
- `courseHTML(c, pl)` — 📝 학점·성적 탭의 모든 수강 과목 행에 인라인 `계획(예상) [재수강] [포기]` 줄(`.c-plan`)을 추가(CAU세미나는 생략). 같은 `planPillPairHTML` 사용. 실제 기록 `retake` 토글 버튼은 `실제 재수강`(노란색)으로 라벨을 분리해 계획(예상) pill(파란색)과 구분한다.
- 실시간 반영처(모두 "예상"으로 명시, 실제 입력 성적·학점은 그대로): `dashSimHTML()`(대시보드 `.dash-sim`), `keyStratHTML` 히어로 `재수강 반영` 줄·`지금 할 일`, `renderPrep` ① `.prep-sim`, `renderVerdict` `.vh-sim`, `renderProg`/`renderProgTransfer` 총 졸업학점 보조줄, `courseHTML` 과목행 `.c-retake.plan`·`.c-note.plan`, 재수강 `<summary>` 헤더(`선택 N과목 → 3.44 (+0.59) ✓ 도달`). `toggleRetake()`(실제 재수강 표시) 시 해당 과목을 계획 선택에서 제거.
- `✨ AI`: `aiAnswer()` `retake` 의도에서 선택 과목 목록·예상 평점·취득/졸업인정학점·목표 도달 여부를 답하고, `aiRemoteContext` 에 `retakeSim` 추가(`api/ai.js` 시스템 프롬프트에도 목표 성적·시뮬레이션 명시).

## 5. AI 모델 갈아끼우기 (Vercel 환경변수만으로 1분)

**원리**: `api/lib/llm.js` 가 `AI_PROVIDER` 와 키 존재 여부로 프로바이더를 선택한다. 키가 없거나 실패하면 `local` 폴백이며 프런트의 내장 분석 결과가 그대로 유지된다. `auto` 순서는 Gemini → OpenAI → Anthropic → custom.

| 하고 싶은 것 | Vercel 환경변수에 넣을 것 | 비고 |
|---|---|---|
| 기본(내장 분석만) | 아무것도 안 넣음 (또는 `AI_PROVIDER=local`) | 네트워크 호출 없이 즉시 답변 |
| OpenAI | `AI_PROVIDER=openai`, `OPENAI_API_KEY=<키>`, (선택) `AI_MODEL=gpt-4o-mini` | |
| Google Gemini | `AI_PROVIDER=gemini`, `GEMINI_API_KEY=<키>`, (선택) `AI_MODEL=gemini-2.5-flash` | |
| Anthropic Claude | `AI_PROVIDER=anthropic`, `ANTHROPIC_API_KEY=<키>`, (선택) `AI_MODEL=claude-3-5-haiku-latest` | |
| OpenAI 호환 API | `AI_PROVIDER=custom`, `AI_BASE_URL=https://.../v1`, `AI_API_KEY=<키>`, `AI_MODEL=<모델>` | `/chat/completions` 자동 보정 |
| 자동 선택 | `AI_PROVIDER=auto` 또는 생략 | 키 있는 첫 프로바이더, 없으면 local |

**적용**: Vercel → Project Settings → Environment Variables 저장 → **Deployments → Redeploy**. 환경변수 변경은 새 배포부터 반영.
**확인**: `curl -s https://cau.choiyongho.kr/api/ai` → `configured:true, provider:"openai"` 등. 화면 ✨ AI 탭 배지가 `AI: OpenAI · gpt-4o-mini` 로 바뀌고, 질문 시 잠시 후 답변이 교체됨.

## 6. 수정·검증 체크리스트

1. 문법: `node --check api/ai.js api/lib/llm.js api/reviews.js` + `index.html` 인라인 `<script>` 본문 `node --check`.
2. 단위 테스트: `node --test tests/*.test.js` (또는 `tests/llm.test.js tests/ai-handler.test.js tests/reviews-handler.test.js tests/abandon-combined.test.js tests/liberal-whatif.test.js tests/ocr-everytime.test.js tests/caumajor-db-audit.test.js tests/gpa-simulator.test.js` — 후자는 🧪 성적 시뮬레이션 계산·정적 회귀) (프로바이더 4종 성공·선택·타임아웃·HTTP 오류·무키 폴백·입력 길이 제한·키 비노출 + 리뷰 GET/POST/DELETE·검증·속도제한·알림 훅 + 포기+재수강 동시 시뮬레이션 4가지 시나리오/상호 배제/6학점 상한).
3. UI (390px 모바일 뷰, 콘솔 에러 0):
   - 5개 탭 전환·3초 입력 시 즉시 갱신, OCR/포탈 파서는 변경 시 회귀 확인.
   - 🎯 준비·전략: 재수강 ROI 카드 + 🏳️ 취득학점 포기제도 접이식. 2학년(등록 3회)이면 경고 문구, 4학년 1학기 재학(등록 7회)이면 신청 자격 충족. 과목 선택 6학점 초과 시 `⚠ 규정상 최대 6학점 초과` 경고(차단하지 않고 예상치만 반영), 평점 변화(셋째 자리 버림) 검산, 규정상 불가 과목(교필/전필·전기/A+·P·N/P·F/재수강/CAU세미나)도 [포기] 선택 가능 + `⚠ 규정상 불가(사유)` 경고 태그 표시.
   - ✨ AI: 추천 질문 7개, `학점포기` 질문 시 규정·과목 판정, 키 없을 때 배지 `내장 분석` + 에러·지연 없음.
4. 비밀값·개인정보 검사: `git diff --cached` 에 키·실명·학번·개인 성적 0건.
5. 배포: `git push origin main` → Vercel 자동 배포. 라이브:
   - `curl -s -o /dev/null -w "%{http_code}" https://caumajor-pro-cyh.vercel.app` → 200
   - `curl -s https://cau.choiyongho.kr/api/ai` → 200, `ok:true`
   - `curl -s -X POST https://cau.choiyongho.kr/api/ai -H 'Content-Type: application/json' -d '{"question":"지금 평점으로 1지망 가능할까?"}'` → 200, `provider:"local"`, `fallback:true`, `answer:null` (키 없을 때)
   - 화면에서 ✨ AI 탭 열고 질문 1회 → 내장 분석 답변 정상, 콘솔 에러 0.

## 7. 자주 하는 실수 방지

- ❌ 공식 커트라인이 없는 학과에 숫자 넣기, 수기 추정을 공식처럼 표시. → `공식 컷 비공개` / `수기 기반 추정` 분리·면책·출처 유지.
- ❌ 개인 성적·이름·학번·특정 과목 언급을 코드/문서/예시에 넣기. → 일반 가상 예시만.
- ❌ LLM 실패 시 에러 표시·답변 중단, 또는 내장 분석 결과를 늦게 띄우기. → 내장 분석은 즉시, 외부 AI는 백그라운드 교체·실패 시 조용히 유지.
- ❌ 키를 `index.html`·응답·로그에 노출. → 서버 `process.env`, 응답은 `provider/model/fallback` 만.
- ❌ 취득학점 포기 규정을 임의로 완화해 **공식 규정인 것처럼** 안내(6학점 초과 허용, A+/P/F·교필·전필 허용, 7학기 미만 허용, 재수강 가능으로 안내). → 4장 규정 그대로. 단, **예상 시뮬레이션에서 모든 수강 과목을 선택해 보는 것**은 허용하되 반드시 `⚠ 규정상 불가(사유)` · `⚠ 규정상 최대 6학점 초과` 로 표시하고 실제 신청은 불가임을 함께 표기한다.
- ❌ `index.html` 에서 `GEN_COURSES`(교필 7과목) 용어/기준을 `교양필수` 등으로 되돌리기. → **교필(공통교양)** 통일.
- ❌ OCR 3배 업스케일·PSM 6·2차 PSM 4·폴백 4버튼 제거, 5개 탭 최신화(`compute→renderAll/refreshCalc`) 누락.
- ❌ 거대 데이터(3,112과목)를 브라우저 메모리 외 다른 곳에 중복 하드코딩.

## 8. 향후 확장 방향 (로드맵 메모)

현재 구현은 **중앙대학교 학부 복수전공·전과**가 대상이다. 확장 시에는 규칙·데이터를 "학교/과정별 팩"으로 분리해 같은 UI 엔진을 재사용하는 방향을 권장한다.
- **편입학 확장**: 편입 전형요강(지원 자격·학점 인정·전적대 학점 환산·결과 커트라인)을 별도 규칙 팩으로 추가하고, 현재 편입생 3회 규칙처럼 과정별 예외를 데이터화.
- **대학원 확장**: 대학원 입학·전공 이수요건(선수과목·학점·논문/졸업시험)은 학부와 규칙 구조가 다르므로 `mode` 축을 복전/전과/편입/대학원으로 일반화하고, 커트라인·과목 DB 스키마를 공통 인터페이스로 유지.
- 공통 원칙은 동일: 공식 자료만 수록, 공식/추정 구분, 없는 숫자 창작 금지, 무료·클라이언트 우선, 외부 AI는 선택적 가속.
