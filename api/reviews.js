/* ============================================================
   /api/reviews — CAU Major Pro 공용 리뷰 API (Vercel Serverless Function · 의존성 0)

   저장소: Upstash Redis (Vercel Marketplace 무료 티어, REST API + fetch만 사용)
     환경변수(자동 주입): KV_REST_API_URL + KV_REST_API_TOKEN
     (또는 UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN)
     → 없으면 GET은 { ok:true, mode:'local', reviews: [] } 로 답하고 프론트가 브라우저 저장으로 폴백.

   GET    /api/reviews
          → 200 { ok:true, mode:'shared', site, count, reviews:[ { id, rating, nickname, project, text, createdAt } ] }
            최신순(최대 200개). deleteToken·ipHash 는 절대 내려보내지 않는다.
          → 200 { ok:true, mode:'local', site, count:0, reviews: [] } (환경변수 없음)

   POST   /api/reviews  body: { rating, text, nickname?, project? }
          → 201 { ok:true, mode:'shared', site, review:{...}, deleteToken }
            deleteToken 은 만든 사람에게 1회만 — 이후 삭제(DELETE)에만 사용.
          → 400/429/502/503 { ok:false, reason, message }

   DELETE /api/reviews?id=<id>   헤더: X-Delete-Token: <deleteToken>
          → 200 { ok:true, mode:'shared', deleted:true, id }
          → 403 invalid_token / 404 not_found

   알림 훅(선택, 실패해도 저장·응답에 영향 없음):
     NOTIFY_WEBHOOK_URL  → 새 리뷰 JSON을 POST
     RESEND_API_KEY      → Resend API로 NOTIFY_TO_EMAIL(기본 cyh050404@naver.com)에 메일 발송
                           (NOTIFY_FROM_EMAIL 로 발신자 지정, 기본 onboarding@resend.dev)
   ============================================================ */
'use strict';

var crypto = require('node:crypto');

var SITE_ID = 'cau';
var SITE_NAME = 'CAU Major Pro';
var NS = 'reviews:cau';                       // ← 같은 DB를 쓰는 hub(reviews:hub)와 키 네임스페이스 분리
var PROJECTS = ['전체', '가는중인곳', 'CAU Major Pro'];
var FIXED_PROJECT = 'CAU Major Pro';          // cau는 프로젝트 선택이 없어 항상 이 값
var ADMIN_EMAIL = 'cyh050404@naver.com';

var MAX_REVIEWS = 200;
var TEXT_MAX = 300;
var NICK_MAX = 20;
var COOLDOWN_SEC = 10;        // 같은 IP에서 10초에 1개
var HOURLY_MAX = 10;          // 같은 IP에서 1시간에 10개까지
var HOURLY_WINDOW_SEC = 3600;
var MAX_BODY_BYTES = 32 * 1024;

/* ------------------------------------------------------------
   응답 도우미
------------------------------------------------------------ */
function send(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

function readBody(req) {
  return new Promise(function (resolve) {
    if (req && req.body !== undefined && req.body !== null) {
      if (typeof req.body === 'object' && !Buffer.isBuffer(req.body)) { resolve(req.body); return; }
      var pre = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : String(req.body);
      if (pre.length > MAX_BODY_BYTES) { resolve(null); return; }
      try { resolve(JSON.parse(pre)); } catch (e) { resolve(null); }
      return;
    }
    var chunks = [];
    var size = 0;
    var overflow = false;
    var done = false;
    function finish(ok) {
      if (done) return;
      done = true;
      if (!ok || overflow) { resolve(null); return; }
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); } catch (e) { resolve(null); }
    }
    try {
      req.on('data', function (c) {
        if (done) return;
        var buf = Buffer.isBuffer(c) ? c : Buffer.from(String(c));
        size += buf.length;
        if (size > MAX_BODY_BYTES) { overflow = true; return; }
        chunks.push(buf);
      });
      req.on('end', function () { finish(true); });
      req.on('error', function () { finish(false); });
    } catch (e) { finish(false); }
  });
}

/* ------------------------------------------------------------
   Upstash Redis REST (plain fetch, 의존성 0)
------------------------------------------------------------ */
function envConfig() {
  var url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '';
  var token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '';
  if (!url || !token) return null;
  return { url: String(url).replace(/\/+$/, ''), token: String(token) };
}

async function upstashFetch(cfg, path, cmds) {
  var resp = await fetch(cfg.url + path, {
    method: 'POST',
    headers: {
      'Authorization': 'Bearer ' + cfg.token,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(cmds)
  });
  if (!resp.ok) {
    var t = '';
    try { t = await resp.text(); } catch (e) {}
    var err = new Error('Upstash HTTP ' + resp.status + (t ? ' ' + t.slice(0, 160) : ''));
    err.storage = true;
    throw err;
  }
  var data = await resp.json();
  if (data && data.error) {
    var err2 = new Error('Upstash error: ' + String(data.error).slice(0, 160));
    err2.storage = true;
    throw err2;
  }
  return data ? data.result : null;
}

function redis(cfg, cmd) { return upstashFetch(cfg, '', cmd); }

async function redisMulti(cfg, cmds) {
  var out = await upstashFetch(cfg, '/multi-exec', cmds);
  if (Array.isArray(out)) {
    out.forEach(function (x) { if (x && x.error) throw new Error('Upstash multi error: ' + String(x.error).slice(0, 160)); });
  }
  return out;
}

/* ------------------------------------------------------------
   입력 정리 · 검증
------------------------------------------------------------ */
function cleanText(v) {
  var s = String(v == null ? '' : v).replace(/\r\n?/g, '\n');
  s = s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').replace(/\t/g, ' ');
  s = s.replace(/\n{3,}/g, '\n\n').trim();
  var chars = Array.from(s);
  if (chars.length > TEXT_MAX) s = chars.slice(0, TEXT_MAX).join('').trim();
  return s;
}

function cleanNick(v) {
  var s = String(v == null ? '' : v)
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  var chars = Array.from(s);
  if (chars.length > NICK_MAX) s = chars.slice(0, NICK_MAX).join('').trim();
  return s || '익명';
}

function pickProject(v) {
  if (FIXED_PROJECT) return FIXED_PROJECT;
  var s = String(v == null ? '' : v).trim();
  return PROJECTS.indexOf(s) >= 0 ? s : '전체';
}

function clientIp(req) {
  var h = (req && req.headers) || {};
  var xff = h['x-forwarded-for'] || h['X-Forwarded-For'];
  if (Array.isArray(xff)) xff = xff[0];
  var ip = xff ? String(xff).split(',')[0].trim() : '';
  if (!ip) {
    var rp = h['x-real-ip'] || h['x-vercel-forwarded-for'] || h['X-Vercel-Forwarded-For'] || '';
    ip = String(rp).split(',')[0].trim();
  }
  if (!ip && req && req.socket && req.socket.remoteAddress) ip = String(req.socket.remoteAddress);
  return ip || 'unknown';
}

function hashIp(ip) {
  return crypto.createHash('sha256').update('choiyongho-reviews|' + ip).digest('hex').slice(0, 32);
}

function safeEqual(a, b) {
  var ba = Buffer.from(String(a), 'utf8');
  var bb = Buffer.from(String(b), 'utf8');
  if (!ba.length || ba.length !== bb.length) return false;
  try { return crypto.timingSafeEqual(ba, bb); } catch (e) { return false; }
}

function parseRecord(raw) {
  if (typeof raw !== 'string' || !raw) return null;
  var rec;
  try { rec = JSON.parse(raw); } catch (e) { return null; }
  if (!rec || typeof rec !== 'object') return null;
  var rating = Math.round(Number(rec.rating) || 0);
  var text = String(rec.text == null ? '' : rec.text);
  if (!rec.id || rating < 1 || rating > 5 || !text) return null;
  return rec;
}

/* 클라이언트로 내보내는 형태 — deleteToken · ipHash 절대 포함하지 않음 */
function publicReview(rec) {
  var rating = Math.max(1, Math.min(5, Math.round(Number(rec.rating) || 0)));
  var project = pickProject(rec.project);
  return {
    id: String(rec.id),
    rating: rating,
    nickname: cleanNick(rec.nickname != null ? rec.nickname : rec.nick),
    project: project,
    text: String(rec.text == null ? '' : rec.text).slice(0, TEXT_MAX),
    createdAt: String(rec.createdAt || '')
  };
}

/* ------------------------------------------------------------
   속도 제한 (IP 해시 기준 · Redis TTL)
------------------------------------------------------------ */
async function checkRate(cfg, ipHash) {
  var coolKey = 'rl:' + NS + ':' + ipHash + ':c';
  var hourKey = 'rl:' + NS + ':' + ipHash + ':h';

  var cool = await redis(cfg, ['SET', coolKey, '1', 'NX', 'EX', COOLDOWN_SEC]);
  if (cool === null) {
    var ttl = COOLDOWN_SEC;
    try { ttl = Number(await redis(cfg, ['TTL', coolKey])); } catch (e) {}
    if (!isFinite(ttl) || ttl < 1) ttl = 1;
    return { limited: true, retryAfter: Math.min(COOLDOWN_SEC, ttl) };
  }

  var count = Number(await redis(cfg, ['INCR', hourKey])) || 0;
  if (count === 1) {
    try { await redis(cfg, ['EXPIRE', hourKey, HOURLY_WINDOW_SEC]); } catch (e) {}
  }
  if (count > HOURLY_MAX) {
    var ttl2 = HOURLY_WINDOW_SEC;
    try { ttl2 = Number(await redis(cfg, ['TTL', hourKey])); } catch (e) {}
    if (!isFinite(ttl2) || ttl2 < 60) ttl2 = 60;
    return { limited: true, retryAfter: Math.min(HOURLY_WINDOW_SEC, ttl2) };
  }
  return { limited: false };
}

/* ------------------------------------------------------------
   알림 훅 (선택 · 실패해도 저장/응답에 영향 없음)
------------------------------------------------------------ */
function fetchWithTimeout(url, opts, ms) {
  var ctrl = new AbortController();
  var timer = setTimeout(function () { try { ctrl.abort(); } catch (e) {} }, ms);
  return fetch(url, Object.assign({}, opts, { signal: ctrl.signal })).finally(function () { clearTimeout(timer); });
}

function notifySubject(rv) {
  return '[새 리뷰] ' + SITE_NAME + ' ★' + rv.rating + ' · ' + rv.nickname;
}

function notifyText(rv) {
  var stars = '★★★★★'.slice(0, rv.rating) + '☆☆☆☆☆'.slice(0, 5 - rv.rating);
  return [
    '새 리뷰가 도착했어요.',
    '',
    '사이트: ' + SITE_NAME + ' (' + SITE_ID + ')',
    '별점: ' + stars + ' (' + rv.rating + '/5)',
    '닉네임: ' + rv.nickname,
    '프로젝트: ' + rv.project,
    '시간: ' + rv.createdAt,
    '리뷰 ID: ' + rv.id,
    '',
    '내용:',
    rv.text
  ].join('\n');
}

async function notifyNewReview(rv) {
  var jobs = [];

  var webhook = String(process.env.NOTIFY_WEBHOOK_URL || '').trim();
  if (webhook) {
    jobs.push(fetchWithTimeout(webhook, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'new_review', site: SITE_NAME, siteId: SITE_ID, review: rv, text: notifyText(rv) })
    }, 1500).catch(function () { return null; }));
  }

  var resendKey = String(process.env.RESEND_API_KEY || '').trim();
  if (resendKey) {
    var to = String(process.env.NOTIFY_TO_EMAIL || ADMIN_EMAIL).trim() || ADMIN_EMAIL;
    var from = String(process.env.NOTIFY_FROM_EMAIL || 'Yongho Reviews <onboarding@resend.dev>').trim();
    jobs.push(fetchWithTimeout('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Authorization': 'Bearer ' + resendKey,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ from: from, to: [to], subject: notifySubject(rv), text: notifyText(rv) })
    }, 1500).catch(function () { return null; }));
  }

  if (!jobs.length) return;
  try { await Promise.all(jobs); } catch (e) {}
}

/* ------------------------------------------------------------
   GET / POST / DELETE
------------------------------------------------------------ */
async function handleGet(req, res) {
  var cfg = envConfig();
  if (!cfg) {
    send(res, 200, { ok: true, mode: 'local', site: SITE_NAME, count: 0, reviews: [] });
    return;
  }
  var rows;
  try {
    rows = await redis(cfg, ['LRANGE', NS, 0, MAX_REVIEWS - 1]);
  } catch (e) {
    console.error('[api/reviews] GET storage error:', e && e.message);
    send(res, 502, { ok: false, mode: 'shared', reason: 'storage_error', message: '리뷰를 불러오지 못했어요' });
    return;
  }
  var reviews = (Array.isArray(rows) ? rows : [])
    .map(parseRecord)
    .filter(Boolean)
    .map(publicReview)
    .sort(function (a, b) { return (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0); });

  send(res, 200, { ok: true, mode: 'shared', site: SITE_NAME, count: reviews.length, reviews: reviews });
}

async function handlePost(req, res) {
  var cfg = envConfig();
  if (!cfg) {
    send(res, 503, { ok: false, mode: 'local', reason: 'not_configured', message: '공용 리뷰 저장소가 아직 연결되지 않았어요' });
    return;
  }

  var body = await readBody(req);
  if (!body || typeof body !== 'object') body = {};

  var rating = Number(body.rating);
  if (!isFinite(rating) || Math.floor(rating) !== rating || rating < 1 || rating > 5) {
    send(res, 400, { ok: false, reason: 'invalid_rating', message: '별점은 1~5 정수만 선택할 수 있어요' });
    return;
  }

  var text = cleanText(body.text);
  if (!text) {
    send(res, 400, { ok: false, reason: 'invalid_text', message: '리뷰 내용을 1~300자로 입력해 주세요' });
    return;
  }

  var nickname = cleanNick(body.nickname != null ? body.nickname : body.nick);
  var project = pickProject(body.project);
  var ipHash = hashIp(clientIp(req));

  var verdict;
  try {
    verdict = await checkRate(cfg, ipHash);
  } catch (e) {
    console.error('[api/reviews] rate check error:', e && e.message);
    send(res, 502, { ok: false, reason: 'storage_error', message: '리뷰를 저장하지 못했어요. 잠시 후 다시 시도해 주세요' });
    return;
  }
  if (verdict.limited) {
    res.setHeader('Retry-After', String(verdict.retryAfter));
    send(res, 429, {
      ok: false,
      reason: 'rate_limited',
      retryAfter: verdict.retryAfter,
      message: verdict.retryAfter <= COOLDOWN_SEC
        ? ('리뷰는 ' + verdict.retryAfter + '초에 한 번만 남길 수 있어요')
        : ('리뷰는 1시간에 ' + HOURLY_MAX + '개까지 남길 수 있어요. 잠시 후 다시 시도해 주세요')
    });
    return;
  }

  var record = {
    id: crypto.randomUUID(),
    rating: rating,
    nickname: nickname,
    project: project,
    text: text,
    createdAt: new Date().toISOString(),
    deleteToken: crypto.randomBytes(24).toString('hex'),
    ipHash: ipHash
  };

  try {
    await redisMulti(cfg, [
      ['LPUSH', NS, JSON.stringify(record)],
      ['LTRIM', NS, 0, MAX_REVIEWS - 1]
    ]);
  } catch (e) {
    console.error('[api/reviews] POST storage error:', e && e.message);
    send(res, 502, { ok: false, reason: 'storage_error', message: '리뷰를 저장하지 못했어요. 잠시 후 다시 시도해 주세요' });
    return;
  }

  var pub = publicReview(record);
  send(res, 201, { ok: true, mode: 'shared', site: SITE_NAME, review: pub, deleteToken: record.deleteToken });

  /* 응답은 이미 나갔다 — 알림은 실패해도 조용히 넘어간다 (고객 응답을 막지 않음) */
  await notifyNewReview(pub);
}

async function handleDelete(req, res) {
  var cfg = envConfig();
  if (!cfg) {
    send(res, 503, { ok: false, mode: 'local', reason: 'not_configured', message: '공용 리뷰 저장소가 아직 연결되지 않았어요' });
    return;
  }

  var url;
  try { url = new URL(req.url || '/', 'http://localhost'); } catch (e) { url = { searchParams: { get: function () { return ''; } } }; }
  var id = String(url.searchParams.get('id') || '').trim();
  var h = (req && req.headers) || {};
  var token = String(h['x-delete-token'] || h['X-Delete-Token'] || '').trim();

  if (!id) {
    send(res, 400, { ok: false, reason: 'missing_id', message: '삭제할 리뷰를 찾을 수 없어요' });
    return;
  }
  if (!token) {
    send(res, 400, { ok: false, reason: 'missing_token', message: '이 리뷰를 삭제할 권한이 없어요' });
    return;
  }

  var rows;
  try {
    rows = await redis(cfg, ['LRANGE', NS, 0, MAX_REVIEWS - 1]);
  } catch (e) {
    console.error('[api/reviews] DELETE read error:', e && e.message);
    send(res, 502, { ok: false, reason: 'storage_error', message: '리뷰를 삭제하지 못했어요. 잠시 후 다시 시도해 주세요' });
    return;
  }

  var target = null;
  (Array.isArray(rows) ? rows : []).forEach(function (raw) {
    if (target) return;
    var rec = parseRecord(raw);
    if (rec && String(rec.id) === id) target = { rec: rec, raw: raw };
  });

  if (!target) {
    send(res, 404, { ok: false, reason: 'not_found', message: '이미 삭제된 리뷰예요' });
    return;
  }
  if (!safeEqual(target.rec.deleteToken || '', token)) {
    send(res, 403, { ok: false, reason: 'invalid_token', message: '이 리뷰를 삭제할 권한이 없어요' });
    return;
  }

  try {
    await redis(cfg, ['LREM', NS, 1, target.raw]);
  } catch (e) {
    console.error('[api/reviews] DELETE storage error:', e && e.message);
    send(res, 502, { ok: false, reason: 'storage_error', message: '리뷰를 삭제하지 못했어요. 잠시 후 다시 시도해 주세요' });
    return;
  }

  send(res, 200, { ok: true, mode: 'shared', deleted: true, id: id });
}

module.exports = async function handler(req, res) {
  try {
    var method = req && req.method ? String(req.method).toUpperCase() : 'GET';
    if (method === 'GET') { await handleGet(req, res); return; }
    if (method === 'POST') { await handlePost(req, res); return; }
    if (method === 'DELETE') { await handleDelete(req, res); return; }
    send(res, 405, { ok: false, reason: 'method_not_allowed' });
  } catch (e) {
    console.error('[api/reviews] unexpected error:', e && e.message);
    try { send(res, 500, { ok: false, reason: 'internal_error' }); } catch (e2) {}
  }
};
