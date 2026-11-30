import { StyleSheet, Text, View } from 'react-native';
import { Ledger, lateCheck, pendingDays } from '../logic/ledger';
import { MONTH_NAMES } from '../logic/lexicon';
import { C } from './theme';

function Row({ icon, label, en, value, color }: { icon: string; label: string; en: string; value?: number; color: string }) {
  return (
    <View style={[styles.row, { borderLeftColor: color }]} accessibilityLabel={`${en}: ${value ?? 'not known yet'}`}>
      <Text style={styles.icon}>{icon}</Text>
      <View style={{ flex: 1 }}>
        <Text style={styles.label}>{label}</Text>
        <Text style={styles.en}>{en}</Text>
      </View>
      <Text style={[styles.value, { color }]}>{value ?? '–'}</Text>
    </View>
  );
}

export function LedgerCard({ ledger }: { ledger: Ledger }) {
  const pending = pendingDays(ledger);
  const late = lateCheck(ledger);
  const pay = ledger.payment;
  return (
    <View style={styles.card} testID="ledger-card">
      <View style={styles.head}>
        <Text style={styles.title}>📒 {ledger.month ? MONTH_NAMES[ledger.month] : 'Mahina ?'}</Text>
        {ledger.sites.length > 0 && <Text style={styles.sites}>📍 {ledger.sites.join(' · ')}</Text>}
      </View>
      <Row icon="⛏️" label="Kaam kiya" en="Days worked" value={ledger.daysWorked} color={C.worked} />
      <Row icon="✅" label="Paisa mila" en="Days paid" value={ledger.daysPaid} color={C.paid} />
      <Row icon="⏳" label="Baaki" en="Days pending" value={pending} color={C.pending} />
      {pay.day !== undefined && (
        <View style={[styles.payChip, late?.late && styles.payLate]}>
          <Text style={[styles.payText, late?.late && { color: C.late }]}>
            {late?.late ? '⚠️ Der se aaya · Late: ' : '💰 Paisa aaya · Paid on: '}
            {pay.day} {MONTH_NAMES[late?.paidOn.month ?? pay.month ?? ledger.month ?? 0] ?? ''}
            {late ? ` · ${late.delayDays} din baad` : ''}
            {pay.amount !== undefined ? ` · ₹${pay.amount}` : ''}
          </Text>
        </View>
      )}
      {ledger.wageRate !== undefined && <Text style={styles.wage}>Mazdoori / day wage: ₹{ledger.wageRate} (approx.)</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: C.card, borderRadius: 18, padding: 14, gap: 8, borderWidth: 1, borderColor: C.line },
  head: { gap: 2 },
  title: { fontSize: 20, fontWeight: '700', color: C.ink },
  sites: { fontSize: 14, color: C.sub },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6, paddingLeft: 10, borderLeftWidth: 6, borderRadius: 6, backgroundColor: '#FBFAF7' },
  icon: { fontSize: 26 },
  label: { fontSize: 18, fontWeight: '600', color: C.ink },
  en: { fontSize: 12, color: C.sub },
  value: { fontSize: 40, fontWeight: '800', minWidth: 64, textAlign: 'right', paddingRight: 8 },
  payChip: { padding: 10, borderRadius: 10, backgroundColor: '#EEF7F0' },
  payLate: { backgroundColor: '#FFF1E0', borderWidth: 2, borderColor: C.late },
  payText: { fontSize: 15, fontWeight: '600', color: C.paid },
  wage: { fontSize: 14, color: C.sub },
});
