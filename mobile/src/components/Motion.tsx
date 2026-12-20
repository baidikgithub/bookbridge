import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';

// Small, built-in animations (no extra native dependency). Every one is skipped when the
// phone's "Remove animations" / Reduce Motion setting is on.

export function useReduceMotion() {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled().then(v => alive && setReduce(v));
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce);
    return () => {
      alive = false;
      sub.remove();
    };
  }, []);
  return reduce;
}

const EASE_OUT = Easing.bezier(0.22, 1, 0.36, 1);

// Fades a block in while it rises (or grows) into place. Use `delay` to stagger siblings.
export function FadeIn({
  delay = 0,
  duration = 420,
  from = 16,
  scale,
  style,
  children,
}: {
  delay?: number;
  duration?: number;
  from?: number; // starting offset below its final position, in points
  scale?: number; // starting scale, e.g. 0.92, for a gentle zoom-in
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}) {
  const reduce = useReduceMotion();
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (reduce) {
      progress.setValue(1);
      return;
    }
    const anim = Animated.timing(progress, { toValue: 1, duration, delay, easing: EASE_OUT, useNativeDriver: true });
    anim.start();
    return () => anim.stop();
  }, [reduce, progress, delay, duration]);

  const transform: any[] = [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [from, 0] }) }];
  if (scale !== undefined) {
    transform.push({ scale: progress.interpolate({ inputRange: [0, 1], outputRange: [scale, 1] }) });
  }
  return <Animated.View style={[style, { opacity: progress, transform }]}>{children}</Animated.View>;
}

// Slides a whole screen in from the side it's coming from: right when moving forward,
// left when going back. Give it a new `key` for each screen so it replays.
export function SlideIn({
  direction,
  style,
  children,
}: {
  direction: 'forward' | 'back';
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}) {
  const reduce = useReduceMotion();
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (reduce) {
      progress.setValue(1);
      return;
    }
    const anim = Animated.timing(progress, { toValue: 1, duration: 300, easing: EASE_OUT, useNativeDriver: true });
    anim.start();
    return () => anim.stop();
  }, [reduce, progress]);

  const offset = direction === 'forward' ? 48 : -48;
  return (
    <Animated.View
      style={[
        styles.fill,
        style,
        {
          opacity: progress,
          transform: [{ translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [offset, 0] }) }],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
