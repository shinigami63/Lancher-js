import {useSyncExternalStore} from 'react';

export interface Store<T> {
  get: () => T;
  set: (update: Partial<T> | ((s: T) => Partial<T>)) => void;
  replace: (next: T) => void;
  subscribe: (cb: () => void) => () => void;
  use: <S>(selector: (s: T) => S) => S;
}

/**
 * Tiny global store. Selectors must return values that are already in the
 * state (or primitives) so React's snapshot stays stable.
 */
export function createStore<T extends object>(initial: T): Store<T> {
  let state = initial;
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach(l => l());
  const store: Store<T> = {
    get: () => state,
    set: update => {
      const patch = typeof update === 'function' ? update(state) : update;
      state = {...state, ...patch};
      emit();
    },
    replace: next => {
      state = next;
      emit();
    },
    subscribe: cb => {
      listeners.add(cb);
      return () => {
        listeners.delete(cb);
      };
    },
    use: selector =>
      useSyncExternalStore(store.subscribe, () => selector(state)),
  };
  return store;
}
