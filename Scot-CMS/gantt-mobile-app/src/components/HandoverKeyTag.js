// src/components/HandoverKeyTag.js
// Smooth, attention-grabbing animated "Handover Class Key" badge for classroom bookings.
// Gently rocks the key icon and pulses a warm gold indicator until the room is marked ready,
// then transitions cleanly to "Class Key Handed Over".

import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS } from '../theme/colors';

const HandoverKeyTag = ({ handedOver = false, compact = false }) => {
  const swingAnim = useRef(new Animated.Value(0)).current;
  const pulseAnim = useRef(new Animated.Value(0.45)).current;

  useEffect(() => {
    if (handedOver) {
      swingAnim.setValue(0);
      pulseAnim.setValue(1);
      return undefined;
    }

    const swingLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(swingAnim, {
          toValue: 1,
          duration: 380,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(swingAnim, {
          toValue: -1,
          duration: 420,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(swingAnim, {
          toValue: 0,
          duration: 340,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.delay(1400),
      ])
    );

    const pulseLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: 950,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 0.4,
          duration: 950,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ])
    );

    swingLoop.start();
    pulseLoop.start();

    return () => {
      swingLoop.stop();
      pulseLoop.stop();
    };
  }, [handedOver, swingAnim, pulseAnim]);

  const rotate = swingAnim.interpolate({
    inputRange: [-1, 0, 1],
    outputRange: ['-16deg', '0deg', '18deg'],
  });

  if (handedOver) {
    return (
      <View style={[styles.pill, styles.pillDone, compact && styles.pillCompact]}>
        <Ionicons name="key" size={compact ? 12 : 14} color="#6ee7b7" />
        <Text style={[styles.text, styles.textDone, compact && styles.textCompact]}>
          Class Key Handed Over
        </Text>
      </View>
    );
  }

  return (
    <View style={[styles.pill, styles.pillPending, compact && styles.pillCompact]}>
      <Animated.View style={[styles.pulseDot, { opacity: pulseAnim }]} />
      <Animated.View style={{ transform: [{ rotate }] }}>
        <Ionicons name="key" size={compact ? 13 : 15} color="#fde68a" />
      </Animated.View>
      <Text style={[styles.text, styles.textPending, compact && styles.textCompact]}>
        Handover Class Key
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 7,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1,
  },
  pillCompact: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    gap: 5,
    borderRadius: 8,
  },
  pillPending: {
    backgroundColor: 'rgba(245,158,11,0.16)',
    borderColor: 'rgba(251,191,36,0.48)',
  },
  pillDone: {
    backgroundColor: COLORS.emeraldSoft,
    borderColor: 'rgba(16,185,129,0.4)',
  },
  pulseDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#fbbf24',
  },
  text: {
    fontSize: 12.5,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  textCompact: {
    fontSize: 11,
  },
  textPending: {
    color: '#fef3c7',
  },
  textDone: {
    color: '#6ee7b7',
  },
});

export default HandoverKeyTag;
