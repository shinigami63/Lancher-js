/**
 * The A–Z slider on the right edge of the home screen and the app drawer. Sliding along it bends
 * the letters into a wave and takes the app list to that letter. It lives above both screens, so
 * one unbroken touch can start on the home screen and carry on through the drawer.
 */
import React, {memo, useEffect, useMemo, useRef, useState} from 'react';
import {Animated, Easing, Keyboard, PanResponder, StyleSheet, Text, View, useWindowDimensions} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {native} from '../native';
import {runGesture, scrubTo} from '../store/actions';
import {launcher, runtime} from '../store/store';
import {useTheme} from '../theme';
import {lettersOf} from '../utils/letters';

/** How far the letter under the finger moves out. */
const REACH = 36;
const BUBBLE = 62;
const STRIP = 28;
/** How long the chosen letter stays highlighted after the finger lifts. */
export const LINGER = 1400;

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
  idle,
  color,
  shadow,
  current,
}: {
  letter: string;
  index: number;
  step: number;
  y: Animated.Value;
  presence: Animated.Value;
  idle: number;
  color: string;
  shadow: string;
  current: boolean;
}) {
  const motion = useMemo(() => {
    const c = index * step + step / 2;
    const bump = y.interpolate({
      inputRange: [-4, -2.6, -1.3, 0, 1.3, 2.6, 4].map(k => c + k * step),
      outputRange: [0, 0.2, 0.72, 1, 0.72, 0.2, 0],
      extrapolate: 'clamp',
    });
    const amount = Animated.multiply(presence, bump);
    return [
      {translateX: amount.interpolate({inputRange: [0, 1], outputRange: [0, -REACH]})},
      {scale: amount.interpolate({inputRange: [0, 1], outputRange: [1, 1.6]})},
    ];
  }, [index, step, y, presence]);
  return (
    <Animated.View
      style={[styles.letterBox, {height: step, transform: motion, opacity: presence.interpolate({inputRange: [0, 1], outputRange: [idle, 1]})}]}>
      <Text style={[styles.letter, current ? styles.current : null, {color, textShadowColor: shadow, lineHeight: step}]}>{letter}</Text>
    </Animated.View>
  );
});

export function AlphabetSlider() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const {height} = useWindowDimensions();
  const apps = runtime.use(s => s.apps);
  const drawerOpen = runtime.use(s => s.drawerOpen);
  const searching = runtime.use(s => s.drawerSearching);
  const showHidden = runtime.use(s => s.showHidden);
  const panelOpen = runtime.use(s => !!s.panel?.open);
  const hidden = launcher.use(s => s.hidden);
  const renames = launcher.use(s => s.renames);
  const onHome = launcher.use(s => s.settings.homeAlphabet);
  const keyboard = useKeyboardShown();

  const letters = useMemo(() => {
    const skip = new Set(hidden);
    return lettersOf(apps.filter(a => !skip.has(a.key)).map(a => renames[a.key] ?? a.label));
  }, [apps, hidden, renames]);

  const step = Math.min(18, (height * 0.55) / Math.max(1, letters.length));
  const column = step * letters.length;
  // Mid-screen, within reach of a thumb and clear of the search bar and the dock.
  const top = Math.round(Math.max(insets.top + 140, height * 0.5 - column / 2));

  const [held, setHeld] = useState(false);
  const [letter, setLetter] = useState('');
  const y = useRef(new Animated.Value(0)).current;
  const presence = useRef(new Animated.Value(0)).current;
  const visibility = useRef(new Animated.Value(0)).current;

  const shown =
    letters.length > 1 && (held || (!panelOpen && (drawerOpen ? !searching && !showHidden && !keyboard : onHome)));

  useEffect(() => {
    Animated.timing(visibility, {toValue: shown ? 1 : 0, duration: shown ? 260 : 160, useNativeDriver: true}).start();
  }, [shown, visibility]);

  const live = useRef({letters, step, top});
  live.current = {letters, step, top};

  const touch = useRef({
    active: false,
    /** This touch turned out to be a sideways swipe, not a use of the slider. */
    gone: false,
    index: -1,
    y: 0,
    hold: null as ReturnType<typeof setTimeout> | null,
    linger: null as ReturnType<typeof setTimeout> | null,
  });

  const stopHold = () => {
    if (touch.current.hold) {
      clearTimeout(touch.current.hold);
      touch.current.hold = null;
    }
  };

  const stopLinger = () => {
    if (touch.current.linger) {
      clearTimeout(touch.current.linger);
      touch.current.linger = null;
    }
  };

  useEffect(
    () => () => {
      stopHold();
      stopLinger();
    },
    [],
  );

  const pick = (pageY: number) => {
    const L = live.current;
    const rel = pageY - L.top;
    const i = Math.max(0, Math.min(L.letters.length - 1, Math.floor(rel / L.step)));
    y.setValue(Math.max(L.step / 2, Math.min(L.step * L.letters.length - L.step / 2, rel)));
    if (i !== touch.current.index) {
      touch.current.index = i;
      setLetter(L.letters[i]);
      native.haptic('tick');
      scrubTo(L.letters[i]);
    }
  };

  const activate = () => {
    stopHold();
    stopLinger();
    touch.current.active = true;
    touch.current.index = -1;
    setHeld(true);
    pick(touch.current.y);
    Animated.timing(presence, {toValue: 1, duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: true}).start();
  };

  const finish = (tap: boolean) => {
    stopHold();
    if (!touch.current.active) {
      return;
    }
    touch.current.active = false;
    setHeld(false);
    const settle = Animated.timing(presence, {toValue: 0, duration: 380, easing: Easing.out(Easing.cubic), useNativeDriver: true});
    // A quick tap still shows the wave for a moment.
    const rise = Animated.timing(presence, {toValue: 1, duration: 160, easing: Easing.out(Easing.cubic), useNativeDriver: true});
    (tap ? Animated.sequence([rise, Animated.delay(140), settle]) : settle).start();
    stopLinger();
    touch.current.linger = setTimeout(() => runtime.set({scrub: null}), LINGER);
  };

  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: e => {
          const s = touch.current;
          s.gone = false;
          s.y = e.nativeEvent.pageY;
          if (runtime.get().drawerOpen) {
            activate();
          } else {
            // On the home screen, wait a moment: this may be a sideways swipe.
            s.hold = setTimeout(activate, 140);
          }
        },
        onPanResponderMove: (e, g) => {
          const s = touch.current;
          s.y = e.nativeEvent.pageY;
          if (s.active) {
            pick(s.y);
          } else if (!s.gone) {
            if (Math.abs(g.dx) > 14 && Math.abs(g.dx) > Math.abs(g.dy)) {
              s.gone = true;
              stopHold();
              if (g.dx < 0) {
                runGesture(launcher.get().settings.gestures.swipeLeft, 'right');
              }
            } else if (Math.abs(g.dy) > 6) {
              activate();
            }
          }
        },
        onPanResponderRelease: () => {
          const tap = !touch.current.active && !touch.current.gone;
          if (tap) {
            activate();
          }
          finish(tap);
        },
        onPanResponderTerminate: () => finish(false),
      }),
    // The handlers only use refs, animated values and stable setters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const color = drawerOpen ? t.textDim : t.homeText;
  const shadow = drawerOpen ? 'transparent' : t.homeShadow;

  return (
    <Animated.View pointerEvents={shown ? 'box-none' : 'none'} style={[StyleSheet.absoluteFill, {opacity: visibility}]}>
      <View pointerEvents="none" style={[styles.column, {top, height: column}]}>
        {letters.map((l, i) => (
          <Letter
            key={l}
            letter={l}
            index={i}
            step={step}
            y={y}
            presence={presence}
            idle={drawerOpen ? 0.85 : 0.62}
            color={held && l === letter ? t.accent : color}
            shadow={shadow}
            current={held && l === letter}
          />
        ))}
      </View>
      <Animated.View
        pointerEvents="none"
        style={[
          styles.bubble,
          {
            top: top - BUBBLE / 2,
            backgroundColor: t.accent,
            opacity: presence,
            transform: [{translateY: y}, {scale: presence.interpolate({inputRange: [0, 1], outputRange: [0.5, 1]})}],
          },
        ]}>
        <Text style={[styles.bubbleText, {color: t.onAccent, fontFamily: t.fontStrong}]}>{letter}</Text>
      </Animated.View>
      <View
        accessibilityLabel="A to Z app slider"
        collapsable={false}
        style={[styles.strip, {top: top - 8, height: column + 16}]}
        {...pan.panHandlers}
      />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  column: {position: 'absolute', right: 3, width: 18},
  letterBox: {alignItems: 'center', justifyContent: 'center'},
  letter: {fontSize: 11, fontWeight: '600', textAlign: 'center', textShadowOffset: {width: 0, height: 1}, textShadowRadius: 3},
  current: {fontWeight: '800'},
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
