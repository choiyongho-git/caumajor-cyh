'use strict';
/* /api/reviews 핸들러 단위 테스트 (Mock req/res · Mock fetch · 외부 네트워크 없음)
   실행: node --test tests/reviews-handler.test.js */
const test = require('node:test');
const assert = require('node:assert/strict');
const handler = require('../api/reviews');

const ENV_KEYS = ['KV_REST_API_URL', 'KV_REST_API_TOKEN', 'UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN',
  'NOTIFY_WEBHOOK_URL', 'RESEND_API_KEY', 'NOTIFY_TO_EMAIL', 'NOTIFY_FROM_EMAIL'];

function clearEnv() { for (const k of ENV_KEYS) delete process.env[k]; }
function setEnv() { process.env.KV_REST_API_URL = 'https://fake-upstash.example'; process.env.KV_REST_API_TOKEN = 'fake-token'; }

function makeStore() {
  return { rows: [], hour: 0, coolBlocked: false, calls: [] };
}

function installFetch(store, extra) {
  const calls = [];
  global.fetch = async function (url, opts) {
    const body = JSON.parse(opts.body || 'null');
    calls.push({ url: String(url), body, headers: opts.headers || {} });
    if (extra && extra[url]) return extra[url](body, opts);
    const run = (cmd) => {
      const op = String(cmd[0]).toUpperCase();
      if (op === 'LRANGE') return store.rows.slice(0, 200);
      if (op === 'SET') return store.coolBlocked ? null : 'OK';
      if (op === 'TTL') return 7;
      if (op === 'INCR') { store.hour += 1; return store.hour; }
      if (op === 'EXPIRE') return 1;
      if (op === 'LPUSH') { store.rows.unshift(cmd[2]); store.rows = store.rows.slice(0, 200); return store.rows.length; }
      if (op === 'LREM') { const i = store.rows.indexOf(cmd[3]); if (i >= 0) store.rows.splice(i, 1); return i >= 0 ? 1 : 0; }
      return null;
    };
    const isMulti = String(url).endsWith('/multi-exec');
    const result = isMulti ? body.map(run).map((r) => ({ result: r })) : run(body);
    return { ok: true, status: 200, async json() { return { result }; }, async text() { return ''; } };
  };
  store.calls = calls;
  return calls;
}

function call(method, body, opts) {
  opts = opts || {};
  const headers = Object.assign({ 'x-forwarded-for': '203.0.113.7' }, opts.headers || {});
  const res = {
    statusCode: 0,
    headers: {},
    setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
    end(s) { this.raw = s; }
  };
  const req = { method, body, headers, url: opts.url || '/api/reviews' };
  return handler(req, res).then(() => ({ status: res.statusCode, json: JSON.parse(res.raw || 'null'), headers: res.headers }));
}

test.beforeEach(() => { clearEnv(); delete global.fetch; });
test.after(() => { clearEnv(); delete global.fetch; });

test('환경변수 없음 → GET mode:local, reviews:[]', async () => {
  const r = await call('GET');
  assert.equal(r.status, 200);
  assert.equal(r.json.ok, true);
  assert.equal(r.json.mode, 'local');
  assert.deepEqual(r.json.reviews, []);
});

test('환경변수 없음 → POST 503 not_configured', async () => {
  const r = await call('POST', { rating: 5, text: '좋아요' });
  assert.equal(r.status, 503);
  assert.equal(r.json.ok, false);
  assert.equal(r.json.reason, 'not_configured');
});

test('GET shared: deleteToken·ipHash 제외, 최신순, 필드 스키마 정확', async () => {
  setEnv();
  const store = makeStore();
  store.rows = [
    JSON.stringify({ id: 'b', rating: 5, nickname: '둘', project: 'CAU Major Pro', text: '최신', createdAt: '2026-12-24T10:05:00.000Z', deleteToken: 'secret-b', ipHash: 'hash-b' }),
    JSON.stringify({ id: 'a', rating: 3, nickname: '하나', project: 'CAU Major Pro', text: '예전', createdAt: '2026-12-24T10:00:00.000Z', deleteToken: 'secret-a', ipHash: 'hash-a' })
  ];
  installFetch(store);
  const r = await call('GET');
  assert.equal(r.status, 200);
  assert.equal(r.json.ok, true);
  assert.equal(r.json.mode, 'shared');
  assert.equal(r.json.count, 2);
  assert.deepEqual(r.json.reviews.map((x) => x.id), ['b', 'a']);
  assert.deepEqual(Object.keys(r.json.reviews[0]).sort(), ['createdAt', 'id', 'nickname', 'project', 'rating', 'text']);
  const raw = JSON.stringify(r.json);
  assert.equal(raw.includes('secret-b'), false);
  assert.equal(raw.includes('hash-b'), false);
  assert.equal(raw.includes('deleteToken'), false);
  assert.equal(raw.includes('ipHash'), false);
});

test('POST 검증: 별점 정수 1~5 외 400', async () => {
  setEnv();
  const store = makeStore();
  installFetch(store);
  for (const bad of [0, 6, 2.5, 'abc', null]) {
    const r = await call('POST', { rating: bad, text: '내용' });
    assert.equal(r.status, 400, 'rating=' + bad);
    assert.equal(r.json.reason, 'invalid_rating');
  }
});

test('POST 검증: 빈 내용 400, 300자 초과는 잘라서 저장', async () => {
  setEnv();
  const store = makeStore();
  installFetch(store);
  const empty = await call('POST', { rating: 4, text: '   ' });
  assert.equal(empty.status, 400);
  assert.equal(empty.json.reason, 'invalid_text');

  const long = '가'.repeat(400);
  const r = await call('POST', { rating: 4, text: long, nickname: '  ' + '닉'.repeat(30) + '  ' });
  assert.equal(r.status, 201);
  assert.equal(r.json.review.text.length, 300);
  assert.equal(r.json.review.nickname.length, 20);
});

test('POST 성공: 201 + deleteToken 1회 반환, 저장 레코드에 ipHash·deleteToken 포함, 클라이언트 응답엔 비노출', async () => {
  setEnv();
  const store = makeStore();
  installFetch(store);
  const r = await call('POST', { rating: 5, text: '<script>alert(1)</script> 좋아요', nickname: '테스터' });
  assert.equal(r.status, 201);
  assert.equal(r.json.ok, true);
  assert.equal(r.json.mode, 'shared');
  assert.equal(typeof r.json.deleteToken, 'string');
  assert.ok(r.json.deleteToken.length >= 32);
  assert.equal(r.json.review.rating, 5);
  assert.equal(r.json.review.nickname, '테스터');
  assert.equal(r.json.review.project, 'CAU Major Pro');
  assert.equal(r.json.review.id, r.json.review.id.trim());
  assert.equal('deleteToken' in r.json.review, false);
  assert.equal('ipHash' in r.json.review, false);
  assert.equal(store.rows.length, 1);
  const stored = JSON.parse(store.rows[0]);
  assert.equal(stored.deleteToken, r.json.deleteToken);
  assert.equal(typeof stored.ipHash, 'string');
  assert.equal(stored.ipHash.includes('203.0.113.7'), false);
  assert.ok(!Number.isNaN(Date.parse(stored.createdAt)));
  // 응답 원문에 ipHash 가 없어야 함 (deleteToken 은 작성자에게 1회만)
  assert.equal(JSON.stringify(r.json.review).includes('ipHash'), false);
});

test('POST 성공: 제어문자 제거, 닉네임 기본값 익명', async () => {
  setEnv();
  const store = makeStore();
  installFetch(store);
  const r = await call('POST', { rating: 2, text: '안\u0000녕\u0007하세요\t테스트' });
  assert.equal(r.status, 201);
  assert.equal(r.json.review.nickname, '익명');
  assert.equal(r.json.review.text, '안녕하세요 테스트');
});

test('POST 속도 제한: 10초 쿨다운 → 429 + retryAfter', async () => {
  setEnv();
  const store = makeStore();
  store.coolBlocked = true;
  installFetch(store);
  const r = await call('POST', { rating: 5, text: '두 번째' });
  assert.equal(r.status, 429);
  assert.equal(r.json.reason, 'rate_limited');
  assert.equal(r.json.retryAfter, 7);
  assert.equal(store.rows.length, 0);
  assert.equal(r.headers['retry-after'], '7');
});

test('POST 속도 제한: 시간당 10개 초과 → 429', async () => {
  setEnv();
  const store = makeStore();
  store.hour = 10;
  installFetch(store);
  const r = await call('POST', { rating: 5, text: '열한 번째' });
  assert.equal(r.status, 429);
  assert.equal(r.json.reason, 'rate_limited');
  assert.equal(store.rows.length, 0);
});

test('DELETE: 토큰 불일치 403, 토큰 없음 400, 없는 id 404', async () => {
  setEnv();
  const store = makeStore();
  store.rows = [JSON.stringify({ id: 'abc', rating: 4, nickname: 'x', project: 'CAU Major Pro', text: 't', createdAt: '2026-12-24T10:00:00.000Z', deleteToken: 'right-token', ipHash: 'h' })];
  installFetch(store);

  const noTok = await call('DELETE', undefined, { url: '/api/reviews?id=abc' });
  assert.equal(noTok.status, 400);
  assert.equal(noTok.json.reason, 'missing_token');

  const noId = await call('DELETE', undefined, { url: '/api/reviews', headers: { 'x-delete-token': 'right-token' } });
  assert.equal(noId.status, 400);
  assert.equal(noId.json.reason, 'missing_id');

  const wrong = await call('DELETE', undefined, { url: '/api/reviews?id=abc', headers: { 'x-delete-token': 'wrong-token' } });
  assert.equal(wrong.status, 403);
  assert.equal(wrong.json.reason, 'invalid_token');
  assert.equal(store.rows.length, 1);

  const missing = await call('DELETE', undefined, { url: '/api/reviews?id=zzz', headers: { 'x-delete-token': 'right-token' } });
  assert.equal(missing.status, 404);
  assert.equal(missing.json.reason, 'not_found');
});

test('DELETE: 올바른 토큰 → 200 deleted, 저장소에서 제거', async () => {
  setEnv();
  const store = makeStore();
  store.rows = [JSON.stringify({ id: 'abc', rating: 4, nickname: 'x', project: 'CAU Major Pro', text: 't', createdAt: '2026-12-24T10:00:00.000Z', deleteToken: 'right-token', ipHash: 'h' })];
  installFetch(store);
  const r = await call('DELETE', undefined, { url: '/api/reviews?id=abc', headers: { 'x-delete-token': 'right-token' } });
  assert.equal(r.status, 200);
  assert.equal(r.json.ok, true);
  assert.equal(r.json.deleted, true);
  assert.equal(store.rows.length, 0);
});

test('알림 훅: NOTIFY_WEBHOOK_URL 설정 시 새 리뷰 JSON을 POST (실패해도 저장은 201)', async () => {
  setEnv();
  process.env.NOTIFY_WEBHOOK_URL = 'https://hook.example/notify';
  const store = makeStore();
  const calls = installFetch(store, {
    'https://hook.example/notify': async () => ({ ok: true, status: 200, async json() { return { ok: true }; } })
  });
  const r = await call('POST', { rating: 5, text: '알림 테스트', nickname: '알림이' });
  assert.equal(r.status, 201);
  const hook = calls.find((c) => c.url === 'https://hook.example/notify');
  assert.ok(hook, 'webhook called');
  assert.equal(hook.body.type, 'new_review');
  assert.equal(hook.body.siteId, 'cau');
  assert.equal(hook.body.review.text, '알림 테스트');
});

test('알림 훅: RESEND_API_KEY 설정 시 Resend API로 cyh050404@naver.com에 발송 요청', async () => {
  setEnv();
  process.env.RESEND_API_KEY = 're_test_fake';
  const store = makeStore();
  const calls = installFetch(store, {
    'https://api.resend.com/emails': async () => ({ ok: true, status: 200, async json() { return { id: 'em_1' }; } })
  });
  const r = await call('POST', { rating: 4, text: '메일 테스트', nickname: '메일러' });
  assert.equal(r.status, 201);
  const mail = calls.find((c) => c.url === 'https://api.resend.com/emails');
  assert.ok(mail, 'resend called');
  assert.deepEqual(mail.body.to, ['cyh050404@naver.com']);
  assert.equal(mail.headers.Authorization, 'Bearer re_test_fake');
  assert.ok(mail.body.subject.includes('★4'));
  assert.ok(mail.body.text.includes('메일 테스트'));
});

test('지원하지 않는 메서드 → 405', async () => {
  const r = await call('PUT', {});
  assert.equal(r.status, 405);
  assert.equal(r.json.reason, 'method_not_allowed');
});

test('Upstash 장애 → GET 502 storage_error', async () => {
  setEnv();
  global.fetch = async () => ({ ok: false, status: 500, async text() { return 'boom'; } });
  const r = await call('GET');
  assert.equal(r.status, 502);
  assert.equal(r.json.reason, 'storage_error');
});
