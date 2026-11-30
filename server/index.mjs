// Kaam Ka Hisaab server. Zero dependencies (Node 20+).
// 1. Serves the web build of the app (STATIC_DIR, used by docker compose).
// 2. Optional helper API. The app works fully without keys. With a key set it adds:
//   POST /api/stt      audio -> Hindi transcript (Sarvam or OpenAI)
//   POST /api/extract  free text -> structured ledger via an LLM (OpenAI)
// Without keys every endpoint answers 503 { error: "key_not_set" } instead of crashing.
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';

const PORT = Number(process.env.PORT || 8787);
const SARVAM_API_KEY = process.env.SARVAM_API_KEY || '';
const OPENAI_API_KEY = process.env.OPENAI_API_KEY || '';
const SARVAM_STT_MODEL = process.env.SARVAM_STT_MODEL || 'saaras:v4';
const OPENAI_STT_MODEL = process.env.OPENAI_STT_MODEL || 'gpt-4o-mini-transcribe';
const OPENAI_MODEL = process.env.OPENAI_MODEL || 'gpt-4o-mini';
const MAX_BODY = 8 * 1024 * 1024;
const STATIC_DIR = process.env.STATIC_DIR ? path.resolve(process.env.STATIC_DIR) : null;

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css',
  '.json': 'application/json', '.png': 'image/png', '.ico': 'image/x-icon', '.svg': 'image/svg+xml',
  '.ttf': 'font/ttf', '.woff': 'font/woff', '.woff2': 'font/woff2', '.map': 'application/json',
};

/** Serve the exported web app, falling back to index.html for client-side routes. */
async function serveStatic(res, pathname) {
  const safe = path.normalize(decodeURIComponent(pathname)).replace(/^(\.\.[/\\])+/, '');
  let file = path.join(STATIC_DIR, safe);
  if (!file.startsWith(STATIC_DIR)) return send(res, 403, { error: 'forbidden' });
  try {
    if ((await stat(file)).isDirectory()) file = path.join(file, 'index.html');
  } catch {
    file = path.join(STATIC_DIR, 'index.html');
  }
  try {
    const body = await readFile(file);
    const ext = path.extname(file);
    res.writeHead(200, {
      'content-type': TYPES[ext] || 'application/octet-stream',
      'cache-control': ext === '.html' ? 'no-cache' : 'public, max-age=31536000, immutable',
    });
    res.end(body);
  } catch {
    send(res, 404, { error: 'not_found' });
  }
}

const sttProvider = () => (SARVAM_API_KEY ? 'sarvam' : OPENAI_API_KEY ? 'openai' : null);
const llmProvider = () => (OPENAI_API_KEY ? 'openai' : null);

function send(res, status, body) {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'access-control-allow-origin': '*',
    'access-control-allow-headers': 'content-type',
    'access-control-allow-methods': 'GET,POST,OPTIONS',
  });
  res.end(JSON.stringify(body));
}

const keyNotSet = (res, which) => send(res, 503, {
  error: 'key_not_set',
  message: `${which} not set on the server. The app still works with browser voice or typing.`,
});

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > MAX_BODY) throw Object.assign(new Error('Audio too large'), { status: 413 });
    chunks.push(c);
  }
  return Buffer.concat(chunks);
}

/** Parse multipart/form-data using the built-in fetch Request implementation. */
async function readAudio(req) {
  const body = await readBody(req);
  const type = req.headers['content-type'] || '';
  if (type.startsWith('multipart/form-data')) {
    const form = await new Request('http://local/', { method: 'POST', headers: { 'content-type': type }, body }).formData();
    const file = form.get('file');
    if (!file || typeof file === 'string') throw Object.assign(new Error('No file field'), { status: 400 });
    return file;
  }
  return new Blob([body], { type: type || 'audio/webm' });
}

async function transcribe(file) {
  const name = file.name || 'audio.m4a';
  if (SARVAM_API_KEY) {
    const form = new FormData();
    form.append('file', file, name);
    form.append('model', SARVAM_STT_MODEL);
    form.append('mode', 'transcribe');
    form.append('language_code', 'hi-IN');
    const r = await fetch('https://api.sarvam.ai/speech-to-text', {
      method: 'POST', headers: { 'api-subscription-key': SARVAM_API_KEY }, body: form,
    });
    if (!r.ok) throw Object.assign(new Error(`Sarvam error ${r.status}: ${await r.text()}`), { status: 502 });
    const j = await r.json();
    return { text: j.transcript || '', provider: 'sarvam' };
  }
  const form = new FormData();
  form.append('file', file, name);
  form.append('model', OPENAI_STT_MODEL);
  form.append('language', 'hi');
  form.append('prompt', 'Mazdoor apne kaam ke din aur paise ke baare mein bata raha hai: din, tarikh, paisa, mazdoori.');
  const r = await fetch('https://api.openai.com/v1/audio/transcriptions', {
    method: 'POST', headers: { authorization: `Bearer ${OPENAI_API_KEY}` }, body: form,
  });
  if (!r.ok) throw Object.assign(new Error(`OpenAI error ${r.status}: ${await r.text()}`), { status: 502 });
  const j = await r.json();
  return { text: j.text || '', provider: 'openai' };
}

const EXTRACT_PROMPT = `You read what an Indian rural worker said (Hindi, Hinglish or Devanagari) about work days and wages.
Return JSON only: {"month":1-12|null,"days_worked":int|null,"days_paid":int|null,"work_end_day":1-31|null,
"payments":[{"date_day":1-31|null,"date_month":1-12|null,"amount":number|null,"days_covered":int|null}],
"wage_rate":number|null,"worksites":[string]}. Use null when not said. Never guess.`;

async function extract(text) {
  const r = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: { authorization: `Bearer ${OPENAI_API_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      model: OPENAI_MODEL,
      response_format: { type: 'json_object' },
      temperature: 0,
      messages: [{ role: 'system', content: EXTRACT_PROMPT }, { role: 'user', content: String(text).slice(0, 2000) }],
    }),
  });
  if (!r.ok) throw Object.assign(new Error(`OpenAI error ${r.status}: ${await r.text()}`), { status: 502 });
  const j = await r.json();
  return JSON.parse(j.choices?.[0]?.message?.content || '{}');
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', 'http://local');
  try {
    if (req.method === 'OPTIONS') return send(res, 204, {});
    if (req.method === 'GET' && url.pathname === '/api/health') {
      return send(res, 200, { ok: true, stt: sttProvider(), llm: llmProvider() });
    }
    if (req.method === 'POST' && url.pathname === '/api/stt') {
      if (!sttProvider()) return keyNotSet(res, 'SARVAM_API_KEY or OPENAI_API_KEY');
      const file = await readAudio(req);
      return send(res, 200, await transcribe(file));
    }
    if (req.method === 'POST' && url.pathname === '/api/extract') {
      if (!llmProvider()) return keyNotSet(res, 'OPENAI_API_KEY');
      const body = JSON.parse((await readBody(req)).toString('utf8') || '{}');
      if (!body.text) return send(res, 400, { error: 'missing_text' });
      return send(res, 200, { data: await extract(body.text) });
    }
    if (req.method === 'GET' && STATIC_DIR && !url.pathname.startsWith('/api/')) return serveStatic(res, url.pathname);
    return send(res, 404, { error: 'not_found' });
  } catch (e) {
    console.error(e);
    return send(res, e.status || 500, { error: 'failed', message: e.message });
  }
});

server.listen(PORT, () => {
  console.log(`Kaam Ka Hisaab on http://localhost:${PORT}${STATIC_DIR ? ' (serving the app)' : ' (API only)'} (speech-to-text: ${sttProvider() ?? 'key not set'}, LLM: ${llmProvider() ?? 'key not set'})`);
});
