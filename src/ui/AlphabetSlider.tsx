/**
 * The A–Z slider on the right edge of the app drawer. It is part of the drawer, so it arrives and
 * leaves with it. Sliding along it bends the letters into a wave and glides the list along.
 */
import React, {memo, useEffect, useMemo, useRef, useState} from 'react';
import {Animated, Easing, Keyboard, PanResponder, StyleSheet, Text, View, useWindowDimensions} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {native} from '../native';
import {runtime} from '../store/store';
import {useTheme} from '../theme';

/** How far the letter under the finger moves out. */
const REACH = 36;
const BUBBLE = 62;
const STRIP = 30;
/** How long the chosen letter stays highlighted after the finger lifts. */
const LINGER = 1400;

function useKeyboardShown() {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const on = Keyboard.addListener('keyboardDidShow', () => setShown(true));
    const off = Keyboard.addListener('keyboardDidHide', () => setShown(false));
    return () => {
      on.remove();
      off.remove();
    };
  }, []);
  return shown;
}

const Letter = memo(function Letter({
  letter,
  index,
  step,
  y,
  presence,
  color,
}: {
  letter: string;
  index: number;
  step: number;
  y: Animated.Value;
  presence: Animated.Value;
  color: string;
}) {
  const motion = useMemo(() => {
    const c = index * step + step / 2;
    const bump = y.interpolate({
      inputRange: [-4, -2.6, -1.3, 0, 1.3, 2.6, 4].map(k => c + k * step),
      outputRange: [0, 0.2, 0.72, 1, 0.72, 0.2, 0],
      extrapolate: 'clamp',
    });
    const amount = Animated.multiply(presence, bump);
    return {
      height: step,
      opacity: presence.interpolate({inputRange: [0, 1], outputRange: [0.85, 1]}),
      transform: [
        {translateX: amount.interpolate({inputRange: [0, 1], outputRange: [0, -REACH]})},
        {scale: amount.interpolate({inputRange: [0, 1], outputRange: [1, 1.6]})},
      ],
    };
  }, [index, step, y, presence]);
  return (
    <Animated.View style={[styles.letterBox, motion]}>
      <Text style={[styles.letter, {color, lineHeight: step}]}>{letter}</Text>
    </Animated.View>
  );
});

/** Only this text changes from letter to letter, so the moving parts are never re-rendered. */
function BubbleText() {
  const t = useTheme();
  const letter = runtime.use(s => s.scrub);
  const last = useRef('');
  if (letter !== null) {
    last.current = letter;
  }
  return <Text style={[styles.bubbleText, {color: t.onAccent, fontFamily: t.fontStrong}]}>{last.current}</Text>;
}

export function AlphabetSlider({
  letters,
  visible,
  offsetTop,
  onStart,
  onScrub,
  onEnd,
}: {
  letters: string[];
  visible: boolean;
  /** How far the drawer reaches above the screen. */
  offsetTop: number;
  onStart: () => void;
  /** Where the finger is, in letters: 0 is the first one, 1.5 is halfway between the next two. */
  onScrub: (position: number) => void;
  onEnd: (position: number) => void;
}) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const {height} = useWindowDimensions();
  const keyboard = useKeyboardShown();

  const step = Math.min(18, (height * 0.55) / Math.max(1, letters.length));
  const column = step * letters.length;
  // Mid-screen, within reach of a thumb and clear of the search bar.
  const top = Math.round(Math.max(insets.top + 140, height * 0.5 - column / 2));

  const y = useRef(new Animated.Value(0)).current;
  const presence = useRef(new Animated.Value(0)).current;
  const visibility = useRef(new Animated.Value(0)).current;
  const shown = visible && !keyboard && letters.length > 1;

  useEffect(() => {
    Animated.timing(visibility, {toValue: shown ? 1 : 0, duration: shown ? 260 : 160, useNativeDriver: true}).start();
  }, [shown, visibility]);

  const grow = useMemo(() => presence.interpolate({inputRange: [0, 1], outputRange: [0.5, 1]}), [presence]);

  const live = useRef({letters, step, top, onStart, onScrub, onEnd});
  live.current = {letters, step, top, onStart, onScrub, onEnd};

  const columnRef = useRef<React.ComponentRef<typeof View>>(null);
  const touch = useRef({index: -1, position: 0, started: 0, origin: 0, linger: null as ReturnType<typeof setTimeout> | null});

  const stopLinger = () => {
    if (touch.current.linger) {
      clearTimeout(touch.current.linger);
      touch.current.linger = null;
    }
  };

  useEffect(() => stopLinger, []);

  const pick = (pageY: number) => {
    const L = live.current;
    const last = L.letters.length - 1;
    const rel = pageY - touch.current.origin;
    const position = Math.max(0, Math.min(last, rel / L.step - 0.5));
    const i = Math.round(position);
    y.setValue(Math.max(L.step / 2, Math.min(L.step * (last + 0.5), rel)));
    touch.current.position = position;
    if (i !== touch.current.index) {
      touch.current.index = i;
      native.haptic('tick');
      runtime.set({scrub: L.letters[i]});
    }
    L.onScrub(position);
  };

  const finish = () => {
    const s = touch.current;
    const settle = Animated.timing(presence, {toValue: 0, duration: 380, easing: Easing.out(Easing.cubic), useNativeDriver: true});
    const rise = Animated.timing(presence, {toValue: 1, duration: 160, easing: Easing.out(Easing.cubic), useNativeDriver: true});
    // A quick tap still shows the wave for a moment.
    (Date.now() - s.started < 180 ? Animated.sequence([rise, Animated.delay(140), settle]) : settle).start();
    live.current.onEnd(Math.round(s.position));
    stopLinger();
    s.linger = setTimeout(() => runtime.set({scrub: null}), LINGER);
  };

  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: e => {
          stopLinger();
          touch.current.index = -1;
          touch.current.started = Date.now();
          live.current.onStart();
          touch.current.origin = live.current.top;
          columnRef.current?.measureInWindow((_x, measured) => {
            if (measured > 0) {
              touch.current.origin = measured;
            }
          });
          pick(e.nativeEvent.pageY);
          Animated.timing(presence, {toValue: 1, duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: true}).start();
        },
        onPanResponderMove: e => pick(e.nativeEvent.pageY),
        onPanResponderRelease: finish,
        onPanResponderTerminate: finish,
      }),
    // The handlers only use refs and animated values.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  return (
    <Animated.View pointerEvents={shown ? 'box-none' : 'none'} style={[StyleSheet.absoluteFill, {opacity: visibility}]}>
      <View ref={columnRef} collapsable={false} pointerEvents="none" style={[styles.column, {top: top + offsetTop, height: column}]}>
        {letters.map((l, i) => (
          <Letter key={l} letter={l} index={i} step={step} y={y} presence={presence} color={t.textDim} />
        ))}
      </View>
      <Animated.View
        pointerEvents="none"
        style={[
          styles.bubble,
          {
            top: top + offsetTop - BUBBLE / 2,
            backgroundColor: t.accent,
            opacity: presence,
            transform: [{translateY: y}, {scale: grow}],
          },
        ]}>
        <BubbleText />
      </Animated.View>
      <View
        accessibilityLabel="A to Z app slider"
        collapsable={false}
        style={[styles.strip, {top: top + offsetTop - 8, height: column + 16}]}
        {...pan.panHandlers}
      />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  column: {position: 'absolute', right: 4, width: 18},
  letterBox: {alignItems: 'center', justifyContent: 'center'},
  letter: {fontSize: 11, fontWeight: '700', textAlign: 'center'},
  bubble: {
    position: 'absolute',
    right: REACH + 40,
    width: BUBBLE,
    height: BUBBLE,
    borderRadius: BUBBLE / 2,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 8,
  },
  bubbleText: {fontSize: 30},
  strip: {position: 'absolute', right: 0, width: STRIP},
});
