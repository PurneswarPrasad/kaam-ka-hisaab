// Client for the app's own server (/api). Keys never reach the app: the server holds the
// Sarvam key and the app only sees which services are on. Every call fails soft, so a missing
// server or key just means on-device voice, typing and the rule-based parser.
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import { llmToUtterance, LlmLedger } from '../logic/fromLlm';
import { uploadFileXhr } from './upload';

const SERVER_PORT = 8080;

/**
 * Where the server is:
 *  - EXPO_PUBLIC_API_URL if set (e.g. http://192.168.1.20:8080 or a deployed URL)
 *  - web build: same origin (the server serves the app and /api together)
 *  - Expo Go: the computer running `npx expo start`, on port 8080 (from the dev server's host)
 */
function resolveApiBase(): string | null {
  const fromEnv = process.env.EXPO_PUBLIC_API_URL;
  if (fromEnv) return fromEnv.replace(/\/$/, '');
  if (Platform.OS === 'web') {
    // `npx expo start --web` runs on 8081 without /api; point it at the local server instead
    if (typeof window !== 'undefined' && window.location.port === '8081') {
      return `${window.location.protocol}//${window.location.hostname}:${SERVER_PORT}`;
    }
    return '';
  }
  const host = Constants.expoConfig?.hostUri?.split(':')[0];
  return host ? `http://${host}:${SERVER_PORT}` : null;
}

export const API_BASE: string | null = resolveApiBase();

export interface Health {
  reachable: boolean;
  stt: string | null;
  tts: string | null;
  llm: string | null;
  models: { stt?: string; tts?: string; llm?: string };
}

export const NO_SERVER: Health = { reachable: false, stt: null, tts: null, llm: null, models: {} };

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
  if (API_BASE === null) return NO_SERVER;
  try {
    const r = await withTimeout(`${API_BASE}/api/health`);
    if (!r.ok) return NO_SERVER;
    const j = await r.json();
    return { reachable: true, stt: j.stt ?? null, tts: j.tts ?? null, llm: j.llm ?? null, models: j.models ?? {} };
  } catch {
    return NO_SERVER;
  }
}

export type SttResult = { ok: true; text: string; language: string | null } | { ok: false; keyNotSet: boolean; message: string };

/** Upload a recording (file URI on phones, blob: URL on web) for Sarvam speech-to-text. */
export async function transcribe(uri: string): Promise<SttResult> {
  if (API_BASE === null) return { ok: false, keyNotSet: true, message: 'Server not configured (set EXPO_PUBLIC_API_URL).' };
  try {
    let status: number;
    let j: Record<string, unknown>;
    if (Platform.OS === 'web') {
      const form = new FormData();
      const blob = await (await fetch(uri)).blob();
      form.append('file', blob, blob.type.includes('mp4') ? 'speech.m4a' : 'speech.webm');
      const r = await withTimeout(`${API_BASE}/api/stt`, { method: 'POST', body: form }, 30000);
      status = r.status;
      j = await r.json().catch(() => ({}));
    } else {
      // Phones: XMLHttpRequest, because expo/fetch rejects { uri, name, type } FormData parts
      ({ status, json: j } = await uploadFileXhr(`${API_BASE}/api/stt`, { uri, name: 'speech.m4a', type: 'audio/mp4' }, 30000));
    }
    if (status >= 200 && status < 300) return { ok: true, text: String(j.text ?? ''), language: (j.language as string) ?? null };
    return { ok: false, keyNotSet: j.error === 'key_not_set', message: (j.message as string) ?? `Speech server error ${status}` };
  } catch (e) {
    return { ok: false, keyNotSet: false, message: `Speech server not reachable: ${(e as Error).message}` };
  }
}

/** URL of Sarvam Bulbul speech for a Hindi line (streamed MP3), or null without a server. */
export function ttsUrl(text: string, lang = 'hi-IN'): string | null {
  if (API_BASE === null) return null;
  const base = API_BASE || (typeof window !== 'undefined' ? window.location.origin : '');
  return `${base}/api/tts?lang=${lang}&text=${encodeURIComponent(text)}`;
}

/** Ask Sarvam-105B to restate an utterance the rules could not fully read. Null when unavailable. */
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
