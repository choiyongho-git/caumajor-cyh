'use strict';
/* 취득학점 포기 + 재수강 동시 시뮬레이션 — 순수 로직 단위 테스트
   실행: node --test tests/abandon-combined.test.js (또는 node --test tests/)
   index.html 원문에서 순수 함수 2개(abandonCombineScenarios, abandonResolveSelection)를
   추출해 VM 샌드박스에서 평가한다(DOM 불필요). */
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

const sandbox = {};
vm.createContext(sandbox);
vm.runInContext(
  extractFunction('abandonCombineScenarios') + '\n' +
  extractFunction('abandonResolveSelection') + '\n' +
  extractFunction('retakeSimCalc') + '\n' +
  'this.combine = abandonCombineScenarios; this.resolve = abandonResolveSelection; this.retakeSim = retakeSimCalc;',
  sandbox
);
const combine = sandbox.combine;
const resolve = sandbox.resolve;
const retakeSim = sandbox.retakeSim;

test('4가지 시나리오 — 현재 / 포기만 / 재수강만 / 동시 적용 (셋째 자리 버림 수동 검산)', () => {
  // 가상 샘플: 교필 C+(2) · 교양 C(3) · 전공선택 D+(3) · 전공필수 C+(3) ·
  //            전공선택 A(3) · 전공선택 B+(3) · 전공선택 A+(3) · 자유선택 B(3)
  // s2 = 5*2 + 4*3 + 3*3 + 5*3 + 8*3 + 7*3 + 9*3 + 6*3 = 10+12+9+15+24+21+27+18 = 136
  // den = 2+3+3+3+3+3+3+3 = 23 → 136 / (2*23) = 2.9565 → 버림 2.95
  const before = { gpa: 2.95, den: 23, s2: 136 };
  const sim = combine(before, 23, 5, 45,
    { s2: 12, den: 3, earned: 3, lib: 3 }, // 교양 C(3학점) 포기
    { s2: 15, earned: 0, lib: 0 });          // 전공선택 D+(3학점) → A(4.0) 재수강: (8-3)*3=15
  assert.equal(sim.cur.gpa, 2.95);
  assert.equal(sim.cur.delta, 0);
  assert.equal(sim.cur.den, 23);
  assert.equal(sim.cur.earned, 23);
  assert.equal(sim.cur.gradCredit, 23);
  // 포기만: (136-12) / (2*(23-3)) = 124/40 = 3.10
  assert.equal(sim.onlyAb.gpa, 3.10);
  assert.equal(sim.onlyAb.delta, 0.15);
  assert.equal(sim.onlyAb.den, 20);
  assert.equal(sim.onlyAb.earned, 20);
  assert.equal(sim.onlyAb.gradCredit, 20);
  // 재수강만: (136+15) / (2*23) = 151/46 = 3.2826 → 버림 3.28
  assert.equal(sim.onlyRt.gpa, 3.28);
  assert.equal(sim.onlyRt.delta, 0.33);
  assert.equal(sim.onlyRt.den, 23);
  assert.equal(sim.onlyRt.earned, 23);
  assert.equal(sim.onlyRt.gradCredit, 23);
  // 동시 적용: (136-12+15) / (2*20) = 139/40 = 3.475 → 버림 3.47 (반올림 3.48 아님)
  assert.equal(sim.both.gpa, 3.47);
  assert.equal(sim.both.delta, 0.52);
  assert.equal(sim.both.den, 20);
  assert.equal(sim.both.earned, 20);
  assert.equal(sim.both.gradCredit, 20);
});

test('F 과목 재수강 → 이수학점 취득 + 교양 45학점 상한 재계산', () => {
  const before = { gpa: 3.0, den: 10, s2: 60 };
  // 현재 earned 10, 교양 46(상한 45 초과 1 → 졸업인정 9)
  const sim = combine(before, 10, 46, 45,
    { s2: 0, den: 0, earned: 0, lib: 0 },
    { s2: 8, earned: 3, lib: 3 }); // F 3학점 → A(4.0): s2 +8, 이수학점 +3
  assert.equal(sim.cur.gradCredit, 9);
  assert.equal(sim.both.den, 10);
  assert.equal(sim.both.earned, 13);
  assert.equal(sim.both.gradCredit, 13 - (49 - 45)); // 9
  assert.equal(sim.both.gpa, 3.40); // 68 / 20 = 3.40
});

test('같은 과목 포기+재수강 동시 선택 불가 · 최대 6학점 · 불가 과목 제외', () => {
  const rows = [
    { id: 'a', ok: true, credits: 3, canRetake: true },
    { id: 'b', ok: true, credits: 3, canRetake: true },
    { id: 'c', ok: false, credits: 2, canRetake: true }, // 교필(포기 불가, 재수강 가능)
    { id: 'd', ok: true, credits: 3, canRetake: false }, // B+(재수강 불가)
    { id: 'e', ok: true, credits: 3, canRetake: true }
  ];
  const r1 = resolve(rows, ['a', 'd', 'e'], ['a', 'b', 'c', 'd'], 6);
  // 재수강 유효 선택: 'a', 'b', 'c' ('d' 는 canRetake=false 라 제외 → rtDropped 1)
  // 포기: 'a' 는 재수강 선택과 겹쳐 제외(상호 배제·재수강 우선), 'd' + 'e' = 6학점은 허용
  assert.deepEqual(Array.from(r1.ab), ['d', 'e']);
  assert.equal(r1.usedCr, 6);
  assert.equal(r1.abDropped, 1);
  assert.deepEqual(Array.from(r1.rt), ['a', 'b', 'c']);
  assert.equal(r1.rtDropped, 1);
  // 불가 과목은 포기 선택에서 제외
  const r2 = resolve(rows, ['c'], [], 6);
  assert.equal(r2.ab.length, 0);
  assert.equal(r2.abDropped, 1);
  // 최대 6학점 상한
  const r3 = resolve(rows, ['a', 'b', 'd'], [], 6);
  assert.deepEqual(Array.from(r3.ab), ['a', 'b']);
  assert.equal(r3.usedCr, 6);
  assert.equal(r3.abDropped, 1);
});

test('retakeSimCalc — 목표 성적 A(4.0)/B+(3.5)/B0(3.0) · F→취득학점 상승 · 셋째 자리 버림 (수동 검산)', () => {
  // 샘플: C+(2.5·3학점·이수) + F(0·3학점·미이수) + B+(3.5·3학점) + A+(4.5·3학점)
  // s2 = 15 + 0 + 21 + 27 = 63, den = 12 → 63/24 = 2.625 → 버림 2.62 · 취득 9학점
  const cur = { gpa: null, s2: 63, den: 12, earned: 9, lib: 0, libMax: 45 };
  const sel = [
    { pts: 2.5, credits: 3, earned: 3, isLib: false }, // C+ → 재수강(이수학점 변화 없음)
    { pts: 0.0, credits: 3, earned: 0, isLib: true }   // F → 재수강(이수학점 +3)
  ];
  const a = retakeSim(cur, sel, { pts2: 8 });
  // A: (8-5)*3 + 8*3 = 9+24 = 33 → (63+33)/24 = 4.00
  assert.equal(a.cur.gpa, 2.62);
  assert.equal(a.after.gpa, 4.00);
  assert.equal(a.after.delta, 1.38);
  assert.equal(a.after.earned, 12);
  assert.equal(a.after.gradCredit, 12);
  // B+: (7-5)*3 + 7*3 = 27 → 90/24 = 3.75
  const bp = retakeSim(cur, sel, { pts2: 7 });
  assert.equal(bp.after.gpa, 3.75);
  assert.equal(bp.after.delta, 1.13);
  assert.equal(bp.after.earned, 12);
  // B0: (6-5)*3 + 6*3 = 21 → 84/24 = 3.50
  const b0 = retakeSim(cur, sel, { pts2: 6 });
  assert.equal(b0.after.gpa, 3.50);
  assert.equal(b0.after.delta, 0.88);
  assert.equal(b0.after.earned, 12);
});

test('retakeSimCalc — 선택 없음(현재 유지) · 교양 45학점 상한 재계산', () => {
  const cur = { gpa: null, s2: 60, den: 10, earned: 10, lib: 45, libMax: 45 }; // 6.0/2 = 3.00
  const empty = retakeSim(cur, [], { pts2: 8 });
  assert.equal(empty.after.gpa, 3.0);
  assert.equal(empty.after.delta, 0);
  assert.equal(empty.after.earned, 10);
  assert.equal(empty.after.gradCredit, 10);
  // 교양 F(3학점) → A: earned 13, lib 48(상한 45 초과 3) → 졸업인정 10학점 유지 · 평점 (60+24)/20 = 4.20
  const fLib = retakeSim(cur, [{ pts: 0, credits: 3, earned: 0, isLib: true }], { pts2: 8 });
  assert.equal(fLib.after.earned, 13);
  assert.equal(fLib.after.gradCredit, 10);
  assert.equal(fLib.after.gpa, 4.20);
  assert.equal(fLib.after.delta, 1.20);
});
