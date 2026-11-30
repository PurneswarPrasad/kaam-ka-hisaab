// Hindi text-to-speech. expo-speech uses the phone's voice on Android/iOS and
// the browser's speechSynthesis on web. No key needed.
import * as Speech from 'expo-speech';

let muted = false;
export const setMuted = (m: boolean) => {
  muted = m;
  if (m) Speech.stop();
};

export function speakHindi(text: string, onDone?: () => void): void {
  Speech.stop();
  if (muted || !text) {
    onDone?.();
    return;
  }
  Speech.speak(text, { language: 'hi-IN', rate: 0.92, onDone, onStopped: onDone, onError: () => onDone?.() });
}

export const stopSpeaking = () => Speech.stop();
