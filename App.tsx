import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as Clipboard from 'expo-clipboard';
import { ConvState, Input, initialState, step } from './src/logic/conversation';
import { noteAsSpeech, noteAsText } from './src/logic/messages';
import { parseUtterance } from './src/logic/parser';
import { DEMO_WORKERS, DemoWorker } from './src/demo/workers';
import { getHealth, Health, llmRestate, NO_SERVER } from './src/voice/api';
import { needsAiHelp } from './src/logic/aiAssist';
import { setMuted, setServerVoice, speakHindi, stopSpeaking } from './src/voice/speak';
import { useVoiceInput } from './src/voice/useVoiceInput';
import { LedgerCard } from './src/ui/LedgerCard';
import { MicButton } from './src/ui/MicButton';
import { NoteCard } from './src/ui/NoteCard';
import { NumberPad } from './src/ui/NumberPad';
import { C } from './src/ui/theme';

export default function App() {
  const [conv, setConv] = useState<ConvState>(() => initialState());
  const convRef = useRef(conv);
  const [health, setHealth] = useState<Health>(NO_SERVER);
  const [notice, setNotice] = useState<string | null>(null);
  const [typed, setTyped] = useState('');
  const [muted, setMute] = useState(false);
  const [demo, setDemo] = useState<{ worker: DemoWorker; index: number } | null>(null);
  const [thinking, setThinking] = useState(false);

  useEffect(() => {
    void getHealth().then((h) => {
      setHealth(h);
      setServerVoice(!!h.tts);
    });
  }, []);

  const apply = useCallback((input: Input) => {
    const next = step(convRef.current, input);
    convRef.current = next;
    setConv(next);
    speakHindi(next.reply.dev);
  }, []);

  /** Everything the worker says (voice, typed or demo) comes through here. */
  const handleText = useCallback(async (raw: string) => {
    setNotice(null);
    let text = raw;
    const cur = convRef.current;
    // Optional: if the rules clearly missed something and Sarvam-105B is on, let it restate the sentence.
    // The result still goes through the same read-back and confirmation.
    if (cur.stage === 'collect' && health.llm && needsAiHelp(text, parseUtterance(text))) {
      setThinking(true);
      text = (await llmRestate(text)) ?? text;
      setThinking(false);
    }
    apply({ type: 'text', text });
  }, [apply, health.llm]);

  const voice = useVoiceInput({ health, onText: (t) => void handleText(t), onNotice: setNotice });

  const restart = useCallback((worker?: DemoWorker) => {
    stopSpeaking();
    setDemo(worker ? { worker, index: 0 } : null);
    setNotice(null);
    apply({ type: 'restart' });
  }, [apply]);

  const sayNextDemoLine = () => {
    if (!demo) return;
    const line = demo.worker.lines[demo.index];
    if (line === undefined) return;
    setDemo({ ...demo, index: demo.index + 1 });
    void handleText(line);
  };

  const share = async () => {
    const text = noteAsText(conv.ledger);
    try {
      if (Platform.OS === 'web') {
        const nav = typeof navigator !== 'undefined' ? (navigator as Navigator & { share?: (d: { text: string }) => Promise<void> }) : undefined;
        if (nav?.share) await nav.share({ text });
        else {
          await Clipboard.setStringAsync(text);
          setNotice('Note copied. Paste it in WhatsApp or SMS. / Note copy ho gaya.');
        }
      } else {
        await Share.share({ message: text });
      }
    } catch {
      await Clipboard.setStringAsync(text);
      setNotice('Note copied to clipboard.');
    }
  };

  const toggleMute = () => {
    setMuted(!muted);
    setMute(!muted);
  };

  const voiceHint = voice.mode === 'server'
    ? `Sarvam ${health.models.stt ?? 'speech-to-text'} · stops by itself when you pause`
    : voice.mode === 'browser' ? 'Browser speech, Hindi (hi-IN) · Sarvam key not set (optional)'
      : 'Voice key not set · type below or use your keyboard mic';
  const demoLine = demo ? demo.worker.lines[demo.index] : undefined;
  const hasLedger = conv.ledger.daysWorked !== undefined || conv.ledger.daysPaid !== undefined || conv.ledger.month !== undefined;

  return (
    <View style={styles.root}>
      <StatusBar style="dark" />
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <Text style={styles.brand}>Kaam Ka Hisaab</Text>
            <Text style={styles.tag}>काम का हिसाब · Speak your workdays, find your missing wages</Text>
          </View>
          <Pressable onPress={toggleMute} style={styles.iconBtn} accessibilityLabel={muted ? 'Unmute voice' : 'Mute voice'}>
            <Text style={{ fontSize: 22 }}>{muted ? '🔇' : '🔊'}</Text>
          </Pressable>
        </View>

        <Pressable style={styles.bubble} onPress={() => speakHindi(conv.reply.dev)} accessibilityLabel="Play the question again" testID="app-reply">
          <Text style={styles.bubbleHi}>🗣️ {conv.reply.hi}</Text>
          <Text style={styles.bubbleEn}>{conv.reply.en}</Text>
          <Text style={styles.replay}>🔁 Dobara suniye · tap to hear again</Text>
        </Pressable>

        {demo && (
          <View style={styles.demoBox} testID="demo-panel">
            <Text style={styles.demoTitle}>{demo.worker.icon} Demo: {demo.worker.name} · {demo.worker.story}</Text>
            {demoLine !== undefined ? (
              <>
                <Text style={styles.demoLine}>Next line: “{demoLine || '(background noise, nothing clear)'}”</Text>
                <Pressable style={styles.demoBtn} onPress={sayNextDemoLine} testID="demo-next">
                  <Text style={styles.demoBtnText}>▶ Say this line</Text>
                </Pressable>
              </>
            ) : <Text style={styles.demoLine}>Demo complete. Try another worker below.</Text>}
          </View>
        )}

        {notice && <Text style={styles.notice} testID="notice">ℹ️ {notice}</Text>}
        {thinking && <Text style={styles.notice}>🤖 Samajh raha hoon… (AI extraction)</Text>}

        {conv.stage !== 'summary' && (
          <MicButton listening={voice.listening} busy={voice.busy || thinking} onPress={voice.toggle} hint={voiceHint} />
        )}

        {conv.stage === 'confirm' && (
          <View style={styles.choiceRow}>
            <Big label="✅ Haan" en="Yes" color={C.paid} onPress={() => void handleText('haan')} />
            <Big label="✖️ Nahi" en="No" color={C.pending} onPress={() => void handleText('nahi')} />
          </View>
        )}
        {conv.stage === 'choice' && conv.choiceOf && (
          <View style={styles.choiceRow}>
            {conv.choiceOf.options.map((o) => (
              <Big key={o} label={String(o)} en="din / days" color={C.worked} onPress={() => void handleText(String(o))} />
            ))}
          </View>
        )}
        {conv.stage === 'wage' && (
          <View style={styles.choiceRow}>
            <Big label="⏭️ Pata nahi" en="Skip, show days only" color={C.sub} onPress={() => void handleText('pata nahi')} />
          </View>
        )}
        {conv.showPad && (conv.stage === 'collect' || conv.stage === 'choice') && conv.expect !== 'wageRate' && (
          <NumberPad forMonth={conv.expect === 'month'} onPick={(value) => apply({ type: 'pad', value })} />
        )}

        {hasLedger && <LedgerCard ledger={conv.ledger} />}

        {conv.stage === 'summary' && (
          <NoteCard
            ledger={conv.ledger}
            onPlay={() => speakHindi(noteAsSpeech(conv.ledger))}
            onShare={() => void share()}
            onRestart={() => restart()}
          />
        )}

        <View style={styles.typeRow}>
          <TextInput
            value={typed}
            onChangeText={setTyped}
            placeholder="Ya yahan likhiye / or type here"
            style={styles.input}
            onSubmitEditing={() => { if (typed.trim()) { void handleText(typed); setTyped(''); } }}
            returnKeyType="send"
            testID="text-input"
          />
          <Pressable style={styles.send} onPress={() => { if (typed.trim()) { void handleText(typed); setTyped(''); } }} testID="send">
            <Text style={{ color: '#fff', fontWeight: '700' }}>Bhejo</Text>
          </Pressable>
        </View>

        <View style={styles.history}>
          {conv.history.slice(-8).map((t, i) => (
            <Text key={i} style={[styles.turn, t.who === 'worker' && styles.turnWorker]}>
              {t.who === 'app' ? '📱 ' : '🧑🏽 '}{t.text}
            </Text>
          ))}
        </View>

        <Text style={styles.section}>Demo workers (fictional) · try without a mic</Text>
        <View style={styles.demoList}>
          {DEMO_WORKERS.map((w) => (
            <Pressable key={w.id} style={[styles.worker, demo?.worker.id === w.id && styles.workerOn]} onPress={() => restart(w)} testID={`demo-${w.id}`}>
              <Text style={{ fontSize: 30 }}>{w.icon}</Text>
              <Text style={styles.workerName}>{w.name}</Text>
              <Text style={styles.workerStory}>{w.story}</Text>
            </Pressable>
          ))}
        </View>
        {conv.stage !== 'summary' && (
          <Pressable onPress={() => restart()} style={styles.restart}><Text style={styles.restartText}>🔄 Naya hisaab · Start over</Text></Pressable>
        )}

        <View style={styles.footer}>
          <Text style={styles.footText}>
            {health.tts ? `🔊 Voice: Sarvam ${health.models.tts ?? 'Bulbul'}` : '🔊 Voice: device text-to-speech'}
            {' · '}{health.llm ? `🤖 Backup understanding: ${health.llm === 'sarvam' ? `Sarvam ${health.models.llm ?? ''}` : health.llm}` : '🧮 Rule-based Hindi parser'}
            {!health.reachable ? ' · Server not connected: Sarvam key not set / offline (optional)' : !health.stt ? ' · SARVAM_API_KEY not set (optional)' : ''}
          </Text>
          <Text style={styles.footText}>
            🔒 No login. Your hisaab stays on this phone. {health.stt ? 'Voice clips are sent to Sarvam AI only to turn them into text. ' : ''}Not connected to any government system. Amounts are approximate.
          </Text>
        </View>
      </ScrollView>
    </View>
  );
}

function Big({ label, en, color, onPress }: { label: string; en: string; color: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={[styles.big, { borderColor: color }]} accessibilityRole="button" accessibilityLabel={en}>
      <Text style={[styles.bigLabel, { color }]}>{label}</Text>
      <Text style={styles.bigEn}>{en}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  scroll: { padding: 16, paddingTop: Platform.OS === 'web' ? 16 : 52, gap: 12, width: '100%', maxWidth: 520, alignSelf: 'center' },
  header: { flexDirection: 'row', alignItems: 'center' },
  brand: { fontSize: 28, fontWeight: '800', color: C.brandDark },
  tag: { fontSize: 13, color: C.sub },
  iconBtn: { padding: 10, borderRadius: 24, backgroundColor: C.card, borderWidth: 1, borderColor: C.line },
  bubble: { backgroundColor: C.brand, borderRadius: 18, padding: 16, gap: 6 },
  bubbleHi: { color: '#fff', fontSize: 21, fontWeight: '700', lineHeight: 29 },
  bubbleEn: { color: '#D7EFE8', fontSize: 14 },
  replay: { color: '#BFE3D8', fontSize: 12 },
  notice: { backgroundColor: '#FFF4D6', padding: 10, borderRadius: 10, color: C.ink, fontSize: 14 },
  choiceRow: { flexDirection: 'row', gap: 10 },
  big: { flex: 1, alignItems: 'center', paddingVertical: 14, borderRadius: 16, borderWidth: 3, backgroundColor: C.card },
  bigLabel: { fontSize: 26, fontWeight: '800' },
  bigEn: { fontSize: 12, color: C.sub },
  demoBox: { backgroundColor: '#EEF2FF', borderRadius: 14, padding: 12, gap: 8, borderWidth: 1, borderColor: '#C7D2FE' },
  demoTitle: { fontWeight: '700', color: C.ink, fontSize: 15 },
  demoLine: { color: C.ink, fontSize: 15, fontStyle: 'italic' },
  demoBtn: { backgroundColor: '#4338CA', padding: 12, borderRadius: 12, alignItems: 'center' },
  demoBtnText: { color: '#fff', fontWeight: '700', fontSize: 16 },
  typeRow: { flexDirection: 'row', gap: 8 },
  input: { flex: 1, backgroundColor: C.card, borderWidth: 1, borderColor: C.line, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16 },
  send: { backgroundColor: C.brand, borderRadius: 12, paddingHorizontal: 16, justifyContent: 'center' },
  history: { gap: 4 },
  turn: { fontSize: 13, color: C.sub },
  turnWorker: { color: C.ink, fontWeight: '600' },
  section: { fontSize: 15, fontWeight: '700', color: C.ink, marginTop: 6 },
  demoList: { flexDirection: 'row', gap: 8 },
  worker: { flex: 1, backgroundColor: C.card, borderRadius: 14, padding: 10, borderWidth: 1, borderColor: C.line, alignItems: 'center', gap: 2 },
  workerOn: { borderColor: '#4338CA', borderWidth: 2 },
  workerName: { fontWeight: '700', fontSize: 15, color: C.ink },
  workerStory: { fontSize: 11, color: C.sub, textAlign: 'center' },
  restart: { alignItems: 'center', padding: 8 },
  restartText: { color: C.brandDark, fontWeight: '600' },
  footer: { gap: 4, paddingVertical: 8 },
  footText: { fontSize: 11, color: C.sub, textAlign: 'center' },
});
