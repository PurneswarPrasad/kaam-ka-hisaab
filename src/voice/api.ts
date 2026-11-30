// Talks to the optional helper API. Every call fails soft: no server or no key
// just means the app keeps using browser speech or typing.
import { Platform } from 'react-native';
import { llmToUtterance, LlmLedger } from '../logic/fromLlm';

const fromEnv = process.env.EXPO_PUBLIC_API_URL;
/** Web build served by docker: same origin (nginx proxies /api). Phone: set EXPO_PUBLIC_API_URL. */
export const API_BASE: string | null = fromEnv !== undefined && fromEnv !== '' ? fromEnv.replace(/\/$/, '')
  : Platform.OS === 'web' ? '' : null;

export interface Health { reachable: boolean; stt: string | null; llm: string | null }

async function withTimeout(url: string, init: RequestInit = {}, ms = 3000): Promise<Response> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: ctrl.signal });
  } finally {
    clearTimeout(t);
  }
}

export async function getHealth(): Promise<Health> {
  if (API_BASE === null) return { reachable: false, stt: null, llm: null };
  try {
    const r = await withTimeout(`${API_BASE}/api/health`);
    if (!r.ok) return { reachable: false, stt: null, llm: null };
    const j = await r.json();
    return { reachable: true, stt: j.stt ?? null, llm: j.llm ?? null };
  } catch {
    return { reachable: false, stt: null, llm: null };
  }
}

export type SttResult = { ok: true; text: string } | { ok: false; keyNotSet: boolean; message: string };

/** Upload a recording (file URI on phones, blob: URL on web) for transcription. */
export async function transcribe(uri: string): Promise<SttResult> {
  if (API_BASE === null) return { ok: false, keyNotSet: true, message: 'Speech server not configured (EXPO_PUBLIC_API_URL not set).' };
  try {
    const form = new FormData();
    if (Platform.OS === 'web') {
      const blob = await (await fetch(uri)).blob();
      form.append('file', blob, 'speech.webm');
    } else {
      // React Native's FormData accepts a { uri, name, type } file descriptor
      form.append('file', { uri, name: 'speech.m4a', type: 'audio/m4a' } as unknown as Blob);
    }
    const r = await withTimeout(`${API_BASE}/api/stt`, { method: 'POST', body: form }, 30000);
    const j = await r.json().catch(() => ({}));
    if (r.ok) return { ok: true, text: String(j.text ?? '') };
    return { ok: false, keyNotSet: j.error === 'key_not_set', message: j.message ?? `Speech server error ${r.status}` };
  } catch (e) {
    return { ok: false, keyNotSet: false, message: `Speech server not reachable: ${(e as Error).message}` };
  }
}

/** Ask the LLM to restate an utterance the rules could not read. Returns null when unavailable. */
export async function llmRestate(text: string): Promise<string | null> {
  if (API_BASE === null || !text.trim()) return null;
  try {
    const r = await withTimeout(`${API_BASE}/api/extract`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text }),
    }, 15000);
    if (!r.ok) return null;
    const j = (await r.json()) as { data?: LlmLedger };
    const s = j.data ? llmToUtterance(j.data) : '';
    return s || null;
  } catch {
    return null;
  }
}
