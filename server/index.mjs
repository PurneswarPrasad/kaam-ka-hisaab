// Kaam Ka Hisaab server. Zero dependencies (Node 20+).
//  1. Serves the web build of the app (STATIC_DIR; used by docker compose and `npm run serve:web`).
//  2. Optional voice/AI helper API backed by Sarvam AI (OpenAI as a secondary fallback):
//       GET  /api/health          which services are configured (never returns keys)
//       POST /api/stt             audio -> Hindi transcript      (Sarvam Saaras v4, codemix)
//       GET  /api/tts?text=…      Hindi text -> streamed MP3     (Sarvam Bulbul)
//       POST /api/extract         free text -> structured ledger (Sarvam-105B chat, JSON mode)
// Keys are read from the server environment only. Without a key every endpoint answers
// 503 { error: "key_not_set" } and the app falls back to on-device voice and its rule-based parser.
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';

const env = (k, d = '') => (process.env[k] ?? '').trim() || d;
const PORT = Number(env('PORT', '8080'));
const SARVAM_API_KEY = env('SARVAM_API_KEY');
const OPENAI_API_KEY = env('OPENAI_API_KEY');
const CFG = {
  sttModel: env('SARVAM_STT_MODEL', 'saaras:v4'),
  sttMode: env('SARVAM_STT_MODE', 'codemix'),
  sttLanguage: env('SARVAM_STT_LANGUAGE', 'hi-IN'),
  ttsModel: env('SARVAM_TTS_MODEL', 'bulbul:v4-flash'),
  ttsSpeaker: env('SARVAM_TTS_SPEAKER', 'ritu_hi_conversation'),
  ttsPace: Number(env('SARVAM_TTS_PACE', '0.95')),
  llmModel: env('SARVAM_LLM_MODEL', 'sarvam-105b'),
  openaiStt: env('OPENAI_STT_MODEL', 'gpt-4o-mini-transcribe'),
  openaiModel: env('OPENAI_MODEL', 'gpt-4o-mini'),
};
const SARVAM = 'https://api.sarvam.ai';
const MAX_BODY = 8 * 1024 * 1024;
const MAX_TTS_CHARS = 1500;
const RATE_LIMIT_PER_MIN = Number(env('RATE_LIMIT_PER_MIN', '60'));
const STATIC_DIR = process.env.STATIC_DIR ? path.resolve(process.env.STATIC_DIR) : null;
/** Words the speech model should expect (Saaras v4 keyterm prompting). */
const KEYTERMS = ['tarikh', 'mazdoori', 'talab', 'sadak', 'nahar', 'muster roll', 'panchayat', 'hafte', 'baaki', 'paisa'];

const sttProvider = () => (SARVAM_API_KEY ? 'sarvam' : OPENAI_API_KEY ? 'openai' : null);
const ttsProvider = () => (SARVAM_API_KEY ? 'sarvam' : null);
const llmProvider = () => (SARVAM_API_KEY ? 'sarvam' : OPENAI_API_KEY ? 'openai' : null);

class HttpError extends Error {
  constructor(status, message, code = 'failed') { super(message); this.status = status; this.code = code; }
}

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'content-type',
  'access-control-allow-methods': 'GET,POST,OPTIONS',
};

function send(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', ...CORS });
  res.end(JSON.stringify(body));
}

const keyNotSet = (res, which) => send(res, 503, {
  error: 'key_not_set',
  message: `${which} not set on the server. The app still works with on-device voice and typing.`,
});

// ---------- small safety nets so a public demo link can't burn through credits ----------
const hits = new Map();
function rateLimited(req) {
  const ip = req.headers['x-forwarded-for']?.toString().split(',')[0].trim() || req.socket.remoteAddress || '?';
  const now = Date.now();
  const recent = (hits.get(ip) || []).filter((t) => now - t < 60_000);
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) hits.clear();
  return recent.length > RATE_LIMIT_PER_MIN;
}

/** Tiny LRU cache for synthesized speech: the app repeats the same lines a lot. */
const ttsCache = new Map();
const TTS_CACHE_MAX = 300;
function cachePut(key, buf) {
  ttsCache.set(key, buf);
  if (ttsCache.size > TTS_CACHE_MAX) ttsCache.delete(ttsCache.keys().next().value);
}

// ---------- static files ----------
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css',
  '.json': 'application/json', '.png': 'image/png', '.ico': 'image/x-icon', '.svg': 'image/svg+xml',
  '.ttf': 'font/ttf', '.woff': 'font/woff', '.woff2': 'font/woff2', '.map': 'application/json',
};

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

// ---------- request helpers ----------
async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > MAX_BODY) throw new HttpError(413, 'Audio too large (max 8 MB)');
    chunks.push(c);
  }
  return Buffer.concat(chunks);
}

/** Accepts multipart/form-data (field "file") or a raw audio body. */
async function readAudio(req) {
  const body = await readBody(req);
  const type = req.headers['content-type'] || '';
  if (type.startsWith('multipart/form-data')) {
    const form = await new Request('http://local/', { method: 'POST', headers: { 'content-type': type }, body }).formData();
    const file = form.get('file');
    if (!file || typeof file === 'string') throw new HttpError(400, 'No file field');
    return file;
  }
  if (!body.length) throw new HttpError(400, 'Empty audio');
  return new Blob([body], { type: type || 'audio/webm' });
}

async function upstreamError(provider, r) {
  const text = (await r.text()).slice(0, 600);
  return new HttpError(502, `${provider} error ${r.status}: ${text}`, r.status === 429 ? 'rate_limited' : 'upstream_failed');
}

// ---------- Sarvam / OpenAI calls ----------
/**
 * Sarvam checks the MIME type strictly: "audio/webm;codecs=opus" and "audio/m4a" are rejected,
 * while "audio/webm" and "audio/mp4" work. Browsers and phones send all sorts, so normalise.
 */
export function normaliseAudio(file) {
  const raw = (file.type || '').toLowerCase().split(';')[0].trim();
  const ext = (file.name || '').toLowerCase().split('.').pop();
  const pick = (type, e) => ({ type, name: `speech.${e}` });
  let t;
  if (raw.includes('webm') || ext === 'webm') t = pick('audio/webm', 'webm');
  else if (raw.includes('ogg') || ext === 'ogg' || ext === 'opus') t = pick('audio/ogg', 'ogg');
  else if (/(mp4|m4a|aac|x-m4a)/.test(raw) || ['m4a', 'mp4', 'aac'].includes(ext)) t = pick('audio/mp4', 'm4a');
  else if (raw.includes('wav') || ext === 'wav') t = pick('audio/wav', 'wav');
  else if (raw.includes('mpeg') || raw.includes('mp3') || ext === 'mp3') t = pick('audio/mpeg', 'mp3');
  else if (raw.includes('3gp') || ext === '3gp') t = pick('audio/3gpp', '3gp');
  else t = pick('application/octet-stream', ext && ext.length <= 4 ? ext : 'bin');
  return { blob: new Blob([file], { type: t.type }), name: t.name };
}

async function transcribe(file) {
  const audio = normaliseAudio(file);
  const form = new FormData();
  form.append('file', audio.blob, audio.name);
  if (SARVAM_API_KEY) {
    form.append('model', CFG.sttModel);
    form.append('mode', CFG.sttMode);
    form.append('language_code', CFG.sttLanguage);
    if (CFG.sttModel === 'saaras:v4') form.append('keyterms', JSON.stringify(KEYTERMS));
    const r = await fetch(`${SARVAM}/speech-to-text`, {
      method: 'POST', headers: { 'api-subscription-key': SARVAM_API_KEY }, body: form,
    });
    if (!r.ok) throw await upstreamError('Sarvam', r);
    const j = await r.json();
    return { text: j.transcript || '', language: j.language_code ?? null, provider: `sarvam ${CFG.sttModel}` };
  }
  form.append('model', CFG.openaiStt);
  form.append('language', 'hi');
  const r = await fetch('https://api.openai.com/v1/audio/transcriptions', {
    method: 'POST', headers: { authorization: `Bearer ${OPENAI_API_KEY}` }, body: form,
  });
  if (!r.ok) throw await upstreamError('OpenAI', r);
  const j = await r.json();
  return { text: j.text || '', language: 'hi', provider: `openai ${CFG.openaiStt}` };
}

/** Stream Bulbul speech straight to the client while keeping a copy for the cache. */
async function speak(res, text, lang) {
  const key = `${CFG.ttsModel}|${CFG.ttsSpeaker}|${lang}|${text}`;
  const cached = ttsCache.get(key);
  const headers = { 'content-type': 'audio/mpeg', 'cache-control': 'public, max-age=86400', ...CORS };
  if (cached) {
    res.writeHead(200, { ...headers, 'content-length': cached.length, 'x-tts-cache': 'hit' });
    return res.end(cached);
  }
  const r = await fetch(`${SARVAM}/text-to-speech/stream`, {
    method: 'POST',
    headers: { 'api-subscription-key': SARVAM_API_KEY, 'content-type': 'application/json' },
    body: JSON.stringify({
      text, language_code: lang, model: CFG.ttsModel, speaker: CFG.ttsSpeaker, pace: CFG.ttsPace,
      output_audio_codec: 'mp3', output_audio_bitrate: '64k',
    }),
  });
  if (!r.ok || !r.body) throw await upstreamError('Sarvam', r);
  res.writeHead(200, { ...headers, 'x-tts-cache': 'miss' });
  const parts = [];
  for await (const chunk of r.body) {
    parts.push(Buffer.from(chunk));
    res.write(chunk);
  }
  res.end();
  cachePut(key, Buffer.concat(parts));
}

const EXTRACT_PROMPT = `Extract facts from what an Indian rural worker said (Hindi, Hinglish or Devanagari) about work days and wages.
Rules:
- One work week ("hafta") = 6 working days. So "do hafte" = 12 days, "ek hafte" = 6 days.
- Only fill a field if the worker actually said it. Otherwise null. Do not invent dates.
- work_end_day / pay_day are calendar dates (1-31) only when a date ("tarikh", "15 October") is spoken.
Return one JSON object only:
{"month":1-12|null,"days_worked":int|null,"days_paid":int|null,"work_end_day":int|null,"pay_day":int|null,"pay_month":int|null,"pay_amount":number|null,"wage_rate":number|null,"worksites":[string]}
Example: "maine march mein teen hafte kaam kiya, paisa 2 hafte ka mila 10 april ko"
-> {"month":3,"days_worked":18,"days_paid":12,"work_end_day":null,"pay_day":10,"pay_month":4,"pay_amount":null,"wage_rate":null,"worksites":[]}`;

function parseJsonLoose(s) {
  const m = String(s || '').match(/\{[\s\S]*\}/);
  if (!m) throw new HttpError(502, 'LLM did not return JSON');
  return JSON.parse(m[0]);
}

async function extract(text) {
  const messages = [{ role: 'system', content: EXTRACT_PROMPT }, { role: 'user', content: String(text).slice(0, 1000) }];
  if (SARVAM_API_KEY) {
    const r = await fetch(`${SARVAM}/v2/chat/completions`, {
      method: 'POST',
      headers: { 'api-subscription-key': SARVAM_API_KEY, 'content-type': 'application/json' },
      body: JSON.stringify({
        model: CFG.llmModel, messages, temperature: 0, max_tokens: 400,
        reasoning_effort: null, response_format: { type: 'json_object' },
      }),
    });
    if (!r.ok) throw await upstreamError('Sarvam', r);
    const j = await r.json();
    return { data: parseJsonLoose(j.choices?.[0]?.message?.content), provider: `sarvam ${CFG.llmModel}` };
  }
  const r = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: { authorization: `Bearer ${OPENAI_API_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({ model: CFG.openaiModel, messages, temperature: 0, response_format: { type: 'json_object' } }),
  });
  if (!r.ok) throw await upstreamError('OpenAI', r);
  const j = await r.json();
  return { data: parseJsonLoose(j.choices?.[0]?.message?.content), provider: `openai ${CFG.openaiModel}` };
}

// ---------- routes ----------
const TTS_LANGS = new Set(['hi-IN', 'en-IN', 'bn-IN', 'gu-IN', 'kn-IN', 'ml-IN', 'mr-IN', 'od-IN', 'pa-IN', 'ta-IN', 'te-IN']);

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', 'http://local');
  const started = Date.now();
  try {
    if (req.method === 'OPTIONS') { res.writeHead(204, CORS); return res.end(); }
    if (req.method === 'GET' && url.pathname === '/api/health') {
      return send(res, 200, {
        ok: true, stt: sttProvider(), tts: ttsProvider(), llm: llmProvider(),
        models: SARVAM_API_KEY ? { stt: CFG.sttModel, tts: `${CFG.ttsModel} (${CFG.ttsSpeaker})`, llm: CFG.llmModel } : {},
      });
    }
    if (url.pathname.startsWith('/api/') && rateLimited(req)) {
      return send(res, 429, { error: 'rate_limited', message: 'Too many requests, please wait a minute.' });
    }
    if (req.method === 'POST' && url.pathname === '/api/stt') {
      if (!sttProvider()) return keyNotSet(res, 'SARVAM_API_KEY');
      const out = await transcribe(await readAudio(req));
      console.log(`stt ${out.provider} ${Date.now() - started}ms`);
      return send(res, 200, out);
    }
    if (req.method === 'GET' && url.pathname === '/api/tts') {
      if (!ttsProvider()) return keyNotSet(res, 'SARVAM_API_KEY');
      const text = (url.searchParams.get('text') || '').trim();
      const lang = url.searchParams.get('lang') || 'hi-IN';
      if (!text) return send(res, 400, { error: 'missing_text' });
      if (text.length > MAX_TTS_CHARS) return send(res, 413, { error: 'text_too_long' });
      if (!TTS_LANGS.has(lang)) return send(res, 400, { error: 'unsupported_language' });
      await speak(res, text, lang);
      console.log(`tts ${Date.now() - started}ms (${text.length} chars)`);
      return;
    }
    if (req.method === 'POST' && url.pathname === '/api/extract') {
      if (!llmProvider()) return keyNotSet(res, 'SARVAM_API_KEY');
      const body = JSON.parse((await readBody(req)).toString('utf8') || '{}');
      if (!body.text) return send(res, 400, { error: 'missing_text' });
      const out = await extract(body.text);
      console.log(`extract ${out.provider} ${Date.now() - started}ms`);
      return send(res, 200, out);
    }
    if (req.method === 'GET' && STATIC_DIR && !url.pathname.startsWith('/api/')) return serveStatic(res, url.pathname);
    return send(res, 404, { error: 'not_found' });
  } catch (e) {
    // Never log request bodies or headers: they may contain audio or keys.
    console.error(`${req.method} ${url.pathname} failed: ${e.message}`);
    if (res.headersSent) return res.end();
    return send(res, e.status || 500, { error: e.code || 'failed', message: e.message });
  }
});

server.listen(PORT, () => {
  const on = (p) => p ?? 'key not set';
  console.log(`Kaam Ka Hisaab on http://localhost:${PORT}${STATIC_DIR ? ' (serving the app)' : ' (API only)'}`);
  console.log(`  speech-to-text: ${on(sttProvider())} · text-to-speech: ${on(ttsProvider())} · AI extraction: ${on(llmProvider())}`);
});
