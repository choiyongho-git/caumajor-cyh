'use strict';
/* 에브리타임 학점 계산기(라이트·다크)·표 사진 OCR 파서 단위 테스트
   실행: node --test tests/ocr-everytime.test.js (또는 node --test tests/)
   index.html 원문에서 순수 함수들을 추출해 VM 샌드박스에서 평가한다(DOM·Tesseract 불필요). */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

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
  extractBlock('var CAT_ALIASES = [', '];'),
  extractVarLine('GRADE_TOKEN_RE'),
  extractVarLine('OCR_SYM_LEAD_RE'),
  extractVarLine('OCR_SYM_TRAIL_RE'),
  extractVarLine('OCR_CHECK_MARK_RE'),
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
  extractFunction('analyzeOcrLuminance'),
  extractFunction('reconstructRowsFromWords'),
  extractFunction('scoreParsed'),
  extractFunction('compareParsed'),
  extractFunction('estimateExpectedCourses'),
];

const sandbox = {};
vm.createContext(sandbox);
vm.runInContext(
  pieces.join('\n') +
  '\nthis.parseCourseLine = parseCourseLine; this.parsePortal = parsePortal;' +
  ' this.reconstructRowsFromWords = reconstructRowsFromWords; this.analyzeOcrLuminance = analyzeOcrLuminance;' +
  ' this.normGrade = normGrade; this.fixOcrLine = fixOcrLine; this.scoreParsed = scoreParsed;' +
  ' this.compareParsed = compareParsed; this.estimateExpectedCourses = estimateExpectedCourses;' +
  ' this.stripOcrSymbols = stripOcrSymbols; this.isOcrUiNoiseToken = isOcrUiNoiseToken;' +
  ' this.detectSemHeader = detectSemHeader; this.GRADE_TOKEN_RE = GRADE_TOKEN_RE; this.tidyOcrCourseName = tidyOcrCourseName;',
  sandbox
);
const {
  parsePortal, parseCourseLine, reconstructRowsFromWords, analyzeOcrLuminance,
  normGrade, scoreParsed, compareParsed, estimateExpectedCourses, stripOcrSymbols, isOcrUiNoiseToken, tidyOcrCourseName,
} = sandbox;

const ENTRY = 2026;
const FALLBACK = 'y1s1';
const J = (x) => JSON.parse(JSON.stringify(x)); // VM 샌드박스 객체 → 일반 객체로 비교

/* ---------------------------------------------------------------- 좌표 기반 행 재구성 */
test('reconstructRowsFromWords: 세로로 흩어진 단어를 표 행으로 묶고 칸 사이에 탭을 넣는다', () => {
  const words = [
    { text: '자료구조', bbox: { x0: 60, y0: 100, x1: 180, y1: 130 } },
    { text: '3', bbox: { x0: 420, y0: 102, x1: 440, y1: 130 } },
    { text: 'A+', bbox: { x0: 560, y0: 101, x1: 600, y1: 131 } },
    { text: '전공', bbox: { x0: 690, y0: 100, x1: 730, y1: 130 } },
    { text: '운영체제', bbox: { x0: 60, y0: 180, x1: 180, y1: 210 } },
    { text: '3', bbox: { x0: 420, y0: 182, x1: 440, y1: 210 } },
    { text: 'B+', bbox: { x0: 560, y0: 181, x1: 600, y1: 210 } },
  ];
  assert.equal(
    reconstructRowsFromWords(words),
    '자료구조\t3\tA+\t전공\n운영체제\t3\tB+'
  );
});

test('reconstructRowsFromWords: 입력 순서가 뒤섞여도 yc 기준 행, x0 기준 좌→우로 정렬한다', () => {
  const words = [
    { text: 'B+', bbox: { x0: 560, y0: 181, x1: 600, y1: 210 } },
    { text: '자료구조', bbox: { x0: 60, y0: 100, x1: 180, y1: 130 } },
    { text: '3', bbox: { x0: 420, y0: 182, x1: 440, y1: 210 } },
    { text: 'A+', bbox: { x0: 560, y0: 101, x1: 600, y1: 131 } },
    { text: '운영체제', bbox: { x0: 60, y0: 180, x1: 180, y1: 210 } },
    { text: '3', bbox: { x0: 420, y0: 102, x1: 440, y1: 130 } },
  ];
  assert.equal(
    reconstructRowsFromWords(words),
    '자료구조\t3\tA+\n운영체제\t3\tB+'
  );
});

test('reconstructRowsFromWords: 한글 단어 사이의 보통 띄어쓰기는 공백 한 칸으로 잇는다', () => {
  const words = [
    { text: '기초', bbox: { x0: 60, y0: 100, x1: 100, y1: 130 } },
    { text: '미적분학', bbox: { x0: 109, y0: 100, x1: 210, y1: 130 } },
    { text: '3', bbox: { x0: 420, y0: 100, x1: 440, y1: 130 } },
    { text: 'A0', bbox: { x0: 560, y0: 100, x1: 600, y1: 130 } },
  ];
  assert.equal(reconstructRowsFromWords(words), '기초 미적분학\t3\tA0');
});

test('reconstructRowsFromWords: 기호·구분선만 있는 잡음 행은 버린다', () => {
  const words = [
    { text: '자료구조', bbox: { x0: 60, y0: 100, x1: 180, y1: 130 } },
    { text: '3', bbox: { x0: 420, y0: 100, x1: 440, y1: 130 } },
    { text: 'A+', bbox: { x0: 560, y0: 100, x1: 600, y1: 130 } },
    { text: '·', bbox: { x0: 300, y0: 150, x1: 306, y1: 156 } },
    { text: '운영체제', bbox: { x0: 60, y0: 190, x1: 180, y1: 220 } },
    { text: '3', bbox: { x0: 420, y0: 190, x1: 440, y1: 220 } },
    { text: 'B+', bbox: { x0: 560, y0: 190, x1: 600, y1: 220 } },
  ];
  const txt = reconstructRowsFromWords(words);
  assert.equal(txt, '자료구조\t3\tA+\n운영체제\t3\tB+');
  const p = parsePortal(txt, ENTRY, FALLBACK);
  assert.equal(p.items.length, 2);
});

test('reconstructRowsFromWords: bbox가 없거나 빈 단어는 무시한다', () => {
  assert.equal(reconstructRowsFromWords([]), '');
  assert.equal(reconstructRowsFromWords(null), '');
  assert.equal(reconstructRowsFromWords([{ text: 'x' }, { text: ' ', bbox: { x0: 0, y0: 0, x1: 1, y1: 1 } }]), '');
});

/* ---------------------------------------------------------------- 다크 모드 판별 */
test('analyzeOcrLuminance: 밝은 배경(라이트 모드)은 dark=false, 흰점 255·어두운 글자 하한을 잡는다', () => {
  const lums = [];
  for (let i = 0; i < 900; i++) lums.push(255);
  for (let i = 0; i < 100; i++) lums.push(20);
  const p = analyzeOcrLuminance(lums);
  assert.equal(p.dark, false);
  assert.equal(p.hi, 255);
  assert.ok(p.lo <= 30 && p.lo >= 10, 'lo=' + p.lo);
});

test('analyzeOcrLuminance: 어두운 배경(에브리타임 다크 모드 #111)은 dark=true로 반전 판정', () => {
  const lums = [];
  for (let i = 0; i < 880; i++) lums.push(17);   // #111111 배경
  for (let i = 0; i < 120; i++) lums.push(238);  // 흰 글자
  const p = analyzeOcrLuminance(lums);
  assert.equal(p.dark, true);
  assert.equal(p.hi, 238);   // 반전 후 흰점 = 원래 배경의 반전(238)
  assert.ok(p.lo <= 30, 'lo=' + p.lo);
});

test('analyzeOcrLuminance: 빈 입력은 안전한 기본값', () => {
  const p = analyzeOcrLuminance([]);
  assert.equal(p.dark, false);
  assert.equal(p.hi, 255);
});

/* ---------------------------------------------------------------- 에브리타임 학점 계산기 표(라이트) */
const ET_TABLE_LIGHT = [
  '학점 계산기',
  '과목명\t학점\t성적\t전공',
  '□ 자료구조\t3\tA+\t✓',
  '□ 운영체제\t3\tA0\t✓',
  '□ 대학영어\t2\tB+\t□',
  '□ 한국사\t2\tC+\t□',
  '□ 봉사활동\t1\tP\t□',
  '□ 일반물리\t3\tF\t□',
  '총 이수학점\t14',
].join('\n');

test('에브리타임 표(라이트): 6과목·학점·등급을 모두 읽고 체크박스 잡음(□ ✓)을 버린다', () => {
  const p = parsePortal(ET_TABLE_LIGHT, ENTRY, FALLBACK);
  assert.equal(p.items.length, 6, JSON.stringify(p.items));
  const got = p.items.map(it => [it.name, it.credits, it.grade]);
  assert.deepEqual(J(got), [
    ['자료구조', 3, 'A+'],
    ['운영체제', 3, 'A'],
    ['대학영어', 2, 'B+'],
    ['한국사', 2, 'C+'],
    ['봉사활동', 1, 'P'],
    ['일반물리', 3, 'F'],
  ]);
});

test('에브리타임 표(라이트): ✓ 체크된 행은 전공 선택과목(main_elec), 빈 □ 행은 free', () => {
  const p = parsePortal(ET_TABLE_LIGHT, ENTRY, FALLBACK);
  assert.equal(p.items[0].cat, 'main_elec');
  assert.equal(p.items[1].cat, 'main_elec');
  assert.equal(p.items[2].cat, 'free');
  assert.equal(p.items[5].cat, 'free');
  assert.ok(!/[□✓]/.test(p.items.map(i => i.name).join(' ')));
});

test('에브리타임 표: 체크 표시 대신 글자 "전공" 열이 와도 과목명에서 빼고 전공으로 분류', () => {
  const txt = [
    '과목명\t학점\t성적\t전공',
    '자료구조\t3\tA+\t전공',
    '데이터베이스\t3.0\tB0\t전공',
    '교양과목\t2\tP\t',
  ].join('\n');
  const p = parsePortal(txt, ENTRY, FALLBACK);
  assert.equal(p.items.length, 3, JSON.stringify(p.items));
  assert.deepEqual(J(p.items.map(i => i.name)), ['자료구조', '데이터베이스', '교양과목']);
  assert.deepEqual(J(p.items.map(i => i.cat)), ['main_elec', 'main_elec', 'free']);
  assert.equal(p.items[1].credits, 3);
  assert.equal(p.items[1].grade, 'B');
});

/* ---------------------------------------------------------------- 에브리타임 학점 계산기 표(다크) : 반전 후 같은 글자 */
const ET_TABLE_DARK = [
  '학점 계산기',
  '과목명\t학점\t성적\t전공',
  '□ 알고리즘\t3\tA+\t✓',
  '□ 컴퓨터구조\t3\tB0\t✓',
  '□ 확률통계\t3\tA0\t□',
  '□ 소프트웨어공학\t3\tC+\t✓',
  '□ 창의설계\t1.5\tP\t□',
].join('\n');

test('에브리타임 표(다크, 반전 후 텍스트): 5과목·소수 학점(1.5)·등급을 읽는다', () => {
  const p = parsePortal(ET_TABLE_DARK, ENTRY, FALLBACK);
  assert.equal(p.items.length, 5, JSON.stringify(p.items));
  assert.deepEqual(J(p.items.map(it => [it.name, it.credits, it.grade])), [
    ['알고리즘', 3, 'A+'],
    ['컴퓨터구조', 3, 'B'],
    ['확률통계', 3, 'A'],
    ['소프트웨어공학', 3, 'C+'],
    ['창의설계', 1.5, 'P'],
  ]);
});

/* ---------------------------------------------------------------- 에브리타임 카드형 */
const ET_CARD = [
  '학점 계산기',
  '2026년 1학기',
  '자료구조\tA+',
  '3학점',
  '운영체제\tB0',
  '3학점 · 전공',
  '알고리즘\tA0',
  '3학점',
  '봉사활동\tP',
  '1학점',
].join('\n');

test('에브리타임 카드형: 과목명·등급 줄 + 아래 "3학점" 줄을 합쳐 읽는다', () => {
  const p = parsePortal(ET_CARD, ENTRY, FALLBACK);
  assert.equal(p.items.length, 4, JSON.stringify(p.items));
  assert.deepEqual(J(p.items.map(it => [it.name, it.credits, it.grade])), [
    ['자료구조', 3, 'A+'],
    ['운영체제', 3, 'B'],
    ['알고리즘', 3, 'A'],
    ['봉사활동', 1, 'P'],
  ]);
  assert.equal(p.items[1].cat, 'main_elec'); // '3학점 · 전공'
  assert.ok(p.items.every(it => it.sem === 'y1s1')); // 2026년 1학기 · 입학 2026 → y1s1
});

test('에브리타임 카드형: "3학점" 줄 다음의 잡음 기호 행이 끼어도 학점을 찾는다', () => {
  const txt = ['자료구조\tA+', '3학점', '·', '운영체제\tB+', '3학점'].join('\n');
  const p = parsePortal(txt, ENTRY, FALLBACK);
  assert.equal(p.items.length, 2);
  assert.equal(p.items[0].credits, 3);
  assert.equal(p.items[1].credits, 3);
});

/* ---------------------------------------------------------------- 포탈 표(테두리 있는 성적표 사진) */
const PORTAL_TABLE = [
  '2026학년도 1학기 성적조회',
  '이수구분\t과목명\t학점\t등급',
  '전공필수\t자료구조\t3\tA+',
  '전공필수\t운영체제\t3\tA0',
  '전공선택\t데이터베이스\t3\tB+',
  '공통교양\t글쓰기\t2\tC+',
  '공통교양\tCAU세미나(1)\t0\tP',
  '자유선택\t교양과목\t3\tF',
].join('\n');

test('포탈 테두리 표: 이수구분·과목명·학점·등급 6과목, 세미나는 0학점 P/NP (기존 동작 회귀 없음)', () => {
  const p = parsePortal(PORTAL_TABLE, ENTRY, FALLBACK);
  assert.equal(p.items.length, 6, JSON.stringify(p.items));
  assert.deepEqual(J(p.items.map(it => [it.name, it.cat, it.credits, it.grade])), [
    ['자료구조', 'main_req', 3, 'A+'],
    ['운영체제', 'main_req', 3, 'A'],
    ['데이터베이스', 'main_elec', 3, 'B+'],
    ['글쓰기', 'liberal', 2, 'C+'],
    ['CAU세미나(1)', 'free', 0, 'P'],
    ['교양과목', 'free', 3, 'F'],
  ]);
  assert.equal(p.items[4].cau, true);
  assert.ok(p.items.every(it => it.sem === 'y1s1'));
});

/* ---------------------------------------------------------------- 등급 OCR 잔흔 */
test('normGrade: AO·A0·AQ·BO·B0·CO·DO·At·N/P·PASS 등 OCR 잔흔을 정상 등급으로', () => {
  assert.equal(normGrade('AO'), 'A');
  assert.equal(normGrade('A0'), 'A');
  assert.equal(normGrade('AQ'), 'A');
  assert.equal(normGrade('BO'), 'B');
  assert.equal(normGrade('B0'), 'B');
  assert.equal(normGrade('CO'), 'C');
  assert.equal(normGrade('DO'), 'D');
  assert.equal(normGrade('At'), 'A+');
  assert.equal(normGrade('A+'), 'A+');
  assert.equal(normGrade('B+'), 'B+');
  assert.equal(normGrade('C+'), 'C+');
  assert.equal(normGrade('D+'), 'D+');
  assert.equal(normGrade('F'), 'F');
  assert.equal(normGrade('N/P'), 'NP');
  assert.equal(normGrade('PASS'), 'P');
  assert.equal(normGrade('NP'), 'NP');
});

test('fixOcrLine: "3 학점"→"3학점", 붙은 학점·등급 분리, A O→A0', () => {
  const out = sandbox.fixOcrLine('자료구조3학점 A O');
  assert.match(out, /자료구조 3학점/);
  assert.match(out, /A0/);
});

test('등급 잔흔이 섞인 에브리타임 행도 과목명·학점이 깨지지 않는다', () => {
  const cases = [
    ['자료구조 3 AO', '자료구조', 3, 'A'],
    ['운영체제 3 AQ', '운영체제', 3, 'A'],
    ['알고리즘 3 At', '알고리즘', 3, 'A+'],
    ['데이터베이스 3 B0', '데이터베이스', 3, 'B'],
    ['네트워크 3 CO', '네트워크', 3, 'C'],
    ['컴파일러 3 DO', '컴파일러', 3, 'D'],
    ['봉사활동 1 N/P', '봉사활동', 1, 'NP'],
    ['특강 1 PASS', '특강', 1, 'P'],
  ];
  for (const [line, name, credits, grade] of cases) {
    const it = parseCourseLine(line, FALLBACK);
    assert.ok(it, 'parsed: ' + line);
    assert.equal(it.name, name, line);
    assert.equal(it.credits, credits, line);
    assert.equal(it.grade, grade, line);
  }
});

test('OCR 아이콘·체크박스 잡음 토큰(› ⋯ | v o [] %)이 붙어도 과목명에 남지 않는다', () => {
  const it1 = parseCourseLine('□ 자료구조 3 A+ ⋯', FALLBACK);
  assert.equal(it1.name, '자료구조');
  const it2 = parseCourseLine('> 운영체제\t3\tB+\tv\t전공', FALLBACK);
  assert.equal(it2.name, '운영체제');
  assert.equal(it2.cat, 'main_elec');
  assert.equal(it2.grade, 'B+');
  assert.ok(isOcrUiNoiseToken('□'));
  assert.ok(isOcrUiNoiseToken('v'));
  assert.ok(isOcrUiNoiseToken('[]'));
  assert.ok(!isOcrUiNoiseToken('3학점'));
  assert.equal(stripOcrSymbols('✓전공'), '전공');
  assert.equal(stripOcrSymbols('·'), '');
});

/* ---------------------------------------------------------------- 학기 헤더 */
test('학기 헤더: "2026년 1학기" / "1학년 1학기" / "2025-2"를 학기 키로', () => {
  const p1 = parsePortal(['2026년 1학기', '자료구조 3 A+'].join('\n'), ENTRY, 'y2s1');
  assert.equal(p1.items[0].sem, 'y1s1');
  const p2 = parsePortal(['1학년 1학기', '자료구조 3 A+'].join('\n'), ENTRY, 'y2s1');
  assert.equal(p2.items[0].sem, 'y1s1');
  const p3 = parsePortal(['2026-2', '자료구조 3 A+'].join('\n'), ENTRY, 'y1s1');
  assert.equal(p3.items[0].sem, 'y1s2');
});

/* ---------------------------------------------------------------- 패스 선택 점수 */
test('scoreParsed/compareParsed: 과목 수가 같으면 이름·등급·학점이 온전한 쪽을 고른다', () => {
  const good = parsePortal(ET_TABLE_LIGHT, ENTRY, FALLBACK);
  const broken = { items: good.items.map(it => ({ name: it.name, credits: it.credits, grade: null, cat: 'free', sem: it.sem })), unknownSem: 0 };
  assert.ok(scoreParsed(good) > scoreParsed(broken));
  const picked = compareParsed({ parsed: broken, score: scoreParsed(broken) }, { parsed: good, score: scoreParsed(good) });
  assert.equal(picked.parsed, good);
  const fewer = { parsed: { items: good.items.slice(0, 2) }, score: 999 };
  assert.equal(compareParsed({ parsed: good, score: scoreParsed(good) }, fewer).parsed, good);
});

test('estimateExpectedCourses: OCR 단어들에서 등급 토큰 수로 기대 과목 수를 추정', () => {
  const words = [
    { text: '과목명' }, { text: '학점' }, { text: '성적' }, { text: '전공' },
    { text: '자료구조' }, { text: '3' }, { text: 'A+' }, { text: '✓' },
    { text: '운영체제' }, { text: '3' }, { text: 'A0' }, { text: '□' },
    { text: '봉사활동' }, { text: '1' }, { text: 'P' }, { text: '총' }, { text: '이수학점' },
  ];
  assert.equal(estimateExpectedCourses(words), 3);
});

/* ---------------------------------------------------------------- 실제 OCR 잔흔 보정 (필드 테스트에서 나온 것들) */
test('tidyOcrCourseName: OCR이 한글 음절 사이에 넣은 공백을 합친다 (영문·한글 경계 공백은 유지)', () => {
  assert.equal(tidyOcrCourseName('자 료 구조'), '자료구조');
  assert.equal(tidyOcrCourseName('대 학 영어'), '대학영어');
  assert.equal(tidyOcrCourseName('일 반 물리'), '일반물리');
  assert.equal(tidyOcrCourseName('봉사 활동'), '봉사활동');
  assert.equal(tidyOcrCourseName('Communication in English'), 'Communication in English');
  assert.equal(tidyOcrCourseName('Python 기초'), 'Python 기초');
  assert.equal(tidyOcrCourseName(''), '');
});

test('parseCourseLine: 음절 공백이 낀 이름도 붙여서 저장', () => {
  const it = parseCourseLine('자 료 구조\t3\tA+', FALLBACK);
  assert.equal(it.name, '자료구조');
  assert.equal(it.credits, 3);
  assert.equal(it.grade, 'A+');
});

test('parseCourseLine: 다크 모드 체크표시가 "Vv"로 읽혀도 과목명에서 빼고 전공 체크로 인식', () => {
  const it = parseCourseLine('알고리즘 3 A+ Vv', FALLBACK);
  assert.equal(it.name, '알고리즘');
  assert.equal(it.cat, 'main_elec');
  assert.equal(it.grade, 'A+');
  assert.ok(isOcrUiNoiseToken('Vv'));
  assert.ok(isOcrUiNoiseToken('vv'));
  assert.ok(isOcrUiNoiseToken('VV'));
});

test('OCR 등급 혼동 보정: 80→B · 8+→B+ · E→F · :→F · OF→F', () => {
  let it = parseCourseLine('컴퓨터구조 3 80', FALLBACK);
  assert.equal(it.grade, 'B');
  it = parseCourseLine('데이터베이스 3 8+', FALLBACK);
  assert.equal(it.grade, 'B+');
  it = parseCourseLine('음악감상 3 :', FALLBACK);
  assert.equal(it.grade, 'F');
  it = parseCourseLine('음악감상 3 E', FALLBACK);
  assert.equal(it.grade, 'F');
  it = parseCourseLine('음악감상 3 OF', FALLBACK);
  assert.equal(it.grade, 'F');
  // 다른 과목명·학점은 그대로
  assert.equal(it.credits, 3);
  assert.equal(it.name, '음악감상');
});

test('이수구분이 깨진 "자유석:" 토큰: 과목명에서 빼고 free로 분류', () => {
  const it = parseCourseLine('자유석: _ 음악감상 3 OF', FALLBACK);
  assert.equal(it.name, '음악감상');
  assert.equal(it.cat, 'free');
  assert.equal(it.grade, 'F');
  assert.equal(it.credits, 3);
});

test('scoreParsed: OCR 잡음 문자가 낀 이름은 같은 과목 수라도 감점 → 깨끗한 패스 후보를 고른다', () => {
  const clean = { items: [{ name: '음악감상', credits: 3, grade: 'F', cat: 'free' }] };
  const noisy = { items: [{ name: '자유석: _ 음악감상', credits: 3, grade: 'F', cat: 'free' }] };
  assert.ok(scoreParsed(clean) > scoreParsed(noisy));
  const picked = compareParsed({ parsed: noisy, score: scoreParsed(noisy) }, { parsed: clean, score: scoreParsed(clean) });
  assert.equal(picked.parsed, clean);
});
