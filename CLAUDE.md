# CLAUDE.md — CAU Major Pro (Claude Code용 짧은 엔트리)

이 저장소에서 작업하기 전에 **먼저 `AGENTS.md` 를 끝까지 읽으세요.** 구조·중앙대 공식 규정·취득학점 포기제도·AI 모델 교체·배포·검증 체크리스트가 모두 그 문서에 있습니다.

핵심 요약:
- `index.html` 단일 파일 정적 앱 + 선택적 `api/ai.js`(외부 LLM 보조) + `data/cau-courses.json`(96개 학과, 3,112과목 + 학과별 최소 이수학점 기준표). `main` push → Vercel 자동 배포.
- 라이브: https://cau.choiyongho.kr · 저장소: https://github.com/choiyongho-git/caumajor-cyh
- 키·개인정보·특정인의 성적을 절대 넣지 말 것. 키는 서버 `process.env` 에서만.
- 외부 AI는 선택 사항 — 키가 없거나 실패하면 내장 분석 엔진 결과를 즉시 그대로 보여 줘야 한다(`provider:"local"`, `fallback:true`).
- 없는 커트라인·숫자 창작 금지(공식/수기 추정 분리), 4.5 만점·셋째 자리 버림·재수강 최고 A·CAU세미나 0학점 P/NP·교필(공통교양) 7과목·취득학점 포기제도(7회·1회·6학점·W·불가 과목) 규칙 유지.
- 검증: `node --check api/ai.js api/lib/llm.js api/reviews.js` + `node --test tests/llm.test.js tests/ai-handler.test.js tests/reviews-handler.test.js tests/abandon-combined.test.js`.

@AGENTS.md
