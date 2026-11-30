// One hook for "listen to the worker", picking the best option available:
//  1. Sarvam speech-to-text (Saaras v4, Hindi code-mixed) via the server, on phones and every
//     browser, when SARVAM_API_KEY is set. Recording stops by itself after a pause.
//  2. Browser speech recognition (Chrome/Edge, hi-IN): no key, no server.
//  3. Otherwise the typed box (phone keyboards also have a mic for Hindi dictation).
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import {
  RecordingOptions, RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync,
  useAudioRecorder, useAudioRecorderState,
} from 'expo-audio';
import { Health, transcribe } from './api';
import { stopSpeaking } from './speak';

export type VoiceMode = 'server' | 'browser' | 'none';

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

/** Small mono recording: speech only needs 16 kHz, and smaller uploads are faster on 2G/3G. */
const SPEECH_RECORDING: RecordingOptions = {
  ...RecordingPresets.HIGH_QUALITY,
  sampleRate: 16000,
  numberOfChannels: 1,
  bitRate: 32000,
  isMeteringEnabled: true,
};

/** Voice-activity thresholds on the recorder's metering level (dBFS). */
const SPEECH_DB = -38;
const SILENCE_MS_AFTER_SPEECH = 1500;
const NO_SPEECH_TIMEOUT_MS = 7000;
const MAX_RECORDING_MS = 25000; // Sarvam REST accepts clips up to 30 s

export function useVoiceInput({ health, onText, onNotice }: Options) {
  const [listening, setListening] = useState(false);
  const [busy, setBusy] = useState(false);
  const recRef = useRef<Recognition | null>(null);
  const gotResult = useRef(false);
  const recorder = useAudioRecorder(SPEECH_RECORDING);
  const recState = useAudioRecorderState(recorder, 200);
  const vad = useRef({ heard: false, lastLoud: 0, started: 0 });
  const Rec = browserRecognition();
  const mode: VoiceMode = health.stt ? 'server' : Rec ? 'browser' : 'none';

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
      onText(Array.from(e.results).map((res) => res[0]?.transcript ?? '').join(' '));
    };
    r.onerror = (e) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
        onNotice('Microphone permission denied. Allow the mic, or type below.');
        gotResult.current = true;
      }
    };
    r.onend = () => {
      setListening(false);
      if (!gotResult.current) onText(''); // silence or noise -> "Aawaz saaf nahi aayi"
    };
    recRef.current = r;
    setListening(true);
    r.start();
  }, [Rec, onText, onNotice]);

  const startServer = useCallback(async () => {
    try {
      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) {
        onNotice('Microphone permission denied. Please type below instead.');
        return;
      }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      vad.current = { heard: false, lastLoud: Date.now(), started: Date.now() };
      setListening(true);
    } catch (e) {
      onNotice(`Could not start the microphone: ${(e as Error).message}. Please type below.`);
    }
  }, [recorder, onNotice]);

  const stopServer = useCallback(async () => {
    setListening(false);
    setBusy(true);
    try {
      await recorder.stop();
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => undefined);
      const uri = recorder.uri;
      if (!uri || !vad.current.heard) {
        onText('');
        return;
      }
      const res = await transcribe(uri);
      if (res.ok) onText(res.text);
      else onNotice(res.keyNotSet ? `Speech key not set: ${res.message}` : res.message);
    } catch (e) {
      onNotice(`Recording failed: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  }, [recorder, onText, onNotice]);

  // Stop automatically after the worker pauses, so they only tap once.
  useEffect(() => {
    if (!listening || mode !== 'server') return;
    const now = Date.now();
    const level = recState.metering;
    const v = vad.current;
    // No metering on this device: treat as speech and rely on the timers / a second tap
    if (level === undefined || level > SPEECH_DB) {
      if (level !== undefined || now - v.started > 800) v.heard = true;
      if (level !== undefined) v.lastLoud = now;
    }
    const silentFor = now - v.lastLoud;
    if ((v.heard && level !== undefined && silentFor > SILENCE_MS_AFTER_SPEECH)
      || (!v.heard && now - v.started > NO_SPEECH_TIMEOUT_MS)
      || now - v.started > MAX_RECORDING_MS) {
      void stopServer();
    }
  }, [recState, listening, mode, stopServer]);

  /** Tap the mic to start; it stops by itself after a pause (or tap again to stop now). */
  const toggle = useCallback(() => {
    if (busy) return;
    stopSpeaking();
    if (mode === 'server') {
      if (listening) void stopServer();
      else void startServer();
    } else if (mode === 'browser') {
      if (listening) recRef.current?.stop();
      else startBrowser();
    } else {
      onNotice(Platform.OS === 'web'
        ? 'Speech key not set (SARVAM_API_KEY) and this browser has no speech recognition. Use Chrome or Edge, or type below.'
        : 'Speech key not set (SARVAM_API_KEY) or server not reachable. Tap the text box and use the keyboard mic to speak Hindi.');
    }
  }, [busy, mode, listening, startBrowser, startServer, stopServer, onNotice]);

  return { mode, listening, busy, toggle };
}
