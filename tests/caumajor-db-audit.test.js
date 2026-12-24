'use strict';
/* CAU Major Pro — 96개 학과 3,112과목 DB · 최소 이수학점(minCredits) · 학과별 필수 과목 패널 검색/필터 단위 테스트
   실행: node --test tests/caumajor-db-audit.test.js */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const db = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'cau-courses.json'), 'utf8'));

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

const sandbox = {};
vm.createContext(sandbox);
vm.runInContext(
  extractFunction('fmtCr') + '\n' +
  extractFunction('dpSearchNorm') + '\n' +
  extractFunction('dpFilterDepts') + '\n' +
  extractFunction('dpFilterCourses') + '\n' +
  extractFunction('mcText') + '\n' +
  'this.dpSearchNorm = dpSearchNorm; this.dpFilterDepts = dpFilterDepts; this.dpFilterCourses = dpFilterCourses; this.mcText = mcText;',
  sandbox
);
const { dpSearchNorm, dpFilterDepts, dpFilterCourses, mcText } = sandbox;

/* ---------- 1. DB 무결성 ---------- */
test('cau-courses.json — 96개 학과 · 3,112과목 · 전필 653 / 전선 2,169 / 전기 290', () => {
  assert.equal(db.departments.length, 96);
  let total = 0;
  const cat = { 전필: 0, 전선: 0, 전기: 0 };
  const cov = { full: 0, partial: 0, unavailable: 0 };
  for (const dep of db.departments) {
    assert.ok(dep.id && typeof dep.id === 'string', 'dept id');
    assert.ok(dep.name && typeof dep.name === 'string', 'dept name: ' + dep.id);
    assert.ok(dep.college && typeof dep.college === 'string', 'dept college: ' + dep.id);
    assert.ok(Array.isArray(dep.courses), 'courses array: ' + dep.id);
    assert.ok(cov[dep.coverage] != null, 'coverage value: ' + dep.id + ' = ' + dep.coverage);
    cov[dep.coverage]++;
    total += dep.courses.length;
    for (const c of dep.courses) {
      assert.ok(c.name && typeof c.name === 'string', 'course name in ' + dep.id);
      assert.ok(cat[c.category] != null, 'category ' + c.category + ' in ' + dep.id);
      cat[c.category]++;
      assert.ok(c.credits === null || typeof c.credits === 'number', 'credits type in ' + dep.id + ' ' + c.name);
    }
  }
  assert.equal(total, 3112);
  assert.deepEqual(cat, { 전필: 653, 전선: 2169, 전기: 290 });
  assert.deepEqual(cov, { full: 76, partial: 11, unavailable: 9 });
  // meta.stats 와 실제 집계 일치
  const st = db.meta.stats;
  assert.equal(st.departments, 96);
  assert.equal(st.totalCourses, 3112);
  assert.equal(st.count_전필, 653);
  assert.equal(st.count_전선, 2169);
  assert.equal(st.count_전기, 290);
  assert.equal(st.departmentsFull, 76);
  assert.equal(st.departmentsPartial, 11);
  assert.equal(st.departmentsUnavailable, 9);
  // 학과 id 중복 없음
  assert.equal(new Set(db.departments.map(d => d.id)).size, 96);
});

test('cau-courses.json — 96/96 학과 minCredits(2026 기준) 무결성', () => {
  const numOrNull = ['totalGrad', 'mainMin', 'mainDeep', 'mainReq', 'mainReqMin', 'mainElec', 'mainBase', 'dblBase', 'dblReq', 'dblElec', 'dblTotal'];
  assert.equal(db.departments.filter(d => d.minCredits).length, 96);
  for (const dep of db.departments) {
    const mc = dep.minCredits;
    assert.ok(mc && typeof mc === 'object', 'minCredits: ' + dep.id);
    assert.equal(mc.basisYear, '2026', 'basisYear 2026: ' + dep.id);
    assert.equal(typeof mc.libMin, 'number', 'libMin number: ' + dep.id);
    for (const k of numOrNull) {
      assert.ok(mc[k] === null || typeof mc[k] === 'number', k + ' type in ' + dep.id);
    }
    assert.match(String(mc.sourceUrl), /^https?:\/\//, 'sourceUrl: ' + dep.id);
    assert.match(String(mc.dblSourceUrl), /^https?:\/\//, 'dblSourceUrl: ' + dep.id);
    assert.ok(typeof mc.note === 'string' && mc.note.includes('확인'), 'note disclaimer: ' + dep.id);
    // 복전 기준이 있으면 전필·전선·전기 숫자도 함께 있거나 null
    if (mc.dblTotal != null) {
      assert.equal(typeof mc.dblReq, 'number', 'dblReq: ' + dep.id);
      assert.equal(typeof mc.dblElec, 'number', 'dblElec: ' + dep.id);
    }
  }
  // biz_gfin: 2026 공식 기준 mainBase 18학점 · noDouble
  const gfin = db.departments.find(d => d.id === 'biz_gfin');
  assert.equal(gfin.minCredits.mainBase, 18);
  assert.equal(gfin.minCredits.mainReq, 39);
  assert.equal(gfin.minCredits.dblTotal, null);
});

test('cau-courses.json — 교필(공통교양) 기준 8개 과목(7과목 중 공학/비공학 택1) 2학점', () => {
  const cc = db.genEd.commonCourses;
  assert.equal(cc.length, 8);
  for (const c of cc) {
    assert.equal(c.credits, 2, c.name);
    assert.ok(c.name && c.code);
  }
  const names = cc.map(c => c.name);
  for (const n of ['글쓰기', 'Communication in English', '창의와소통', '앙트레프레너십시대의회계', '한국사', 'ACT']) {
    assert.ok(names.includes(n), '교필 누락: ' + n);
  }
  assert.ok(names.includes('컴퓨팅사고와인공지능리터러시'));
  assert.ok(names.includes('AI시대문제해결을위한디자인사고'));
});

/* ---------- 2. 공백·대소문자 무시 검색/필터 (index.html 순수 함수) ---------- */
test('dpSearchNorm — 공백 제거 + 소문자 정규화', () => {
  assert.equal(dpSearchNorm('  Communication  In ENGLISH '), 'communicationinenglish');
  assert.equal(dpSearchNorm('컴퓨팅 사고 와 인공지능'), '컴퓨팅사고와인공지능');
  assert.equal(dpSearchNorm(null), '');
});

test('dpFilterDepts — 학과명/단과대학/학과 id 공백·대소문자 무시 검색', () => {
  const all = db.departments;
  assert.equal(dpFilterDepts(all, '').length, 96);
  assert.ok(dpFilterDepts(all, '소프트 웨어').some(d => d.id === 'sw_sw'), '띄어쓰기 무시');
  assert.ok(dpFilterDepts(all, '  SW_AI ').some(d => d.id === 'sw_ai'), '대소문자·공백 무시 id');
  assert.ok(dpFilterDepts(all, '경영 경제').some(d => d.id === 'biz_man'), '단과대학명 매칭');
  assert.ok(dpFilterDepts(all, '심리').some(d => d.id === 'soc_psy'));
  assert.equal(dpFilterDepts(all, '존재하지않는학과zzz').length, 0);
});

test('dpFilterCourses — 교필 + 학과 과목, 필터(전체/교필/전필/전선/전기)와 공백·대소문자 무시 검색', () => {
  const sw = db.departments.find(d => d.id === 'sw_sw');
  const all = dpFilterCourses(db.genEd, sw.courses, 'all', '');
  assert.equal(all.counts['교필'], 8);
  assert.equal(all.total, 8 + sw.courses.length);
  assert.equal(all.rows.length, all.total);
  // 교필 필터
  const genOnly = dpFilterCourses(db.genEd, sw.courses, '교필', '');
  assert.equal(genOnly.rows.length, 8);
  assert.ok(genOnly.rows.every(r => r.cat === '교필' && r.type === 'gen'));
  // 전필 필터
  const req = dpFilterCourses(db.genEd, sw.courses, '전필', '');
  assert.ok(req.rows.length > 0);
  assert.ok(req.rows.every(r => r.cat === '전필'));
  assert.equal(req.rows.length, all.counts['전필']);
  // 공백·대소문자 무시 과목명 검색
  const q1 = dpFilterCourses(db.genEd, sw.courses, 'all', 'communication in ENGLISH');
  assert.ok(q1.rows.some(r => r.name === 'Communication in English'));
  const q2 = dpFilterCourses(db.genEd, sw.courses, 'all', '컴퓨팅 사고');
  assert.ok(q2.rows.some(r => r.name === '컴퓨팅사고와인공지능리터러시'));
  // 학수번호 검색
  const q3 = dpFilterCourses(db.genEd, sw.courses, 'all', String(db.genEd.commonCourses[0].code));
  assert.ok(q3.rows.some(r => r.code === db.genEd.commonCourses[0].code));
  // 결과 없음
  const none = dpFilterCourses(db.genEd, sw.courses, 'all', '없는과목검색어zzz');
  assert.equal(none.rows.length, 0);
  // 미수록 학과(과목 0) — 교필은 항상 나오고 전필/전선/전기는 0
  const emptyDep = db.departments.find(d => d.coverage === 'unavailable');
  const em = dpFilterCourses(db.genEd, emptyDep.courses, 'all', '');
  assert.equal(em.rows.length, 8);
  assert.equal(em.counts['전필'], 0);
  assert.equal(em.counts['전선'], 0);
  assert.equal(em.counts['전기'], 0);
});

test('mcText — 공개되지 않은 값은 —, 숫자는 N학점', () => {
  assert.equal(mcText(null), '—');
  assert.equal(mcText(undefined), '—');
  assert.equal(mcText(18), '18학점');
  assert.equal(mcText(45), '45학점');
  assert.equal(mcText(132), '132학점');
});

/* ---------- 3. 앱 코드와 DB 동기화 ---------- */
test('index.html MAJORS 96개 학과 id가 DB와 1:1 일치 · biz_gfin 전공기초 18학점 정렬', () => {
  const m = html.match(/var MAJORS = \[([\s\S]*?)\n  \];/);
  assert.ok(m, 'MAJORS array');
  const majors = {};
  for (const line of m[1].split('\n')) {
    const t = line.trim();
    if (!t.startsWith('M(')) continue;
    const mm = t.match(/M\('([^']+)','([^']+)','([^']+)',([^,]+),([^,]+),([^,]+),([^,)]+)/);
    assert.ok(mm, 'parse M() line: ' + t.slice(0, 80));
    majors[mm[1]] = { college: mm[2], name: mm[3], base: mm[4], req: mm[5], elec: mm[6], total: mm[7] };
  }
  const dbIds = db.departments.map(d => d.id).sort();
  assert.deepEqual(Object.keys(majors).sort(), dbIds);
  assert.equal(majors.biz_gfin.base, '18');
  assert.equal(majors.biz_gfin.req, '39');
});

/* ---------- 4. PART A 정적 UI·SEO·에셋 ---------- */
test('📚 학과별 필수 과목 퀵 버튼 + 전용 모달(검색·필터·초기화·접근성) 마크업 존재', () => {
  assert.ok(html.includes('data-act="open-dept-panel"'));
  assert.ok(html.includes('📚 학과별 필수 과목'));
  assert.ok(html.includes('id="deptModal"'));
  assert.ok(html.includes('role="dialog"') && html.includes('aria-modal="true"'));
  assert.ok(html.includes('id="dpDeptSearch"'));
  assert.ok(html.includes('data-act="dp-reset-filters"'));
  assert.ok(html.includes('data-act="dp-cat"'));
  // 5개 탭 + 졸업요건 탭 모두에서 퀵 버튼이 보이도록 탭 패널 밖(subtabs 아래)에 있음
  const quickIdx = html.indexOf('id="deptQuickBar"');
  const gradesIdx = html.indexOf('id="panel-grades"');
  assert.ok(quickIdx > 0 && quickIdx < gradesIdx, 'quick bar sits above all tab panels');
  // 렌더 함수들이 존재
  for (const fn of ['openDeptPanel', 'closeDeptPanel', 'renderDeptPanelDeptList', 'renderDeptPanelDetail', 'renderDeptPanelCourseList', 'dpFilterCourses', 'dpFilterDepts']) {
    assert.ok(html.includes('function ' + fn + '('), 'function ' + fn);
  }
  assert.ok(html.includes("data-act=\\\"dp-reset-filters\\\"") || html.includes('data-act="dp-reset-filters"'));
  assert.ok(html.includes('2026 기준 · 참고용, 최종 확인은 학과 사무실·포털') || html.includes("기준 · 참고용, 최종 확인은 학과 사무실·포털"));
});

test('SEO·공유 메타데이터 — canonical/og:image/twitter/JSON-LD/아이콘/robots/sitemap/vercel 헤더', () => {
  const head = html.slice(0, html.indexOf('</head>'));
  assert.ok(head.includes('<link rel="canonical" href="https://cau.choiyongho.kr/">'));
  assert.ok(head.includes('property="og:url" content="https://cau.choiyongho.kr/"'));
  assert.ok(head.includes('property="og:image" content="https://cau.choiyongho.kr/og-image.png"'));
  assert.ok(head.includes('name="twitter:card" content="summary_large_image"'));
  assert.ok(head.includes('rel="apple-touch-icon"'));
  assert.ok(head.includes('href="/favicon.svg"'));
  assert.ok(head.includes('rel="icon" type="image/png" sizes="32x32" href="/favicon-32.png"'));
  assert.ok(head.includes('"@type":"WebApplication"'));
  assert.ok(head.includes('"@type":"WebSite"'));
  assert.ok(head.includes('application/ld+json'));
  // h1 정확히 1개
  assert.equal((html.match(/<h1[\s>]/g) || []).length, 1);
  // robots · sitemap 도메인 통일
  const robots = fs.readFileSync(path.join(ROOT, 'robots.txt'), 'utf8');
  const sitemap = fs.readFileSync(path.join(ROOT, 'sitemap.xml'), 'utf8');
  assert.ok(robots.includes('Sitemap: https://cau.choiyongho.kr/sitemap.xml'));
  assert.ok(sitemap.includes('<loc>https://cau.choiyongho.kr/</loc>'));
  // vercel.json 헤더
  const vc = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'));
  const allHeaders = {};
  for (const h of vc.headers || []) for (const kv of h.headers) allHeaders[kv.key] = kv.value;
  assert.equal(allHeaders['X-Content-Type-Options'], 'nosniff');
  assert.ok(allHeaders['Referrer-Policy']);
  assert.ok(allHeaders['Permissions-Policy']);
  assert.ok(vc.headers.some(h => h.source === '/' && h.headers.some(x => x.key === 'Cache-Control')));
  assert.ok(vc.headers.some(h => h.source.startsWith('/data/')));
});

test('정적 에셋 존재 — favicon.svg · favicon-32.png(32×32) · apple-touch-icon.png(180×180) · og-image.png(1200×630)', () => {
  function pngSize(p) {
    const buf = fs.readFileSync(p);
    assert.equal(buf.slice(1, 4).toString('ascii'), 'PNG', p);
    return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
  }
  assert.ok(fs.readFileSync(path.join(ROOT, 'favicon.svg'), 'utf8').includes('<svg'));
  assert.deepEqual(pngSize(path.join(ROOT, 'favicon-32.png')), { w: 32, h: 32 });
  assert.deepEqual(pngSize(path.join(ROOT, 'apple-touch-icon.png')), { w: 180, h: 180 });
  assert.deepEqual(pngSize(path.join(ROOT, 'og-image.png')), { w: 1200, h: 630 });
});

test('접근성·모션·포커스 — focus-visible 링, prefers-reduced-motion, aria 속성', () => {
  assert.ok(html.includes('prefers-reduced-motion: reduce'));
  assert.ok(html.includes(':focus-visible'));
  assert.ok(html.includes('aria-label="학과 검색"'));
  assert.ok(html.includes('aria-label="과목 검색"'));
  assert.ok(html.includes('aria-pressed='));
  assert.ok(html.includes("e.key === 'Escape' && ui.deptPanelOpen"));
});

test('오래된 수치(1,772과목) 잔존 없음 — 3,112과목으로 통일', () => {
  assert.ok(!html.includes('1,772'));
  assert.ok(html.includes('3,112과목'));
});
