import { Pressable, StyleSheet, Text, View } from 'react-native';
import { MONTH_NAMES } from '../logic/lexicon';
import { C } from './theme';

/** Big number buttons shown after two unclear answers, for that one field only. */
export function NumberPad({ forMonth, onPick }: { forMonth: boolean; onPick: (n: number) => void }) {
  const values = forMonth ? Array.from({ length: 12 }, (_, i) => i + 1) : Array.from({ length: 32 }, (_, i) => i);
  return (
    <View style={styles.grid} testID="number-pad">
      {values.map((v) => (
        <Pressable key={v} onPress={() => onPick(v)} style={[styles.key, forMonth && styles.monthKey]} accessibilityRole="button">
          <Text style={[styles.text, forMonth && { fontSize: 15 }]}>{forMonth ? MONTH_NAMES[v].slice(0, 3) : v}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' },
  key: { width: 56, height: 56, borderRadius: 12, backgroundColor: C.card, borderWidth: 2, borderColor: C.brand, alignItems: 'center', justifyContent: 'center' },
  monthKey: { width: 72 },
  text: { fontSize: 22, fontWeight: '700', color: C.brandDark },
});
