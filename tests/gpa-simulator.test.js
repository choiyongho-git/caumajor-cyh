'use strict';
/* 🧪 성적 시뮬레이션 (가상) 업그레이드 — 계산 단위 테스트 + 정적 회귀 검사
   실행: node --test tests/gpa-simulator.test.js (또는 node --test tests/*.test.js)
   index.html 원문에서 순수 함수들을 추출해 VM 샌드박스에서 평가한다(DOM 불필요). */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const J = (x) => JSON.parse(JSON.stringify(x));

function extractFunction(name) {
  const start = html.indexOf('function ' + name + '(');
  assert.ok(start >= 0, 'function ' + name + ' not found in index.html');
  const open = html.indexOf('{', start);
  let depth = 0;
  for (let k = open; k < html.length; k++) {
    const ch = html[k];
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return html.slice(start, k + 1);
    }
  }
  throw new Error('unbalanced braces in ' + name);
}
function extractVarLine(name) {
  const re = new RegExp('^[ \\t]*var ' + name + ' = .*$', 'm');
  const m = html.match(re);
  assert.ok(m, 'var ' + name + ' not found in index.html');
  return m[0].trim();
}
function extractBlock(startMarker, endMarker) {
  const a = html.indexOf(startMarker);
  assert.ok(a >= 0, 'block start not found: ' + startMarker);
  const b = html.indexOf(endMarker, a);
  assert.ok(b >= 0, 'block end not found: ' + endMarker);
  return html.slice(a, b + endMarker.length);
}

const pieces = [
  extractBlock('var CATS = {', '};'),
  extractVarLine('WHATIF_GRADE_PTS'),
  extractVarLine('WHATIF_GRADES'),
  extractFunction('cfgCls'),
  extractFunction('normGrade'),
  extractFunction('gpaInfo'),
  extractFunction('whatIfSanitizeList'),
  extractFunction('whatIfForecast'),
  extractFunction('simDeltaText'),
  extractFunction('simDeltaCls'),
  extractFunction('whatIfAdd'),
];

const sandbox = {
  state: {
    courses: [{ id: 'c1', sem: 'y1s1', name: '자료구조', cat: 'main_req', credits: 3, grade: 'A', retake: false }],
    quickSems: [{ id: 'q1', sem: 'y1s1', credits: 15, gpa: 3.5, major: 9 }],
    whatIfCourses: [],
  },
  uid: () => 'w' + Math.random().toString(36).slice(2, 8),
  refreshCalc: () => {},
};
vm.createContext(sandbox);
vm.runInContext(
  pieces.join('\n') +
  '\nthis.gpaInfo = gpaInfo; this.whatIfForecast = whatIfForecast; this.whatIfSanitizeList = whatIfSanitizeList;' +
  ' this.simDeltaText = simDeltaText; this.simDeltaCls = simDeltaCls; this.whatIfAdd = whatIfAdd;' +
  ' this.WHATIF_GRADE_PTS = WHATIF_GRADE_PTS; this.WHATIF_GRADES = WHATIF_GRADES;',
  sandbox
);
const { gpaInfo, whatIfForecast, whatIfSanitizeList, simDeltaText, simDeltaCls, whatIfAdd } = sandbox;

/* 현재 3.50 / 18학점 (평점반영 18학점) 기준 */
const base350 = { gpa: gpaInfo(126, 18), rawEarned: 18, libTotal: 0, libMax: 45, gradCredit: 18 };

test('학칙 상수: 4.5 만점 등급표(A+~F)와 P 지원', () => {
  assert.deepEqual(J(sandbox.WHATIF_GRADE_PTS), {
    'A+': 4.5, A: 4.0, 'B+': 3.5, B: 3.0, 'C+': 2.5, C: 2.0, 'D+': 1.5, D: 1.0, F: 0.0,
  });
  assert.deepEqual(J(sandbox.WHATIF_GRADES), ['A+', 'A', 'B+', 'B', 'C+', 'C', 'D+', 'D', 'F', 'P']);
});

test('빈 성적(0학점)에서도 가상 과목만 넣으면 즉시 예상 평점·백분위가 계산된다', () => {
  const empty = { gpa: gpaInfo(0, 0), rawEarned: 0, libTotal: 0, libMax: 45, gradCredit: 0 };
  const f = whatIfForecast([{ cat: 'free', credits: 3, grade: 'A+' }], empty);
  assert.equal(f.before.gpa, null);
  assert.equal(f.after.gpa, 4.5);
  assert.equal(f.after.back, 100.0);           // 55 + 4.5 × 10
  assert.equal(f.before.den, 0);
  assert.equal(f.after.den, 3);
  assert.equal(f.after.earned, 3);
  assert.equal(f.gpaDelta, null);
  assert.equal(f.backDelta, null);
  // 빈 목록이면 계산 없음
  const f0 = whatIfForecast([], empty);
  assert.equal(f0.count, 0);
  assert.equal(f0.after.gpa, null);
  assert.equal(f0.after.den, 0);
});

test('기존 3.50 / 18학점에 3학점 A+ 추가 → 153/21 = 3.6428… → 3.64 절삭, 백분위 91.4 (+1.4)', () => {
  const f = whatIfForecast([{ cat: 'free', credits: 3, grade: 'A+' }], base350);
  assert.equal(f.before.gpa, 3.5);
  assert.equal(f.before.back, 90.0);
  assert.equal(f.after.gpa, 3.64);            // 7.2857… 버림 (반올림 3.64·7? 소수 셋째 자리 버림)
  assert.equal(f.gpaDelta, 0.14);
  assert.equal(f.after.back, 91.4);           // 55 + 3.64 × 10
  assert.equal(f.backDelta, 1.4);
  assert.equal(f.after.den, 21);              // 18 → 21
  assert.equal(f.after.earned, 21);           // 18 → 21
  assert.equal(f.addCredits, 3);
  assert.equal(f.count, 1);
});

test('다중 과목 3학점 A+ + 3학점 B → 171/24 = 3.56 (절삭), 백분위 90.6 / A+ + B+ → 3.62', () => {
  const f = whatIfForecast([
    { cat: 'free', credits: 3, grade: 'A+' },
    { cat: 'free', credits: 3, grade: 'B' },
  ], base350);
  // (126 + 27 + 18) / 24 = 171/24 = 7.125 → ×? gpa = 3.5625 → 3.56
  assert.equal(f.after.gpa, 3.56);
  assert.equal(f.gpaDelta, 0.06);
  assert.equal(f.after.back, 90.6);
  assert.equal(f.backDelta, 0.6);
  assert.equal(f.after.den, 24);
  assert.equal(f.after.earned, 24);
  assert.equal(f.count, 2);
  assert.equal(f.addCredits, 6);

  // 라이브 검증 시나리오: 3학점 A+ + 3학점 B+ → 174/24 = 7.25 → 3.62 (절삭, 반올림했다면 3.63)
  const f2 = whatIfForecast([
    { cat: 'free', credits: 3, grade: 'A+' },
    { cat: 'free', credits: 3, grade: 'B+' },
  ], base350);
  assert.equal(f2.after.gpa, 3.62);
  assert.equal(f2.gpaDelta, 0.12);
  assert.equal(f2.after.back, 91.2);
  assert.equal(f2.backDelta, 1.2);
  assert.equal(f2.after.den, 24);
  assert.equal(f2.after.earned, 24);
});

test('P 등급: 취득학점에만 반영되고 평점 분모(den)에서 제외된다', () => {
  const f = whatIfForecast([{ cat: 'free', credits: 3, grade: 'P' }], base350);
  assert.equal(f.after.gpa, 3.5);
  assert.equal(f.gpaDelta, 0);
  assert.equal(f.after.den, 18);              // 평점 분모 그대로
  assert.equal(f.after.earned, 21);           // 취득학점 +3
  assert.equal(f.addCredits, 3);
  assert.equal(f.addEarned, 3);
  assert.equal(f.after.back, 90.0);
  assert.equal(f.backDelta, 0);
});

test('F 등급: 평점 분모에는 포함되고 취득학점에서는 제외된다', () => {
  const f = whatIfForecast([{ cat: 'free', credits: 3, grade: 'F' }], base350);
  // (126 + 0) / 21 = 6.0 → 3.00
  assert.equal(f.after.gpa, 3.0);
  assert.equal(f.gpaDelta, -0.5);
  assert.equal(f.after.den, 21);              // 18 → 21 (분모 포함)
  assert.equal(f.after.earned, 18);           // 취득학점은 그대로 (제외)
  assert.equal(f.addCredits, 3);
  assert.equal(f.addEarned, 0);
  assert.equal(f.after.back, 85.0);           // 55 + 3.0 × 10
  assert.equal(f.backDelta, -5.0);
});

test('소수 셋째 자리 절삭(버림) 확인 — 반올림하지 않는다', () => {
  // 현재 4.00 / 10학점 + 3학점 A+ : (40 + 13.5)/13 = 4.1153… → 4.11 (반올림 4.12)
  const b4 = { gpa: gpaInfo(80, 10), rawEarned: 10, libTotal: 0, libMax: 45, gradCredit: 10 };
  const f = whatIfForecast([{ cat: 'free', credits: 3, grade: 'A+' }], b4);
  assert.equal(f.after.gpa, 4.11);
  assert.equal(f.gpaDelta, 0.11);
  assert.equal(f.after.back, 96.1);           // 55 + 4.11 × 10
  // 2학점 A+ : (40 + 9)/12 = 4.0833… → 4.08
  const f2 = whatIfForecast([{ cat: 'free', credits: 2, grade: 'A+' }], b4);
  assert.equal(f2.after.gpa, 4.08);
});

test('변화폭 표기: +0.22 · −0.08 · 0.00 (백분위는 소수 1자리)', () => {
  assert.equal(simDeltaText(0.22, 2), '+0.22');
  assert.equal(simDeltaText(-0.08, 2), '−0.08');
  assert.equal(simDeltaText(0, 2), '0.00');
  assert.equal(simDeltaText(0, 1), '0.0');
  assert.equal(simDeltaText(1.4, 1), '+1.4');
  assert.equal(simDeltaText(-5, 1), '−5.0');
  assert.equal(simDeltaText(null, 2), '—');
  assert.equal(simDeltaCls(0), 'zero');
  assert.equal(simDeltaCls(0.12), 'up');
  assert.equal(simDeltaCls(-0.08), 'down');
  assert.equal(simDeltaCls(null), 'zero');
});

test('whatIfSanitizeList: P·F 등급과 학점을 안전하게 보정한다', () => {
  const list = whatIfSanitizeList([
    { id: 'w1', name: '', credits: 3, grade: 'P', cat: 'free' },
    { credits: 2, grade: 'F', cat: 'free' },
    { credits: 3, grade: 'B0', cat: 'free' },
    { credits: 'abc', grade: 'Z' },
  ]);
  assert.equal(list.length, 4);
  assert.equal(list[0].grade, 'P');
  assert.equal(list[1].grade, 'F');
  assert.equal(list[2].grade, 'B');            // B0 → B
  assert.equal(list[3].credits, 3);
  assert.equal(list[3].grade, 'A');
  assert.ok(list.every((x) => typeof x.id === 'string' && x.id));
});

test('가상 과목 추가(whatIfAdd)는 실제 성적(courses·quickSems)을 절대 건드리지 않는다', () => {
  const beforeCourses = J(sandbox.state.courses);
  const beforeQuick = J(sandbox.state.quickSems);
  const beforeWhatIf = J(sandbox.state.whatIfCourses);
  whatIfAdd({ grade: 'A+' });
  whatIfAdd({ credits: 3, grade: 'B+' });
  assert.deepEqual(J(sandbox.state.courses), beforeCourses);
  assert.deepEqual(J(sandbox.state.quickSems), beforeQuick);
  assert.equal(sandbox.state.whatIfCourses.length, beforeWhatIf.length + 2);
  const added = sandbox.state.whatIfCourses.slice(-2);
  assert.equal(added[0].credits, 3);           // 기본 3학점
  assert.equal(added[0].grade, 'A+');
  assert.equal(added[0].name, '');             // 비워 두면 UI가 '가상 과목 N' 자동 표시
  assert.equal(added[1].grade, 'B+');
  assert.ok(added.every((x) => typeof x.id === 'string' && x.id));
  // whatIfAdd 본문에 실제 성적 배열 쓰기 없음
  const fnSrc = extractFunction('whatIfAdd');
  assert.ok(!/state\.courses\s*[=.]|state\.quickSems\s*[=.]/.test(fnSrc));
});

/* ---------------------------------------------------------------- 정적 회귀 검사 */
test('학점·성적 탭 상단(3초 입력 다음·대시보드 앞)에 🧪 성적 시뮬레이션 카드가 있고 옛 🔮 접이식은 중복 제거됐다', () => {
  const iQuick = html.indexOf('id="quickTopCard"');
  const iSim = html.indexOf('id="simTopCard"');
  const iDash = html.indexOf('id="dashCard"');
  assert.ok(iQuick > 0 && iSim > iQuick && iDash > iSim, 'simTopCard는 quickTopCard와 dashCard 사이에 있어야 함');
  assert.ok(html.includes('🧪 성적 시뮬레이션 (가상)'));
  assert.ok(html.includes('실제 성적에 반영되지 않는 가상 계산입니다.'));
  assert.ok(html.includes('＋ 3학점 A+') && html.includes('＋ 3학점 A') && html.includes('＋ 3학점 B+'));
  assert.ok(html.includes('data-act="whatif-add"') && html.includes('data-act="whatif-clear"') && html.includes('data-act="whatif-del"'));
  // 중복 카드 제거
  assert.ok(!html.includes('만약 수업이 추가된다면?'), '옛 🔮 가상 시뮬레이션 카드가 남아 있으면 중복');
  assert.ok(!html.includes('whatIfSummaryHTML'));
  // renderPrep에서 whatIfCardHTML을 다시 붙이지 않는다
  const prepFn = extractFunction('renderPrep');
  assert.ok(!prepFn.includes('whatIfCardHTML'));
  // renderAll·refreshCalc 둘 다 renderWhatIf를 호출한다
  assert.ok(extractFunction('renderAll').includes('renderWhatIf()'));
  assert.ok(extractFunction('refreshCalc').includes('renderWhatIf()'));
});

test('개인정보 격리: defaultState는 빈 courses/quickSems/whatIfCourses이고 가상 계산은 별도 배열만 사용한다', () => {
  const ds = extractFunction('defaultState');
  assert.ok(/courses:\s*\[\]/.test(ds));
  assert.ok(/quickSems:\s*\[\]/.test(ds));
  assert.ok(/whatIfCourses:\s*\[\]/.test(ds));
  // whatIf 관련 함수들은 state.whatIfCourses만 변경한다
  for (const name of ['whatIfAdd', 'whatIfCardHTML', 'whatIfResultHTML', 'whatIfBase']) {
    const src = extractFunction(name);
    assert.ok(!/state\.courses\s*[=.]|state\.quickSems\s*[=.]/.test(src), name + ' must not write state.courses/quickSems');
  }
  // whatIfBase는 재수강·포기 반영(applied) 위에 얹는다
  assert.ok(extractFunction('whatIfBase').includes('abandonPlan()'));
  assert.ok(extractFunction('whatIfBase').includes('pl.applied'));
  assert.ok(/applied:\s*\{/.test(extractFunction('abandonPlan')));
});

test('디자인·모바일 기준 회귀 없음: 순수 검흰 팔레트 · 모바일 16px · overflow-x clip', () => {
  assert.ok(html.includes('--paper:#F7F7F7; --paper2:#FAFAFA; --card:#FFFFFF; --card2:#F2F2F2; --card3:#E8E8E8;'));
  assert.ok(html.includes('--ink:#000000; --muted:#595959; --line:#E5E5E5;'));
  assert.ok(html.includes('--blue:#000000; --blue-soft:#F2F2F2; --blue-ink:#000000;'));
  assert.ok(html.includes('--ink:#FFFFFF; --muted:#A3A3A3; --line:#2A2A2A;'));
  assert.ok(html.includes('--blue:#FFFFFF; --blue-soft:#1F1F1F; --blue-ink:#FFFFFF;'));
  assert.ok(/html,body\{[^}]*overflow-x:clip/.test(html));
  assert.ok(html.includes('@media (max-width:768px)'));
  assert.ok(html.includes('input:not([type=checkbox]):not([type=radio]):not([type=hidden]), select, textarea{font-size:16px !important}'));
  // 새 시뮬레이터 CSS에는 직접 색상값(유색 포함)을 쓰지 않고 테마 변수만 사용
  const cssStart = html.indexOf('/* 🧪 성적 시뮬레이션');
  assert.ok(cssStart > 0);
  const cssEnd = html.indexOf('.backup-code', cssStart);
  assert.ok(cssEnd > cssStart);
  const wiCss = html.slice(cssStart, cssEnd);
  assert.ok(wiCss.length > 200);
  assert.ok(!/#[0-9a-fA-F]{3,8}\b/.test(wiCss), '시뮬레이터 CSS에 직접 색상값 금지');
  assert.ok(!/\brgba?\(/.test(wiCss), '시뮬레이터 CSS에 직접 rgba 금지');
});

test('보조 페이지·검색·리뷰 회귀 없음 + 평문 이메일 0건', () => {
  for (const f of ['privacy.html', 'guide.html', 'robots.txt', 'sitemap.xml']) {
    assert.ok(fs.existsSync(path.join(ROOT, f)), f + ' missing');
  }
  const robots = fs.readFileSync(path.join(ROOT, 'robots.txt'), 'utf8');
  assert.ok(/User-agent: Google-Extended/.test(robots) && /Allow: \//.test(robots));
  assert.ok(html.includes('naver-site-verification'));
  assert.ok(html.includes('소중한 피드백을 기다리고 있어요.'));
  assert.ok(html.includes('리뷰가 3개 미만이면') || html.includes('wids.length >= 3') || html.includes('RV_LOW_TEXT'));
  const emailRe = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
  for (const f of ['index.html', 'privacy.html', 'guide.html', 'robots.txt', 'sitemap.xml']) {
    const txt = fs.readFileSync(path.join(ROOT, f), 'utf8');
    const hits = txt.match(emailRe) || [];
    assert.equal(hits.length, 0, f + ' 평문 이메일: ' + hits.join(', '));
  }
});
