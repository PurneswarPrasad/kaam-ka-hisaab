// Hindi voice replies.
//  1. Sarvam Bulbul (natural Hindi voice) streamed from the server, when the key is set.
//  2. Otherwise, or if that fails, the device voice: expo-speech on phones, speechSynthesis on web.
import { Platform } from 'react-native';
import * as Speech from 'expo-speech';
import { AudioPlayer, createAudioPlayer, setAudioModeAsync } from 'expo-audio';
import { ttsUrl } from './api';

let muted = false;
let useServer = false;
let webAudio: HTMLAudioElement | null = null;
let nativePlayer: AudioPlayer | null = null;
let token = 0;

/** Turn Sarvam voice on once /api/health says text-to-speech is available. */
export const setServerVoice = (on: boolean) => { useServer = on; };

export const setMuted = (m: boolean) => {
  muted = m;
  if (m) stopSpeaking();
};

export function stopSpeaking(): void {
  token++;
  void Speech.stop();
  if (webAudio) { webAudio.pause(); webAudio = null; }
  if (nativePlayer) {
    try { nativePlayer.pause(); nativePlayer.remove(); } catch { /* already released */ }
    nativePlayer = null;
  }
}

function deviceVoice(text: string, onDone?: () => void) {
  Speech.speak(text, { language: 'hi-IN', rate: 0.92, onDone, onStopped: onDone, onError: () => onDone?.() });
}

function serverVoice(url: string, my: number, fallback: () => void, onDone?: () => void) {
  if (Platform.OS === 'web') {
    const a = new Audio(url);
    webAudio = a;
    a.onended = () => onDone?.();
    a.onerror = () => { if (my === token) fallback(); };
    a.play().catch(() => { if (my === token) fallback(); });
    return;
  }
  void setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false }).catch(() => undefined);
  const p = createAudioPlayer({ uri: url });
  nativePlayer = p;
  let started = false;
  const timer = setTimeout(() => { if (!started && my === token) { stopSpeaking(); fallback(); } }, 6000);
  p.addListener('playbackStatusUpdate', (s) => {
    if (s.playing) started = true;
    if (s.didJustFinish) { clearTimeout(timer); onDone?.(); }
  });
  p.play();
}

export function speakHindi(text: string, onDone?: () => void): void {
  stopSpeaking();
  if (muted || !text) {
    onDone?.();
    return;
  }
  const my = token;
  const url = useServer ? ttsUrl(text) : null;
  if (url) serverVoice(url, my, () => deviceVoice(text, onDone), onDone);
  else deviceVoice(text, onDone);
}
