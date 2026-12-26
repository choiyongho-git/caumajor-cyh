# CAU Major Pro — 야간 전수 감사 로그 (2026-12-24)

> **작업 기준 브랜치**: `nightly-audit` → `main` 머지 · **라이브**: https://cau.choiyongho.kr
> **브랜치 refs / 커밋 SHA**
> - `origin/nightly-audit` = `d701b6c` (감사·구현 `0695425` + 모바일 sticky 보정 `d701b6c`)
> - `origin/main` = `611afcb` (nightly-audit 머지 커밋 · **Vercel 배포·라이브 검증 완료**)
> - 이전 기록: 1차 머지 `f0c5f0a`(라이브 검증), 문서 갱신 `baafc12` · 이 문서의 마지막 갱신은 문서 전용 후속 커밋(코드 변경 없음)이라 검증 대상은 위 `611afcb` 기준.

---

## ☀️ Morning Summary (아침에 가장 먼저 볼 것)

### ✅ 수정 완료 목록
- **라이브 검증 완료(2026-12-24)**: `main` 머지·배포 후 https://cau.choiyongho.kr 를 375/390/430px Playwright로 전수 확인 — 5개 탭+새 패널 오버플로 0, 콘솔 에러 0, `/api/reviews` `count:0`, `/api/ai` local 폴백 정상.
- **3,112과목 DB 통합**: `data/cau-courses.json`(96/96 학과 · 전필 653 / 전선 2,169 / 전기 290 · full 76 / partial 11 / unavailable 9 · 96/96 `minCredits` 2026 기준)을 작업 트리에서 그대로 커밋·배포.
- **`📚 학과별 필수 과목` 퀵 버튼 신설**: 모든 탭 상단(모드 탭·서브탭 바로 아래)에 크게 노출 → 전용 모달 패널.
  - 96개 학과 **공백·대소문자 무시 검색**(학과명·단과대학명·학과 id), **최소 이수학점 기준표 8칸**(총 졸업 · 교필 최소 · 최소전공 · 전필 · 전선 · 전기 · 심화 · 복전 기준), 공개 안 된 값은 `—`, `2026 기준 · 참고용, 최종 확인은 학과 사무실·포털` + 공식 출처 링크 2종.
  - **과목 목록**: 교필 8과목(7과목 14학점, 공학/비공학 택1) + 학과 전필/전선/전기, 필터 필 5개(전체/교필/전필/전선/전기), 공백·대소문자 무시 즉시 검색, 원클릭 `↺ 초기화`, 결과 없음 빈 상태 + 초기화 버튼, `partial`/`unavailable` 정직 배지 + `coverageNote` + 공식 교과과정 링크.
  - 내 성적표와 자동 대조해 아는 과목은 `✓ 이수함` 배지(기존 `deptRowHTML` 재사용).
- **biz_gfin 정렬**: `MAJORS`의 글로벌금융전공 전공기초 `base` 12 → **18학점**(2026 공식 기준, `mainReqMin 39`, `noDouble`라 참고용). 감사 로그에 근거 기록.
- **SEO·공유**: canonical/og:url/og:image/twitter 카드 → `https://cau.choiyongho.kr`, `og-image.png`(1200×630) 신규, JSON-LD `WebSite`+`WebApplication`, `favicon.svg`·`favicon-32.png`·`apple-touch-icon.png`(180×180)·`icon-192.png` 신규, h1 1개, robots/sitemap 도메인 통일.
- **보안·캐시 헤더(`vercel.json`)**: `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `X-Frame-Options` + `/data/*` 1시간 캐시(stale-while-revalidate) + 정적 에셋 캐시.
- **모바일(375/390/430)**: 5개 탭 + 새 패널 전부 페이지 가로 오버플로 0, 모달 내부 가로 오버플로 0. 스크롤 시 상단바(54px)와 sticky 서브탭(54px) 겹침 0. 주요 터치 타깃 44px 이상(서브탭·모드 탭·테마 버튼·모달 필 버튼/검색창/닫기·퀵 버튼·`.btn-soft/.btn-ghost`·관리자 문의 버튼 등).
- **접근성**: `:focus-visible` 링, `prefers-reduced-motion`, 모달 `role="dialog" aria-modal="true"`, 열면 검색창 포커스·Esc 닫기·Tab 포커스 트랩·배경 스크롤 잠금·닫으면 이전 포커스 복귀, `aria-pressed`/`aria-expanded`.
- **색 대비 개선(라이트)**: `--blue #3182F6→#2370E8`(흰 글자 대비 3.71→4.61:1), `--green #0B8F68→#087A5B`(4.84:1), `--red #F04452→#CF2B39`(4.54:1), `--muted #6B7684→#5E6977`(종이 배경 4.19→5.06:1). 다크 모드는 기존 값 유지(6:1 전후).
- **에러/빈 상태**: 과목 DB 로딩 실패 시 안내+`다시 불러오기`(기존 학과 박스·빠르게 담기·새 패널 모두), 로드 실패 후 재시도 시 학과 기본 선택(복수전공 학과)까지 복구 확인.
- **CSS 토큰 정리**: 라운드/파랑 위 흰색/스크림 토큰(`--r-xs~--r-xl`, `--r-pill`, `--on-blue`, `--scrim`) 추가 후 새 패널 전반에 적용.
- **단위 테스트**: `tests/caumajor-db-audit.test.js` 신규(DB 통계·minCredits·교필·MAJORS 동기화·공백/대소문자 무시 검색/필터·`mcText`·SEO/에셋/헤더/접근성 정적 검증). 전체 **94개 테스트 통과**.
- **문서**: README/AGENTS/CLAUDE의 옛 수치(1,772과목)와 옛 도메인(caumajor-pro-cyh.vercel.app)을 현재 값으로 갱신.

### ⏸️ 보류·실패 목록
- **`MAJORS` 인라인 배열 분리**: 96개 학과 메타(약 120줄)를 `data/cau-courses.json`으로 옮기는 리팩터는 계산 로직(`MAJOR_BY_ID`, 졸업학점·전공기초·복전 기준)과 강하게 얽혀 있어 **보류(리스크 사유)**. 기존 동작 100% 유지 위해 손대지 않았고, DB와 id 1:1 일치는 테스트로 고정.
- **`sw_ai`(base 3 vs 15)·`biz_man`(12 vs 14) 전공기초 차이**: 이번 지시 대상은 `biz_gfin`뿐이라 계산 로직을 건드리지 않고 유지. (공식 2026 수강 및 학사안내 기준 `minCredits.mainBase`는 각 15·14 — 아침에 확인 후 정렬 권장.)
- **`icon-192.png` PWA manifest 미추가**: 아이콘 파일은 추가·링크했지만 `manifest.webmanifest`는 이번 범위 밖이라 미작성.
- **외부 `/api/ai` LLM 실답변**: 서버 키 미설정(무키 local 폴백) 상태 — 라이브에서 `provider:"local", fallback:true` 확인. 실 LLM 품질 검증은 키 설정 후 가능.
- **로컬 서버 404 콘솔 2건**: python 정적 서버에는 `/api/*`가 없어 로컬 검증에서만 404가 찍힘. **라이브에서는 `/api/reviews` 200·`count:0`, `/api/ai` 200 확인.** (로컬 콘솔 오류 아님.)
- **`index.html` 단일 파일 아키텍처 유지**: 빌드 도구 없음 원칙에 따라 분리하지 않음(AGENTS.md §1.7).

### 🔍 아침에 직접 확인해야 할 사항
1. **도메인**: `https://cau.choiyongho.kr` 가 이번 배포를 바로 서빙하는지 확인(아래 라이브 검증 결과 참고). Vercel 기본 주소 `caumajor-pro-cyh.vercel.app`도 동일 배포.
2. **배포 반영**: Vercel 대시보드에서 `main` 최신 커밋이 `Ready`인지, `og-image.png`·`apple-touch-icon.png`·`favicon.svg`가 200인지 확인.
3. **최신 전공 데이터 검수**: `minCredits`는 2026 수강 및 학사안내·2026 다전공 이수기준표 기준. `partial` 11개 학과(예: 일본어문학전공)는 전공필수만, `unavailable` 9개 학과(예: 건설시스템공학전공)는 과목 미수록 — 학과 홈페이지 개편 시 보강 필요. 특히 `sw_ai`·`biz_man` 전공기초 차이, `etc_semi`·`etc_inno*` 총 졸업학점 `—`(공개 자료 없음) 확인.
4. **카카오톡/트위터 공유 미리보기**: 새 `og-image.png` 캐시 갱신(카카오 디벨로퍼 도구 등) 1회 필요할 수 있음.

---

## 0. 브랜치 · 커밋 기록

| 항목 | ref | SHA |
|---|---|---|
| 야간 작업 브랜치 | `origin/nightly-audit` | `d701b6c` (`0695425` → sticky 보정) |
| 배포 브랜치 | `origin/main` | `611afcb` (f0c5f0a → baafc12 → 611afcb) |
| 기준 HEAD | `main` (시작 시점) | `108f791` |
| 산출물(코드) | `nightly-audit` | `index.html` · `data/cau-courses.json` · `vercel.json` · `robots.txt` · `sitemap.xml` · `favicon.svg` · `favicon-32.png` · `icon-192.png` · `apple-touch-icon.png` · `og-image.png` · `tests/caumajor-db-audit.test.js` |
| 스크린샷(비커밋) | `/workspace/screenshots/caumajor-audit/` | `live_375/390/430_home.png`, `live_*_dept_panel(_dark).png`, `live_390_dept_panel_default(_dark).png`, `live_390_dept_panel_search.png` |

---

## PART A — 3,112과목 DB + `📚 학과별 필수 과목` 통합

### A-1. 데이터 확인 (2026-12-24)
- `data/cau-courses.json`: 학과 96 · 과목 3,112 (`전필 653 / 전선 2,169 / 전기 290`), coverage `full 76 / partial 11 / unavailable 9`, `minCredits` 96/96, `basisYear: "2026"`.
- `meta.stats`와 실제 집계 일치(테스트로 고정). `genEd.commonCourses` 8개(7과목 14학점, 컴퓨팅사고와인공지능리터러시 ↔ AI시대문제해결을위한디자인사고 택1).
- `biz_gfin`(경영학부 글로벌금융전공): `minCredits.mainBase 18`, `mainReq 39`, `mainReqMin 39`, `mainElec 6`(계산값), `dblTotal null`(noDouble). 앱 `MAJORS` `base` 12 → **18**로 정렬, note에 2026 기준 명시. `CAS`·`mainBase` 계산에서 `noDouble` 학과는 참고용.
- footer·AI 안내문의 옛 수치 `1,772과목`, `1,178과목` → `3,112과목`.

### A-2. 새 기능 동작
- 진입: 상단 퀵 버튼 `📚 학과별 필수 과목`(모든 탭의 서브탭 바로 아래). 클릭 → 하단 시트 모달(`#deptModal`, `role="dialog"`).
- 학과 선택: 검색창 `#dpDeptSearch` — `소프트 웨어`, `SW_AI`, `경영 경제`(단과대학명) 모두 매칭. 선택 시 즉시 상세 갱신.
- 최소 이수학점 8칸: `총 졸업 / 교필 최소(교양·교필 포함 최소) / 최소전공 / 전필(최소 이수 별도 표기) / 전선(계산값 표기) / 전기 / 심화 / 복전 기준(전필·전선·전기 요약)`. null → `—` + 설명.
- 기준 문구: `📌 2026 기준 · 참고용, 최종 확인은 학과 사무실·포털` + `2026 수강 및 학사안내·졸업요건 ↗`, `2026 복수전공 이수 기준표 ↗` + `minCredits.note`.
- 과목 목록: 교필(공통교양) 안내 + 필터 필(`전체 N / 교필 N / 전필 N / 전선 N / 전기 N`) + 검색 + `↺ 초기화` + `N과목 표시 중 (전체 M과목)`.
- 상태 배지: full `✓ 공식 교과과정 수록` / partial `일부 수록 · 전공필수만` + coverageNote + 링크 / unavailable `과목 미수록` + coverageNote + 링크 / noDouble `복수전공 신청 대상 제외`.

---

## PART B — 6단계 전수 감사

### 1단계: 구조 & 테스트
- `node --check api/ai.js api/lib/llm.js api/reviews.js` 통과, `index.html` 인라인 `<script>` 2개 `new Function` 파싱 통과.
- `console.log` 0건, `debugger` 0건.
- `node --test tests/*.test.js` → **94 tests / 94 pass / 0 fail** (기존 81 + 신규 13).
- Node 22에서는 디렉터리 인자가 아닌 `tests/*.test.js` 글롭(또는 파일 나열) 사용 확인.

### 2단계: SEO & 공유 메타데이터
- `<title>`, `meta description`, `keywords`, `robots`, `canonical`(https://cau.choiyongho.kr/), `og:title/description/image/url/locale`, `twitter:card=summary_large_image`, `theme-color`.
- JSON-LD: `WebSite` + `WebApplication`(@graph).
- 아이콘: `favicon.svg`, `favicon-32.png`, `icon-192.png`, `apple-touch-icon.png`(180×180, PNG 헤더 바이트 검증). `og-image.png` 1200×630.
- `robots.txt` / `sitemap.xml` 도메인 `cau.choiyongho.kr` 통일.
- `vercel.json`: 전 경로 보안 헤더(`nosniff`, `Referrer-Policy`, `Permissions-Policy`, `X-Frame-Options`), 루트 `must-revalidate`, `/data/*` 캐시.

### 3단계: 모바일 반응형 (375 / 390 / 430)
- 로컬 Playwright(Chromium, is_mobile+touch) 결과: **5개 탭 모두 가로 오버플로 0**, 오버플로 요소 0.
- 모달: `.dp-sheet` scrollWidth == clientWidth, `documentElement.scrollWidth == innerWidth`(라이트·다크 모두).
- 터치 타깃: 모달 내 소형(<44px) 0건, 홈 주요 컨트롤 소형 0건. 서브탭 44px·모드 탭 44px·테마 버튼 44×44·퀵 버튼 56px·필 버튼 44px·검색창 44px.
- 스크롤: 열린 모달에서 `body{overflow:hidden}`, 닫으면 복원. `env(safe-area-inset-bottom)` 패딩 유지.

### 4단계: 에러 처리 & 로딩/빈 상태
- 과목 DB 로드 실패 라우팅 차단 테스트: 목록/상세 모두 `학과 데이터를 불러오지 못했어요` + `다시 불러오기` → 차단 해제 후 클릭 → 96개 학과·8칸 기준표 복구 확인.
- 기존 학과 박스(`dept-retry`), 빠르게 담기(`pick-retry`) 유지.
- `/api/reviews` 실패 시 `다시 시도` 버튼 노출(로컬 404로 확인), 라이브는 `count:0` 정상.
- 검색/필터 결과 없음: 학과(`검색 결과가 없어요` + 지우기), 과목(`조건에 맞는 과목이 없어요` + `검색어·필터 초기화`). OCR 폴백 4버튼(`ocr-retry/ocr-copy/ocr-to-paste/open-direct`) 유지 확인.

### 5단계: 성능 & 접근성
- 시맨틱 `<button>`/`<a>` 사용, 모달 `role=dialog aria-modal`, Esc·Tab 트랩·포커스 복귀, `aria-label`/`aria-pressed`/`aria-expanded`.
- `:focus-visible` 2.5px 파랑 링, `prefers-reduced-motion` 전역 해제.
- 색 대비: 라이트 토큰 4개 조정(위 Morning Summary) → 본문 16.56:1, muted 5.06:1(paper)/5.58:1(card), primary 버튼 흰 글자 4.61:1, green/red 배지 4.5:1↑. 다크 muted 6.07:1, blue-ink 6.57:1.
- 이미지: 페이지 내 `<img>` 태그 0개(이모지/인라인 SVG만) → `alt`/`loading=lazy` 대상 없음. `og-image.png`는 공유용 1200×630.
- 성능: 코스 DB 1MB JSON은 최초 1회 fetch 후 메모리 캐시(`courseDB`), `/data/*` 1시간 캐시 헤더.

### 6단계: 최종 검증 & 라이브
- 단위 테스트: `node --test tests/*.test.js` → **94 / 94 pass** (신규 `tests/caumajor-db-audit.test.js` 포함).
- `nightly-audit` push(0695425) → `main` 머지 머지커밋(f0c5f0a) push → Vercel 배포 완료(`content-length: 622020` = 로컬 `index.html`와 일치).
- 라이브 헤더: `x-content-type-options: nosniff`, `referrer-policy`, `permissions-policy`, `x-frame-options: SAMEORIGIN`, `cache-control: public, max-age=0, must-revalidate` 확인.
- 라이브 에셋: `favicon.svg`·`favicon-32.png`·`apple-touch-icon.png`·`icon-192.png`·`og-image.png`·`robots.txt`·`sitemap.xml`·`data/cau-courses.json` 모두 **200**.
- 라이브 API: `GET /api/reviews` → `{ok:true, mode:"shared", count:0, reviews:[]}`, `GET /api/ai` → `configured:false, provider:"local", fallback:true`, `POST /api/ai` → `engine:"local", fallback:true, answer:null` (무키 폴백).
- **라이브 Playwright(https://cau.choiyongho.kr) 375 / 390 / 430px**:
  - 5개 탭 모두 가로 오버플로 0, 모달 가로 오버플로 0(라이트·다크), **콘솔 에러 0 · 페이지 에러 0**.
  - 퀵 버튼 `📚 학과별 필수 과목` 노출, 모달 학과 96개·기준표 8칸·필 5개(전체 74 / 교필 8 / 전필 7 / 전선 52 / 전기 7 — 소프트웨어학부), 검색 `소프트 웨어`→2건, `communication in ENGLISH`·`컴퓨팅 사고` 매칭, `전필` 필터 7행, 결과 없음 빈 상태 → `↺ 초기화`로 74과목·`전체` 필 복귀, `partial`(일본어문학전공)·`unavailable`(건설시스템공학전공) 배지·note·링크, 소형 터치 타깃 0건.
  - 리뷰 배지 `모두와 공유`, 빈 상태 `아직 리뷰가 없어요. 첫 리뷰를 남겨 주세요.`.
- **추가 보정(라이브 검증 중 발견)**: 스크롤 시 모바일 서브탭 `top:51px`이 상단바(54px)와 3px 겹치던 문제 → `top:54px`로 수정(main `611afcb`) 후 재배포·재검증(겹침 0, 라이브 0 problems). 스크린샷은 `/workspace/screenshots/caumajor-audit/`(비커밋).

---

## caumajor 추가 체크
- 검색/필터: 학과·과목 모두 공백·대소문자 무시(`dpSearchNorm`), 결과 없음 빈 상태, 원클릭 초기화(검색어+필터).
- 모바일 표 가독성: 새 패널의 기준표는 카드 그리드(2~4열)로 스택, 과목 목록은 카드형 `.dc-row`. 기존 `.plan-tbl`은 `.fold-body` 내부에 있어 375px에서도 페이지 오버플로 0(실측).
- 데이터 신뢰성: `basisYear 2026` + `2026 기준 · 참고용, 최종 확인은 학과 사무실·포털` + 출처 링크 노출. 확인되지 않은 값 `—`.
- **보류(리스크 사유)**: `MAJORS` 인라인 배열의 외부 데이터 분리 — 계산 엔진 전반의 기준값이라 리스크 크며, 동기화는 테스트로 보장.

---

## 🎨 2026-12-26 거르삼(georeusam) 디자인 시스템 통일 + robots.txt Google-Extended 허용

- **요청**: "학점 계산기도 거르삼과 디자인 일치시켜" (용호님) · 추가 지시로 `robots.txt` 에 `Google-Extended` 명시적 허용.
- **디자인 기준**: `/workspace/top3-eats/styles.css` (거르삼 `georeusam-final`) — 모노크롬 에디토리얼.
  - 라이트: `--paper #faf9f6 · --card #ffffff · --card2 #f3f1ec · --ink #111110 · --muted #5a564f · --line #e5e1d8 · --on-blue #faf9f6`, 그림자 `0 1px 0 rgba(17,17,16,.04), 0 18px 40px -24px rgba(17,17,16,.35)`.
  - 다크: `--paper #101010 · --card #1a1a19 · --card2 #232321 · --ink #f2f0ea · --muted #b6b2a8 · --line #2e2d2a · --on-blue #101010`.
  - 액센트 토큰 매핑: `--blue → ink`, `--blue-soft → #f1eee8`(다크 `#262623`, 거르삼 `--badge-bg`), `--blue-ink → ink`. 상태색만 절제된 유색(라이트 `green #1f6b4e / amber #8a5a12 / red #b3362f / purple #6b5b45`, 다크 `#7fc9a8 / #e0b765 / #f08c85 / #c8b393`).
  - 타이포 스택: `"Pretendard Variable", Pretendard, -apple-system, …, "Noto Sans KR", "Noto Sans CJK KR", …, system-ui, sans-serif` (body 16px / line-height 1.5).
- **컴포넌트**: 카드·시트 내부 카드 1px `--line` 보더 + 20px 라운드, 입력칸 1px 보더, pill 버튼(`.tab`·`.itab`·`.btn-ghost`·`.btn-danger-soft`·`.dp-pills button`·`.dc-chips button`·`.dp-reset`, 활성=잉크 반전), 잉크 CTA(`.btn`·`.ai-send`·`.stat.primary`), 토스트 pill, 모달 시트 24px 상단 라운드·원형 닫기 버튼, 드롭존 dashed `--muted`.
- **구조**: 상단바를 `.app` 밖으로 빼 풀블리드 sticky(`.topbar > .topbar-inner`)로, 서브탭 5개를 상단 sticky → **하단 고정 탭 바**(`.tabbar > .tabbar-inner > .subtab`, 아이콘+라벨)로 이동. 모든 탭 위에 거르삼 히어로(`h1.hero-title` "CAU / Major Pro" + `복전·전과, 숫자로 먼저 계산` + 서브 카피) 추가. `renderTabs()`·`set-tab`·`state.tab` 등 로직/데이터는 무변경.
- **보존 확인**: 계산 로직·96개 학과 DB·`📚 학과별 필수 과목` 모달·OCR/교양/내보내기·리뷰 API(`/api/reviews`)·관리자 문의·`localStorage` 기본값(`courses: []`, `status: 'active'`)·모바일 입력칸 16px·터치 타깃 44px 유지.
- **검증(로컬)**: `node --test tests/*.test.js` **94/94 pass** · 390 라이트·다크 + 375 Playwright: 5개 탭·모달·리뷰·문의 오버플로 0, 콘솔/페이지 에러 0, 입력칸 16px 이상, 터치 타깃 44px 이상, 탭/테마 상태 유지. (로컬 정적 서버의 `/api/*` 404만 라이브에서 200.)
- **robots.txt**: `User-agent: *` Allow 유지 + `User-agent: Google-Extended` `Allow: /` 블록 추가, Sitemap 유지.
- **스크린샷**: `/workspace/screenshots/cau-georeusam-theme/live-390-light.png` · `live-390-dark.png` · `live-390-dept.png` (비커밋).

## ⬛ 2026-12-26 CAU Major Pro 원래 레이아웃 복원 + 순수 검흰(모노크롬) — 지시 "디자인을 바꾸라는 건 색깔을 바꾸라는 거였어 / 검흰으로만"

- `3802770`의 거르삼 레이아웃(히어로·하단 탭바·크림 `#faf9f6`)을 되돌리고 `index.html`을 `71df325` 원본에서 복원(상단 서브탭 5개·상단바 구조 100% 유지). `robots.txt`의 `Google-Extended` Allow는 유지.
- CSS 색 토큰만 무채색 모노크롬으로 교체 — 라이트 `--paper #F7F7F7 · --card #FFFFFF · --card2 #F2F2F2 · --ink #000000 · --muted #595959 · --line #E5E5E5 · --blue #000000 · --on-blue #FFFFFF`, 다크 `--paper #000000 · --card #111111 · --card2 #1A1A1A · --ink #FFFFFF · --muted #A3A3A3 · --line #2A2A2A · --blue #FFFFFF · --on-blue #000000`; 상태색도 무채색 명암. 하드코딩 `#fff`는 `var(--on-blue)`로 바꿔 다크(흰 배경+검은 글자) 대비 확보. `theme-color` 메타 `#FFFFFF`/`#000000`.
- 보존: 계산 로직·시뮬레이터·3년 커트라인·96개 학과 DB·`📚 학과별 필수 과목` 모달·OCR·교양·내보내기/불러오기/코드복구·리뷰 API·관리자 문의·`localStorage` 기본값·모바일 입력칸 16px. `node --test tests/*.test.js` 94/94 pass. (favicon.svg/og-image.png 등 이미지 에셋은 브리프 범위 밖이라 미변경.)
