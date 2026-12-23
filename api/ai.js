/* ============================================================
   /api/ai — CAU Major Pro AI 상담 보조 (Vercel Serverless Function)

   GET  /api/ai  → { ok:true, configured, provider, model, fallback:true }  (설정 상태만, 키 없음)
   POST /api/ai  body: { question, context, history }
        → 외부 LLM(OpenAI·Gemini·Claude·OpenAI 호환)이 설정된 경우에만 자연어 답변을 생성.
        → 키가 없거나 실패·타임아웃이면 { ok:true, provider:'local', fallback:true, answer:null }
          를 200으로 돌려준다. 프론트의 내장 분석 엔진 결과는 그대로 유지된다.

   환경변수(모두 선택, Vercel Project Settings → Environment Variables):
     AI_PROVIDER=auto|openai|gemini|anthropic|custom|local
     AI_MODEL, AI_BASE_URL, AI_API_KEY, AI_TIMEOUT_MS
     OPENAI_API_KEY, GEMINI_API_KEY, ANTHROPIC_API_KEY

   ※ API 키는 이 서버 함수에서만 읽고 응답·로그에 절대 노출하지 않는다.
   ============================================================ */
'use strict';

var llm = require('./lib/llm');

var CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Accept',
  'Access-Control-Max-Age': '86400'
};

function send(res, status, body) {
  res.statusCode = status;
  Object.keys(CORS).forEach(function (k) { res.setHeader(k, CORS[k]); });
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

function readBody(req) {
  return new Promise(function (resolve) {
    if (req.body !== undefined && req.body !== null) {
      if (typeof req.body === 'object') { resolve(req.body); return; }
      try { resolve(JSON.parse(String(req.body))); return; } catch (e) { resolve(null); return; }
    }
    var chunks = [];
    var done = false;
    function finish() {
      if (done) return;
      done = true;
      var raw = '';
      try { raw = Buffer.concat(chunks).toString('utf8'); } catch (e) { raw = ''; }
      try { resolve(JSON.parse(raw || '{}')); } catch (e) { resolve(null); }
    }
    try {
      req.on('data', function (c) { chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(String(c))); });
      req.on('end', finish);
      req.on('error', function () { if (!done) { done = true; resolve(null); } });
    } catch (e) { done = true; resolve(null); }
  });
}

var MAX_QUESTION = 500;
var MAX_HISTORY = 6;
var MAX_CONTEXT_CHARS = 6000;

function pruneValue(v, depth) {
  if (v === null || v === undefined) return null;
  if (typeof v === 'string') return v.slice(0, 400);
  if (typeof v === 'number' || typeof v === 'boolean') return v;
  if (depth >= 3) return null;
  if (Array.isArray(v)) {
    return v.slice(0, 8).map(function (x) { return pruneValue(x, depth + 1); });
  }
  if (typeof v === 'object') {
    var out = {};
    var keys = Object.keys(v).slice(0, 30);
    keys.forEach(function (k) {
      var val = pruneValue(v[k], depth + 1);
      if (val !== null) out[String(k).slice(0, 40)] = val;
    });
    return out;
  }
  return null;
}

/* 컨텍스트 JSON을 길이 제한해 텍스트 블록으로 만든다 (프롬프트 폭탄·인젝션 완화) */
function contextBlock(ctx) {
  if (!ctx || typeof ctx !== 'object') return '(제공된 상태 요약 없음)';
  /* localAnswer/localMeta 는 별도 블록으로 전달하므로 중복 제거 */
  var trimmed = {};
  Object.keys(ctx).forEach(function (k) {
    if (k === 'localAnswer' || k === 'localMeta') return;
    trimmed[k] = ctx[k];
  });
  var text = '';
  try { text = JSON.stringify(pruneValue(trimmed, 0)); } catch (e) { text = ''; }
  if (!text) return '(제공된 상태 요약 없음)';
  if (text.length > MAX_CONTEXT_CHARS) text = text.slice(0, MAX_CONTEXT_CHARS) + '…';
  return text;
}

var SYSTEM_PROMPT = [
  '너는 중앙대학교 복수전공(복전)·전과 학점 계산기 "CAU Major Pro"의 AI 상담 도우미다.',
  '반드시 아래에 주어진 [내 상태/계산 요약]과 [내장 분석 답변]에 있는 숫자·사실만 근거로 답한다.',
  '커트라인·평점·학점 등 제공되지 않은 숫자를 절대 지어내지 마라. 자료가 없으면 "공식 자료 확인 필요"라고 말한다.',
  '공식 커트라인과 수기 기반 추정을 구분하고, 수치·출처는 제공된 요약 그대로만 인용한다.',
  '한국어 존댓말로 친근하고 간결하게, 평문 줄바꿈과 필요할 때만 **굵게**를 사용한다(표·제목·코드블록 금지).',
  '마지막에 이어서 물어보면 좋은 질문을 1~2개 제안해도 좋다.',
  '취득학점 포기제도(학사운영규정 제20조의2, 2026.9.16 신설): 정규학기 7회(편입생 3회) 이상 등록한 학부 재학생(약학대학 11회 이상, 휴학생·수료생·학사학위취득유예생·의과대학·적십자간호대학 불가)이 재학 중 1회, 최대 6학점 이하만 신청할 수 있다(3+3 분할 불가, 신청 기간 종료 후 철회·복구 불가).',
  '포기 과목은 평균평점·졸업학점 계산에서 제외되고 성적증명서에 과목명은 남고 학점·성적란에 W로 표기되며, 석차·학사경고·장학 이력은 유지되고 포기한 과목은 재수강할 수 없다.',
  '포기 불가 과목: 공통교양(교필), 전공기초·전공필수(졸업요건 초과 이수분은 소속 대학 승인 후 이수구분 변경 시 예외 가능), 교직과목, A+·P·F 취득 과목, 재수강 과목(재수강 중인 과목 포함), 신청 시점 이수 중인 과목, CAU세미나, 학문단위별 졸업 필수 이수 과목.',
  '포기 가능 예시: 핵심교양(영역별 1과목 최소 충족 유지), 선택교양(24학번+ 2학점 최소 충족 유지), 전공선택(졸업필수 지정 제외), 자유선택, 타대학 학점교류(불가 과목 제외).',
  '취득학점 포기와 재수강은 서로 다른 과목이면 동시에 활용할 수 있다(예: 포기 가능한 과목 최대 6학점 + C+ 이하 다른 과목 재수강→최고 A 4.0).',
  '단 같은 과목은 상호 배제된다: 재수강하여 성적을 취득한 과목은 포기 대상에서 제외(제20조의2 ③ 2호), 재수강 중인 경우 재수강 전 취득한 학점도 포기 불가(2026-2 취득학점포기제도 신청 안내 Q9), 포기한 과목은 재수강 불가(제20조의2 ④).',
  '포기·학점포기·W·제20조의2·재수강 질문에는 위 규정과 함께, 제공된 요약의 사용자 과목별 포기 가능/불가 판정과 7학기(등록 횟수) 조건을 정확히 안내한다. 포기+재수강을 묻는 질문에는 요약의 combinedSummary 4가지(현재·포기만·재수강만·동시 적용) 수치를 그대로 인용한다.',
  '재수강 시뮬레이션의 목표 성적은 사용자가 A(4.0)·B+(3.5)·B0(3.0) 중 고를 수 있다. 사용자가 직접 고른 재수강 과목과 예상 평점·취득학점·졸업인정학점은 요약의 retakeSim(또는 creditAbandon의 retakeTargetGrade·retakeSelected) 값만 인용하고, 이는 실제 기록이 아닌 시뮬레이션(예상)임을 분명히 밝힌다.'
].join(' ');

function buildUserText(question, ctxBlock, localAnswer, localMeta, history) {
  var lines = [];
  lines.push('질문: ' + question);
  lines.push('');
  lines.push('[내 상태/계산 요약 — 이 값만 사실로 사용]');
  lines.push(ctxBlock);
  if (localAnswer) {
    lines.push('');
    lines.push('[내장 분석 답변 — 숫자·규정의 기준]');
    lines.push(localAnswer);
  }
  if (localMeta) {
    lines.push('');
    lines.push('[내장 분석 근거]');
    lines.push(String(localMeta).slice(0, 400));
  }
  lines.push('');
  lines.push('위 자료를 바탕으로 사용자의 질문에 자연스럽게 맞춤 답변을 쓰세요. 제공되지 않은 숫자·장소·사실은 지어내지 마세요.');
  return lines.join('\n');
}

module.exports = async function handler(req, res) {
  if (req && req.method === 'OPTIONS') {
    res.statusCode = 204;
    Object.keys(CORS).forEach(function (k) { res.setHeader(k, CORS[k]); });
    res.end('');
    return;
  }

  var pub = llm.publicConfig();

  if (req && req.method === 'GET') {
    send(res, 200, {
      ok: true,
      configured: !!pub.configured,
      provider: pub.provider,
      model: pub.configured ? pub.model : null,
      fallback: !pub.configured
    });
    return;
  }

  if (!req || req.method !== 'POST') {
    send(res, 405, { ok: false, reason: 'method_not_allowed' });
    return;
  }

  var body = await readBody(req);
  if (!body || typeof body !== 'object') body = {};

  var question = String(body.question == null ? '' : body.question).trim();
  if (!question) {
    send(res, 400, { ok: false, reason: 'missing_question' });
    return;
  }
  if (question.length > MAX_QUESTION) question = question.slice(0, MAX_QUESTION);

  /* 키가 없으면 즉시 로컬 폴백 — 프론트가 보여 주는 내장 분석 결과를 그대로 유지 */
  if (!pub.configured) {
    send(res, 200, { ok: true, engine: 'local', provider: 'local', model: null, fallback: true, answer: null });
    return;
  }

  var ctxBlock = contextBlock(body.context);
  var localAnswer = String((body.context && body.context.localAnswer) || '').slice(0, 3000);
  var localMeta = String((body.context && body.context.localMeta) || '').slice(0, 400);
  var history = [];
  if (Array.isArray(body.history)) {
    body.history.slice(-MAX_HISTORY).forEach(function (h) {
      if (!h || typeof h !== 'object') return;
      var role = h.role === 'assistant' ? 'assistant' : 'user';
      var content = String(h.content == null ? '' : h.content).trim().slice(0, 400);
      if (content) history.push({ role: role, content: content });
    });
  }

  var messages = history.concat([{ role: 'user', content: buildUserText(question, ctxBlock, localAnswer, localMeta, history) }]);

  var out = await llm.generate({
    system: SYSTEM_PROMPT,
    messages: messages,
    maxTokens: 900,
    temperature: 0.5
  });

  if (out && out.text) {
    send(res, 200, {
      ok: true,
      engine: 'llm',
      provider: out.provider,
      model: out.model,
      fallback: false,
      answer: out.text
    });
    return;
  }

  /* 타임아웃·HTTP 오류·빈 답변은 조용히 로컬 폴백 (에러 원문은 노출하지 않음) */
  send(res, 200, { ok: true, engine: 'local', provider: 'local', model: null, fallback: true, answer: null });
};
