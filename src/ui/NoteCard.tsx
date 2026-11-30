import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ledger } from '../logic/ledger';
import { buildNote } from '../logic/messages';
import { C } from './theme';

interface Props { ledger: Ledger; onPlay: () => void; onShare: () => void; onRestart: () => void }

export function NoteCard({ ledger, onPlay, onShare, onRestart }: Props) {
  const note = buildNote(ledger);
  return (
    <View style={styles.card} testID="note-card">
      <Text style={styles.title}>🧾 Panchayat ke liye note</Text>
      <Text style={styles.sub}>Note for the panchayat or helpdesk · approximate</Text>
      {note.lines.map((l, i) => {
        const isLate = note.late?.late && i === note.lines.length - 1;
        return (
          <View key={i} style={[styles.line, isLate && styles.late]}>
            <Text style={[styles.hi, isLate && { color: C.late }]}>{isLate ? '⚠️ ' : ''}{l.hi}</Text>
            <Text style={styles.en}>{l.en}</Text>
          </View>
        );
      })}
      <Text style={styles.qHead}>❓ Poochhiye / Ask</Text>
      {note.questions.map((q, i) => (
        <View key={i} style={styles.line}>
          <Text style={styles.hi}>{i + 1}. {q.hi}</Text>
          <Text style={styles.en}>{q.en}</Text>
        </View>
      ))}
      <Text style={styles.disclaimer}>
        Yeh sarkari record nahi hai. Job card ya passbook saath le jaiye. · Not an official record; amounts are estimates from what you said.
      </Text>
      <View style={styles.actions}>
        <Action icon="🔊" label="Sunaiye" en="Play aloud" onPress={onPlay} />
        <Action icon="📤" label="Bhejiye" en="Share" onPress={onShare} />
        <Action icon="🔄" label="Naya" en="Start over" onPress={onRestart} />
      </View>
    </View>
  );
}

function Action({ icon, label, en, onPress }: { icon: string; label: string; en: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={styles.action} accessibilityRole="button" accessibilityLabel={en}>
      <Text style={{ fontSize: 28 }}>{icon}</Text>
      <Text style={styles.aLabel}>{label}</Text>
      <Text style={styles.aEn}>{en}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: C.card, borderRadius: 18, padding: 14, gap: 8, borderWidth: 2, borderColor: C.brand },
  title: { fontSize: 20, fontWeight: '800', color: C.ink },
  sub: { fontSize: 12, color: C.sub, marginTop: -6 },
  line: { gap: 1 },
  late: { backgroundColor: '#FFF1E0', padding: 8, borderRadius: 8 },
  hi: { fontSize: 16, color: C.ink, fontWeight: '600' },
  en: { fontSize: 12, color: C.sub },
  qHead: { fontSize: 17, fontWeight: '700', color: C.ink, marginTop: 4 },
  disclaimer: { fontSize: 11, color: C.sub, fontStyle: 'italic' },
  actions: { flexDirection: 'row', gap: 8, marginTop: 4 },
  action: { flex: 1, alignItems: 'center', padding: 10, borderRadius: 14, backgroundColor: '#EAF4F1' },
  aLabel: { fontSize: 15, fontWeight: '700', color: C.brandDark },
  aEn: { fontSize: 11, color: C.sub },
});
