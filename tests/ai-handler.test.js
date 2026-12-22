'use strict';
/* /api/ai 핸들러 단위 테스트 (Mock req/res · Mock fetch · 외부 네트워크 없음)
   실행: node --test tests/ai-handler.test.js */
const test = require('node:test');
const assert = require('node:assert/strict');
const handler = require('../api/ai');

const ENV_KEYS = ['AI_PROVIDER', 'AI_MODEL', 'AI_BASE_URL', 'AI_API_KEY', 'AI_TIMEOUT_MS',
  'OPENAI_API_KEY', 'OPENAI_MODEL', 'GEMINI_API_KEY', 'GEMINI_MODEL',
  'ANTHROPIC_API_KEY', 'ANTHROPIC_MODEL', 'CUSTOM_MODEL'];

function clearEnv() { for (const k of ENV_KEYS) delete process.env[k]; }

async function call(method, body) {
  const headers = {};
  const res = {
    statusCode: 0,
    setHeader(k, v) { headers[k] = v; },
    end(s) { this.raw = s; }
  };
  const req = { method, body, url: '/api/ai' };
  await handler(req, res);
  return { status: res.statusCode, json: JSON.parse(res.raw || 'null'), headers };
}

test.beforeEach(() => { clearEnv(); delete global.fetch; });
test.after(() => { clearEnv(); });

test('GET /api/ai — 키가 없으면 local 상태만 반환', async () => {
  const r = await call('GET');
  assert.equal(r.status, 200);
  assert.equal(r.json.ok, true);
  assert.equal(r.json.configured, false);
  assert.equal(r.json.provider, 'local');
  assert.equal(r.json.model, null);
  assert.equal(r.json.fallback, true);
});

test('POST /api/ai — 키가 없으면 즉시 local 폴백(answer:null), fetch 미호출', async () => {
  let called = 0;
  global.fetch = async () => { called++; return { ok: true, json: async () => ({}) }; };
  const r = await call('POST', { question: '지금 평점으로 1지망 가능할까?', context: { gpa: 3.5 } });
  assert.equal(r.status, 200);
  assert.equal(r.json.ok, true);
  assert.equal(r.json.provider, 'local');
  assert.equal(r.json.fallback, true);
  assert.equal(r.json.answer, null);
  assert.equal(called, 0);
});

test('POST /api/ai — question 누락 시 400', async () => {
  const r = await call('POST', {});
  assert.equal(r.status, 400);
  assert.equal(r.json.ok, false);
  assert.equal(r.json.reason, 'missing_question');
});

test('POST /api/ai — OpenAI 설정 시 맞춤 답변 반환 (키 비노출)', async () => {
  process.env.OPENAI_API_KEY = 'sk-test-secret-key';
  let seen = null;
  global.fetch = async (url, init) => {
    seen = { url, init };
    return { ok: true, status: 200, async json() { return { choices: [{ message: { content: '맞춤 답변입니다.' } }] }; } };
  };
  const r = await call('POST', {
    question: '학점포기 하면 평점 오르나요?',
    context: { gpa: 3.4, creditAbandon: { eligible: false, requiredSemesters: 7 }, localAnswer: 'LOCAL_ANS_XYZ' },
    history: [{ role: 'user', content: '안녕' }, { role: 'assistant', content: '안녕하세요' }]
  });
  assert.equal(r.status, 200);
  assert.equal(r.json.ok, true);
  assert.equal(r.json.engine, 'llm');
  assert.equal(r.json.provider, 'openai');
  assert.equal(r.json.model, 'gpt-4o-mini');
  assert.equal(r.json.fallback, false);
  assert.equal(r.json.answer, '맞춤 답변입니다.');
  assert.equal(JSON.stringify(r.json).includes('sk-test-secret-key'), false);
  assert.equal(seen.url, 'https://api.openai.com/v1/chat/completions');
  const body = JSON.parse(seen.init.body);
  assert.equal(body.model, 'gpt-4o-mini');
  assert.match(body.messages[0].content, /제20조의2/);
  assert.match(body.messages[0].content, /취득학점 포기제도/);
  assert.match(body.messages[body.messages.length - 1].content, /학점포기 하면 평점 오르나요/);
  assert.equal((body.messages[body.messages.length - 1].content.match(/LOCAL_ANS_XYZ/g) || []).length, 1);
});

test('POST /api/ai — LLM 실패(500) 시 local 폴백, 에러 원문 없음', async () => {
  process.env.OPENAI_API_KEY = 'sk-test-secret-key';
  global.fetch = async () => ({ ok: false, status: 500, async json() { return { error: 'internal secret stack' }; } });
  const r = await call('POST', { question: '질문', context: { gpa: 3.4 } });
  assert.equal(r.status, 200);
  assert.equal(r.json.ok, true);
  assert.equal(r.json.provider, 'local');
  assert.equal(r.json.fallback, true);
  assert.equal(r.json.answer, null);
  assert.equal(JSON.stringify(r.json).includes('internal secret'), false);
});

test('POST /api/ai — 긴 질문(500자)·컨텍스트 폭탄 길이 제한', async () => {
  process.env.OPENAI_API_KEY = 'sk-test-secret-key';
  let sentBody = null;
  global.fetch = async (url, init) => {
    sentBody = JSON.parse(init.body);
    return { ok: true, status: 200, async json() { return { choices: [{ message: { content: 'ok' } }] }; } };
  };
  const huge = { blob: '가'.repeat(20000), nested: { x: Array(100).fill('나'.repeat(1000)) } };
  const r = await call('POST', { question: '질'.repeat(1200), context: huge });
  assert.equal(r.status, 200);
  assert.equal(r.json.answer, 'ok');
  const userMsg = sentBody.messages[sentBody.messages.length - 1].content;
  assert.ok(userMsg.length < 14000);
  assert.match(userMsg, /^질문: 질{500}\n/);
});
