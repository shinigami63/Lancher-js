/**
 * While the A–Z slider is held, the apps on its letter step forward and the rest fade back.
 *
 * Every cell hangs off a few shared native values (one for "held", one per letter), so a new letter
 * moves two values, however many apps there are. Nothing re-renders.
 */
import React, {useEffect, useMemo} from 'react';
import {Animated, Easing} from 'react-native';
import {runtime} from '../store/store';

const to = (value: Animated.Value, toValue: number, duration: number) =>
  Animated.timing(value, {toValue, duration, easing: Easing.out(Easing.quad), useNativeDriver: true}).start();

const held = new Animated.Value(0);
const lit = new Map<string, Animated.Value>();
const primed = new WeakSet<Animated.Value>();
let isHeld = false;
let litLetter: string | null = null;

function litFor(letter: string) {
  let value = lit.get(letter);
  if (!value) {
    value = new Animated.Value(0);
    lit.set(letter, value);
  }
  return value;
}

/** Hands a value to the native side once a view hangs off it, so the first touch has nothing to set up. */
function prime(value: Animated.Value, at: number) {
  if (!primed.has(value)) {
    primed.add(value);
    to(value, at, 0);
  }
}

runtime.subscribe(() => {
  const letter = runtime.get().scrub;
  if (letter === null) {
    if (isHeld) {
      isHeld = false;
      // The finger is up: everything comes back at once.
      to(held, 0, 140);
    }
    return;
  }
  if (letter !== litLetter) {
    const duration = isHeld ? 90 : 0;
    if (litLetter !== null) {
      to(litFor(litLetter), 0, duration);
    }
    to(litFor(letter), 1, duration);
    litLetter = letter;
  }
  if (!isHeld) {
    isHeld = true;
    to(held, 1, 100);
  }
});

export function ScrubCell({letter, children}: {letter: string; children: React.ReactNode}) {
  const style = useMemo(() => {
    // -1: faded back, 0: as usual, 1: the chosen letter.
    const state = Animated.multiply(held, Animated.subtract(Animated.multiply(litFor(letter), 2), 1));
    return {
      opacity: state.interpolate({inputRange: [-1, 0, 1], outputRange: [0.25, 1, 1]}),
      transform: [{scale: state.interpolate({inputRange: [-1, 0, 1], outputRange: [0.95, 1, 1.08]})}],
    };
  }, [letter]);
  useEffect(() => {
    prime(held, isHeld ? 1 : 0);
    prime(litFor(letter), letter === litLetter ? 1 : 0);
  }, [letter]);
  return <Animated.View style={style}>{children}</Animated.View>;
}
