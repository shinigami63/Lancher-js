import {RefObject, useEffect, useRef} from 'react';
import type {FlatList, LayoutChangeEvent, NativeScrollEvent, NativeSyntheticEvent} from 'react-native';

/** How quickly the list closes in on where the slider points, in ms. Larger is softer. */
const SOFTNESS = 85;

/**
 * Glides a list towards a moving target, a frame at a time. The target can change at any moment
 * and the list just bends towards it, so sliding across letters never jumps or restarts.
 * `offsetFor` turns the slider's position into a scroll offset.
 */
export function useListGlide<T>(listRef: RefObject<FlatList<T> | null>, offsetFor: (position: number, viewport: number) => number) {
  const target = useRef(offsetFor);
  target.current = offsetFor;
  const g = useRef({position: 0, held: false, frame: 0, y: 0, offset: 0, viewport: 0, content: 0, at: 0});

  const stop = () => {
    if (g.current.frame) {
      cancelAnimationFrame(g.current.frame);
      g.current.frame = 0;
    }
  };

  const tick = () => {
    const s = g.current;
    const now = Date.now();
    const dt = Math.min(50, Math.max(8, now - s.at));
    s.at = now;
    const max = Math.max(0, s.content - s.viewport);
    const to = Math.max(0, Math.min(max, target.current(s.position, s.viewport)));
    const left = to - s.y;
    const done = !s.held && Math.abs(left) < 0.6;
    if (done || Math.abs(left) >= 0.3) {
      s.y = done ? to : s.y + left * (1 - Math.exp(-dt / SOFTNESS));
      listRef.current?.scrollToOffset({offset: s.y, animated: false});
    }
    s.frame = done ? 0 : requestAnimationFrame(tick);
  };

  useEffect(() => stop, []);

  return {
    /** The slider is at this position; keep gliding there. */
    to(position: number, held: boolean) {
      const s = g.current;
      s.position = position;
      s.held = held;
      if (!s.frame) {
        s.y = s.offset;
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
    listProps: {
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
    },
  };
}
