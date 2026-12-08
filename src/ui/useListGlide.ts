import {RefObject, useEffect, useRef, useState} from 'react';
import type {FlatList, LayoutChangeEvent, NativeScrollEvent, NativeSyntheticEvent} from 'react-native';

/** Stiffness of the spring that carries the list. Larger is quicker. */
const PULL = 28;

/**
 * Carries a list towards a moving target on a spring, a frame at a time. The target can change at
 * any moment and the list just bends towards it, so sliding across letters never jumps or restarts.
 * `offsetFor` turns the slider's position into a scroll offset.
 */
export function useListGlide<T>(listRef: RefObject<FlatList<T> | null>, offsetFor: (position: number, viewport: number) => number) {
  const target = useRef(offsetFor);
  target.current = offsetFor;
  const g = useRef({position: 0, held: false, frame: 0, y: 0, offset: 0, viewport: 0, content: 0, at: 0, speed: 0});

  const stop = () => {
    if (g.current.frame) {
      cancelAnimationFrame(g.current.frame);
      g.current.frame = 0;
    }
  };

  const tick = () => {
    const s = g.current;
    const now = Date.now();
    let time = Math.min(50, Math.max(8, now - s.at)) / 1000;
    s.at = now;
    const max = Math.max(0, s.content - s.viewport);
    const to = Math.max(0, Math.min(max, target.current(s.position, s.viewport)));
    const was = s.y;
    // Small steps keep the spring steady when a frame comes late.
    while (time > 0) {
      const h = Math.min(0.008, time);
      s.speed += (PULL * PULL * (to - s.y) - 2 * PULL * s.speed) * h;
      s.y += s.speed * h;
      time -= h;
    }
    const resting = Math.abs(to - s.y) < 0.6 && Math.abs(s.speed) < 20;
    if (resting) {
      s.y = to;
      s.speed = 0;
    }
    if (Math.abs(s.y - was) >= 0.05) {
      listRef.current?.scrollToOffset({offset: s.y, animated: false});
    }
    const done = !s.held && resting;
    s.frame = done ? 0 : requestAnimationFrame(tick);
  };

  useEffect(() => stop, []);

  // Made once, so the list is not redrawn just because the screen around it was.
  const [listProps] = useState(() => ({
    onScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      g.current.offset = e.nativeEvent.contentOffset.y;
    },
    onLayout: (e: LayoutChangeEvent) => {
      g.current.viewport = e.nativeEvent.layout.height;
    },
    onContentSizeChange: (_w: number, h: number) => {
      g.current.content = h;
    },
    scrollEventThrottle: 16,
  }));

  return {
    /** The slider is at this position; keep gliding there. */
    to(position: number, held: boolean) {
      const s = g.current;
      s.position = position;
      s.held = held;
      if (!s.frame) {
        s.y = s.offset;
        s.speed = 0;
        s.at = Date.now();
        s.frame = requestAnimationFrame(tick);
      }
    },
    stop,
    /** The list was taken down; the next one starts at the top. */
    rewind() {
      stop();
      g.current.offset = 0;
    },
    listProps,
  };
}
