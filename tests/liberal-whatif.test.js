'use strict';
/* 교양(핵심·선택) 이수구분 liberal_el + 교양 합계/45학점 상한 + 취득학점 포기 구분 + 가상 수업 시뮬레이션 단위 테스트
   실행: node --test tests/liberal-whatif.test.js (또는 node --test tests/)
   index.html 원문에서 순수 함수들을 추출해 VM 샌드박스에서 평가한다(DOM 불필요). */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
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
  extractVarLine('CAT_KEYS'),
  extractVarLine('CAT_LEGACY'),
  extractBlock('var CAT_ALIASES = [', '];'),
  extractVarLine('GRADE_TOKEN_RE'),
  extractVarLine('OCR_SYM_LEAD_RE'),
  extractVarLine('OCR_SYM_TRAIL_RE'),
  extractVarLine('OCR_CHECK_MARK_RE'),
  extractVarLine('WHATIF_GRADE_PTS'),
  extractVarLine('WHATIF_GRADES'),
  extractFunction('squash'),
  extractFunction('stripOcrSymbols'),
  extractFunction('isOcrUiNoiseToken'),
  extractFunction('isMajorMarkToken'),
  extractFunction('normGrade'),
  extractFunction('fixOcrLine'),
  extractFunction('isCauSem'),
  extractFunction('semKeyFor'),
  extractFunction('detectSemHeader'),
  extractFunction('tidyOcrCourseName'),
  extractFunction('parseCourseLine'),
  extractFunction('parsePortal'),
  extractFunction('gpaInfo'),
  extractFunction('cfgCls'),
  extractFunction('normCatStored'),
  extractFunction('isLiberalCat'),
  extractFunction('liberalTotals'),
  extractFunction('whatIfSanitizeList'),
  extractFunction('whatIfForecast'),
  extractFunction('abandonCatRule'),
];

const sandbox = {};
vm.createContext(sandbox);
vm.runInContext(
  pieces.join('\n') +
  '\nthis.parseCourseLine = parseCourseLine; this.parsePortal = parsePortal;' +
  ' this.CATS = CATS; this.CAT_KEYS = CAT_KEYS; this.CAT_LEGACY = CAT_LEGACY;' +
  ' this.cfgCls = cfgCls; this.normCatStored = normCatStored; this.isLiberalCat = isLiberalCat;' +
  ' this.liberalTotals = liberalTotals; this.whatIfSanitizeList = whatIfSanitizeList; this.whatIfForecast = whatIfForecast;' +
  ' this.gpaInfo = gpaInfo; this.abandonCatRule = abandonCatRule;',
  sandbox
);
const {
  parseCourseLine, parsePortal, CATS, CAT_KEYS, cfgCls, normCatStored, isLiberalCat,
  liberalTotals, whatIfSanitizeList, whatIfForecast, gpaInfo, abandonCatRule,
} = sandbox;

const FALLBACK = 'y1s1';

/* ---------------------------------------------------------------- 카테고리 정의 */
test('CATS·CAT_KEYS: 교양(핵심·선택교양) liberal_el이 liberal 바로 뒤에 있고, 교필은 그대로 유지', () => {
  assert.equal(CATS.liberal.short, '교필');
  assert.ok(/교양필수|공통교양/.test(CATS.liberal.label));
  assert.equal(CATS.liberal_el.short, '교양');
  assert.ok(/핵심/.test(CATS.liberal_el.label) && /선택/.test(CATS.liberal_el.label));
  assert.equal(CAT_KEYS.indexOf('liberal_el'), CAT_KEYS.indexOf('liberal') + 1);
  assert.ok(CAT_KEYS.indexOf('free') > CAT_KEYS.indexOf('liberal_el'));
  assert.equal(CAT_KEYS.length, 9);
  // 기존에 저장된 'liberal' 값은 그대로 liberal (하위 호환)
  assert.equal(cfgCls('liberal'), 'liberal');
  assert.equal(cfgCls('liberal_el'), 'liberal_el');
  assert.equal(cfgCls('??'), 'free');
});

test('CAT_LEGACY: 텍스트 별칭은 교필→liberal, 교양(핵심·선택)→liberal_el 로 구분', () => {
  assert.equal(normCatStored('공통교양'), 'liberal');
  assert.equal(normCatStored('교양필수'), 'liberal');
  assert.equal(normCatStored('필수교양'), 'liberal');
  assert.equal(normCatStored('교필'), 'liberal');
  assert.equal(normCatStored('교양'), 'liberal_el');
  assert.equal(normCatStored('핵심교양'), 'liberal_el');
  assert.equal(normCatStored('선택교양'), 'liberal_el');
  assert.equal(normCatStored('교양선택'), 'liberal_el');
  assert.equal(normCatStored('교선'), 'liberal_el');
  assert.equal(normCatStored('liberal'), 'liberal');       // 저장된 키는 유지
  assert.equal(normCatStored('liberal_el'), 'liberal_el');
});

/* ---------------------------------------------------------------- 파서 매핑 */
test('parseCourseLine: 교필/공통교양 계열은 liberal, 교양(핵심·선택) 계열은 liberal_el', () => {
  const cases = [
    ['공통교양 글쓰기 2 A+', 'liberal', '글쓰기'],
    ['교양필수 Communication in English 2 A0', 'liberal', 'Communication in English'],
    ['필수교양 한국사 2 A+', 'liberal', '한국사'],
    ['교필 ACT 2 B+', 'liberal', 'ACT'],
    ['핵심교양 현대사회와윤리 2 A+', 'liberal_el', '현대사회와윤리'],
    ['선택교양 과학기술과인간 2 B+', 'liberal_el', '과학기술과인간'],
    ['교양선택 음악의이해 2 A0', 'liberal_el', '음악의이해'],
    ['교선 미술사 2 C+', 'liberal_el', '미술사'],
    ['기초교양 대학수학 3 A+', 'liberal_el', '대학수학'],
    ['균형교양 철학개론 2 A+', 'liberal_el', '철학개론'],
    ['심화교양 글쓰기와토론 2 A+', 'liberal_el', '글쓰기와토론'],
    ['교양 봉사와리더십 1 P', 'liberal_el', '봉사와리더십'],
  ];
  for (const [line, cat, name] of cases) {
    const it = parseCourseLine(line, FALLBACK);
    assert.ok(it, 'parsed: ' + line);
    assert.equal(it.cat, cat, line);
    assert.equal(it.name, name, line);
  }
});

test('parsePortal: 테이블에서도 교필(공통교양)=liberal, 교양(핵심/선택)=liberal_el 로 분리 집계', () => {
  const txt = [
    '2026학년도 1학기',
    '이수구분\t과목명\t학점\t등급',
    '공통교양\t글쓰기\t2\tA+',
    '교필\t한국사\t2\tA0',
    '핵심교양\t현대사회와윤리\t3\tA+',
    '선택교양\t과학기술과인간\t3\tB+',
    '교양\t봉사와리더십\t1\tP',
    '자유선택\t일반과목\t3\tA+',
  ].join('\n');
  const p = parsePortal(txt, 2026, 'y1s1');
  assert.equal(p.items.length, 6, JSON.stringify(p.items));
  assert.deepEqual(J(p.items.map(it => it.cat)), ['liberal', 'liberal', 'liberal_el', 'liberal_el', 'liberal_el', 'free']);
  assert.deepEqual(J(p.items.map(it => it.name)), ['글쓰기', '한국사', '현대사회와윤리', '과학기술과인간', '봉사와리더십', '일반과목']);
});

/* ---------------------------------------------------------------- 합계·45학점 상한 */
test('liberalTotals: 교필 + 교양(핵심·선택)을 합쳐 최소학점·45학점 상한을 계산', () => {
  assert.deepEqual(J(liberalTotals({ liberal: 20, liberal_el: 20 }, 45)), { libTotal: 40, libExcess: 0, libGrad: 40 });
  assert.deepEqual(J(liberalTotals({ liberal: 30, liberal_el: 20 }, 45)), { libTotal: 50, libExcess: 5, libGrad: 45 });
  assert.deepEqual(J(liberalTotals({ liberal: 45, liberal_el: 0 }, 45)), { libTotal: 45, libExcess: 0, libGrad: 45 });
  assert.deepEqual(J(liberalTotals({ liberal: 0, liberal_el: 46 }, 45)), { libTotal: 46, libExcess: 1, libGrad: 45 });
  assert.deepEqual(J(liberalTotals({}, 45)), { libTotal: 0, libExcess: 0, libGrad: 0 });
  // 입학년도별 최소학점(예: 2024+ 31)도 합계로 충족 판정
  assert.ok(liberalTotals({ liberal: 20, liberal_el: 12 }, 45).libTotal >= 31);
});

test('isLiberalCat: 교필·교양만 교양 평점에 포함 (전공·자유선택 제외)', () => {
  assert.equal(isLiberalCat('liberal'), true);
  assert.equal(isLiberalCat('liberal_el'), true);
  assert.equal(isLiberalCat('main_elec'), false);
  assert.equal(isLiberalCat('double_req'), false);
  assert.equal(isLiberalCat('free'), false);
});

test('compute() 소스: 교양 합계(liberalTotals)·교양 평점(isLiberalCat) 이 실제 계산에 쓰인다', () => {
  assert.match(html, /var libT = liberalTotals\(cats, crit\.libMax\);/);
  assert.match(html, /var libTotal = libT\.libTotal, libExcess = libT\.libExcess, libGrad = libT\.libGrad;/);
  assert.match(html, /var gradCredit = rawEarned - libExcess;/);
  assert.match(html, /var gpaLib = agg\(list, function\(c\)\{ return isLiberalCat\(c\.cat\); \}\);/);
  assert.match(html, /liberalCredits: d\.libTotal,/);
  // d.libTotal 이 최소학점 체크리스트·로드맵·상한 감산에 두루 쓰임
  assert.ok((html.match(/d\.libTotal/g) || []).length >= 10);
});

/* ---------------------------------------------------------------- 취득학점 포기 구분 */
test('abandonCatRule: 교필(liberal)은 규정상 포기 불가, 교양(liberal_el)은 교필 사유로 막지 않는다', () => {
  const lib = abandonCatRule('liberal');
  assert.equal(lib.ok, false);
  assert.equal(lib.code, 'common');
  assert.match(lib.label, /교필/);
  const lel = abandonCatRule('liberal_el');
  assert.equal(lel.ok, true);
  assert.equal(lel.code, 'liberal');
  assert.match(lel.note, /핵심교양|선택교양/);
  assert.equal(abandonCatRule('free'), null);
  assert.equal(abandonCatRule('main_elec'), null);
});

test('취득학점 포기 판정 순서: A+·P·NP·F·재수강·0학점 검사가 여전히 이수구분 규칙보다 먼저다', () => {
  const iGrade = html.indexOf("grade === 'A+' || grade === 'P' || grade === 'NP' || grade === 'F'");
  const iRetake = html.indexOf("c.retake || retakeNames[normName(nm)]");
  const iCat = html.indexOf("orig === 'liberal' || orig === 'liberal_el'");
  assert.ok(iGrade > 0 && iRetake > 0 && iCat > 0);
  assert.ok(iGrade < iCat, 'A+/P/F 검사가 이수구분 규칙보다 앞서야 함');
  assert.ok(iRetake < iCat, '재수강 검사가 이수구분 규칙보다 앞서야 함');
});

/* ---------------------------------------------------------------- 🔮 가상 수업 추가 */
test('whatIfForecast: 3학점 A+ → 전체 평점·취득학점·졸업 인정 학점이 오르고 소수 셋째 자리는 버린다', () => {
  // 현재: 10학점 모두 A(4.0) → 4.00
  const base = { gpa: gpaInfo(80, 10), rawEarned: 10, libTotal: 0, libMax: 45, gradCredit: 10 };
  const f = whatIfForecast([{ cat: 'main_elec', credits: 3, grade: 'A+' }], base);
  // (10*4.0 + 3*4.5)/13 = 53.5/13 = 4.1153… → 셋째 자리 버림 4.11
  assert.equal(f.after.gpa, 4.11);
  assert.equal(f.before.gpa, 4.0);
  assert.ok(Math.abs(f.gpaDelta - 0.11) < 1e-9);
  assert.equal(f.after.earned, 13);
  assert.equal(f.after.gradCredit, 13);
  assert.equal(f.addCredits, 3);
  assert.equal(f.count, 1);
  // 2학점 A+ : (40+9)/12 = 4.0833… → 4.08 (반올림 아님, 버림 확인)
  const f2 = whatIfForecast([{ cat: 'main_elec', credits: 2, grade: 'A+' }], base);
  assert.equal(f2.after.gpa, 4.08);
});

test('whatIfForecast: 3학점 A+ 와 3학점 B+ 를 둘 다 넣으면 (40+13.5+10.5)/16 = 4.00', () => {
  const base = { gpa: gpaInfo(80, 10), rawEarned: 10, libTotal: 0, libMax: 45, gradCredit: 10 };
  const f = whatIfForecast([
    { cat: 'main_elec', credits: 3, grade: 'A+' },
    { cat: 'double_elec', credits: 3, grade: 'B+' },
  ], base);
  assert.equal(f.after.gpa, 4.0);
  assert.equal(f.after.earned, 16);
  assert.equal(f.after.gradCredit, 16);
  assert.equal(f.gpaDelta, 0);
  assert.equal(f.count, 2);
});

test('whatIfForecast: 교양(교필·교양) 추가 시 45학점 상한을 넘으면 초과분을 졸업학점에서 감산', () => {
  // 현재 교양 43학점(교필 25 + 교양선택 18), 총 취득 100학점 → 졸업 인정 100
  const base = { gpa: gpaInfo(80, 10), rawEarned: 100, libTotal: 43, libMax: 45, gradCredit: 100 };
  const fLib = whatIfForecast([{ cat: 'liberal_el', credits: 3, grade: 'A+' }], base);
  assert.equal(fLib.addLib, 3);
  assert.equal(fLib.after.lib, 46);
  assert.equal(fLib.after.libExcess, 1);
  assert.equal(fLib.after.earned, 103);
  assert.equal(fLib.after.gradCredit, 102); // +3학점 중 1학점은 상한 초과로 감산
  assert.equal(fLib.gradDelta, 2);
  // 교필(lib로 들어오는 과목)도 같은 합계에 더해진다
  const fReq = whatIfForecast([{ cat: 'liberal', credits: 2, grade: 'A' }], base);
  assert.equal(fReq.addLib, 2);
  assert.equal(fReq.after.lib, 45);
  assert.equal(fReq.after.libExcess, 0);
  assert.equal(fReq.after.gradCredit, 102);
  // 교양이 아닌 과목은 교양 합계에 안 들어간다
  const fMajor = whatIfForecast([{ cat: 'main_elec', credits: 3, grade: 'A+' }], base);
  assert.equal(fMajor.addLib, 0);
  assert.equal(fMajor.after.lib, 43);
  assert.equal(fMajor.after.gradCredit, 103);
});

test('whatIfForecast: P 등급은 평점에서 제외되고 학점만 더해진다 / 현재 성적이 없어도 가상만으로 계산', () => {
  const base = { gpa: gpaInfo(80, 10), rawEarned: 10, libTotal: 0, libMax: 45, gradCredit: 10 };
  const fP = whatIfForecast([{ cat: 'liberal_el', credits: 2, grade: 'P' }], base);
  assert.equal(fP.after.gpa, 4.0);
  assert.equal(fP.gpaDelta, 0);
  assert.equal(fP.after.earned, 12);
  assert.equal(fP.after.lib, 2);
  // 성적이 하나도 없을 때
  const empty = { gpa: gpaInfo(0, 0), rawEarned: 0, libTotal: 0, libMax: 45, gradCredit: 0 };
  const f0 = whatIfForecast([{ cat: 'main_elec', credits: 3, grade: 'A+' }], empty);
  assert.equal(f0.before.gpa, null);
  assert.equal(f0.after.gpa, 4.5);
  assert.equal(f0.gpaDelta, null);
  // 가상 과목 없음
  const fNone = whatIfForecast([], base);
  assert.equal(fNone.count, 0);
  assert.equal(fNone.gpaDelta, 0);
  assert.equal(fNone.after.earned, base.rawEarned);
});

test('whatIfSanitizeList: 잘못된 학점·등급·이수구분을 안전하게 보정한다', () => {
  const list = whatIfSanitizeList([
    { id: 'w1', name: '자료구조', cat: 'main_elec', credits: 3, grade: 'A+' },
    { name: 'x'.repeat(80), cat: '이상한값', credits: 'abc', grade: 'Z' },
    { cat: 'liberal_el', credits: 99, grade: 'A0' },
    { cat: 'liberal', credits: -5, grade: 'B+' },
    null,
    'nope',
  ]);
  assert.equal(list.length, 4);
  assert.equal(list[0].id, 'w1');
  assert.equal(list[1].cat, 'free');
  assert.equal(list[1].credits, 3);
  assert.equal(list[1].grade, 'A');
  assert.ok(list[1].name.length <= 60);
  assert.equal(list[2].credits, 12);
  assert.equal(list[2].grade, 'A');
  assert.equal(list[3].credits, 0);
  assert.equal(list[3].grade, 'B+');
  assert.ok(list.every(x => typeof x.id === 'string' && x.id));
  assert.deepEqual(J(whatIfSanitizeList(null)), []);
});
