import { useEffect, useRef } from 'react';
import { ActivityIndicator, Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { C } from './theme';

interface Props { listening: boolean; busy: boolean; onPress: () => void; hint: string }

export function MicButton({ listening, busy, onPress, hint }: Props) {
  const pulse = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (!listening) {
      pulse.setValue(1);
      return;
    }
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 1.12, duration: 500, useNativeDriver: false }),
      Animated.timing(pulse, { toValue: 1, duration: 500, useNativeDriver: false }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [listening, pulse]);

  return (
    <View style={styles.wrap}>
      <Animated.View style={{ transform: [{ scale: pulse }] }}>
        <Pressable
          onPress={onPress}
          accessibilityRole="button"
          accessibilityLabel={listening ? 'Stop listening' : 'Tap and speak'}
          testID="mic-button"
          style={[styles.btn, listening && { backgroundColor: C.micLive }]}
        >
          {busy ? <ActivityIndicator color="#fff" size="large" /> : <Text style={styles.icon}>{listening ? '⏺' : '🎤'}</Text>}
        </Pressable>
      </Animated.View>
      <Text style={styles.label}>{listening ? 'Sun raha hoon… / Listening' : 'Dabaiye aur boliye'}</Text>
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', gap: 6, paddingVertical: 8 },
  btn: {
    width: 132, height: 132, borderRadius: 66, backgroundColor: C.mic, alignItems: 'center', justifyContent: 'center',
    shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 6,
  },
  icon: { fontSize: 60, color: '#fff' },
  label: { fontSize: 18, fontWeight: '700', color: C.ink },
  hint: { fontSize: 12, color: C.sub, textAlign: 'center' },
});
