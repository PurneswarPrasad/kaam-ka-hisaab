// One hook for "listen to the worker", picking the best key-free option:
//  1. Browser speech recognition (Chrome/Edge, hi-IN) - no key, no server.
//  2. Record audio and send it to the helper API (needs SARVAM_API_KEY or OPENAI_API_KEY).
//  3. Otherwise the typed box (phone keyboards also have a mic for Hindi dictation).
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder } from 'expo-audio';
import { Health, transcribe } from './api';

export type VoiceMode = 'browser' | 'server' | 'none';

interface Options {
  health: Health;
  onText: (text: string) => void;
  onNotice: (message: string) => void;
}

type Recognition = {
  lang: string; interimResults: boolean; maxAlternatives: number; continuous: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void; stop: () => void; abort: () => void;
};

function browserRecognition(): (new () => Recognition) | null {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return null;
  const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function useVoiceInput({ health, onText, onNotice }: Options) {
  const [listening, setListening] = useState(false);
  const [busy, setBusy] = useState(false);
  const recRef = useRef<Recognition | null>(null);
  const gotResult = useRef(false);
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const Rec = browserRecognition();
  const mode: VoiceMode = Rec ? 'browser' : health.stt ? 'server' : 'none';

  useEffect(() => () => recRef.current?.abort(), []);

  const startBrowser = useCallback(() => {
    if (!Rec) return;
    const r = new Rec();
    r.lang = 'hi-IN';
    r.interimResults = false;
    r.maxAlternatives = 1;
    r.continuous = false;
    gotResult.current = false;
    r.onresult = (e) => {
      gotResult.current = true;
      const text = Array.from(e.results).map((res) => res[0]?.transcript ?? '').join(' ');
      onText(text);
    };
    r.onerror = (e) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
        onNotice('Microphone permission denied. Allow the mic, or type below.');
        gotResult.current = true;
      }
    };
    r.onend = () => {
      setListening(false);
      // silence or noise: let the conversation say "Aawaz saaf nahi aayi"
      if (!gotResult.current) onText('');
    };
    recRef.current = r;
    setListening(true);
    r.start();
  }, [Rec, onText, onNotice]);

  const startServer = useCallback(async () => {
    const perm = await requestRecordingPermissionsAsync();
    if (!perm.granted) {
      onNotice('Microphone permission denied. Please type below instead.');
      return;
    }
    await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
    await recorder.prepareToRecordAsync();
    recorder.record();
    setListening(true);
  }, [recorder, onNotice]);

  const stopServer = useCallback(async () => {
    setListening(false);
    setBusy(true);
    try {
      await recorder.stop();
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
      const uri = recorder.uri;
      if (!uri) {
        onText('');
        return;
      }
      const res = await transcribe(uri);
      if (res.ok) onText(res.text);
      else onNotice(res.keyNotSet ? `Speech key not set: ${res.message}` : res.message);
    } finally {
      setBusy(false);
    }
  }, [recorder, onText, onNotice]);

  /** Tap the mic: start listening, or (server mode) tap again to stop and send. */
  const toggle = useCallback(() => {
    if (busy) return;
    if (mode === 'browser') {
      if (listening) recRef.current?.stop();
      else startBrowser();
    } else if (mode === 'server') {
      if (listening) void stopServer();
      else void startServer();
    } else {
      onNotice(Platform.OS === 'web'
        ? 'This browser has no speech recognition and no speech key is set. Use Chrome or Edge, or type below.'
        : 'Speech key not set (SARVAM_API_KEY / OPENAI_API_KEY). Tap the text box and use the keyboard mic to speak Hindi.');
    }
  }, [busy, mode, listening, startBrowser, startServer, stopServer, onNotice]);

  return { mode, listening, busy, toggle };
}
