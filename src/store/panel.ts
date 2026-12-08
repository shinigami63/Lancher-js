/** The swipe-in widget panel: opening and closing it, and what is on it. */
import {Animated, Easing, Keyboard} from 'react-native';
import {native} from '../native';
import type {CustomWidget, LauncherState, WidgetEntry, WidgetWidth} from '../types';
import {launcher, runtime} from './store';

/** 0 = home, 1 = widget panel open. Shared by the home screen and the panel. */
export const panelProgress = new Animated.Value(0);

export const MIN_HEIGHT = 80;
export const MAX_HEIGHT = 900;

export type PanelSide = 'left' | 'right';

/** The edge the panel comes from, following whichever swipe opens it. */
export function panelSide(): PanelSide {
  const g = launcher.get().settings.gestures;
  return g.swipeLeft.type !== 'panel' && g.swipeRight.type === 'panel' ? 'left' : 'right';
}

/** Mounts the panel just off screen as a swipe begins, so it is ready to glide in. */
export function preparePanel(side: PanelSide) {
  runtime.set(s => ({panel: {side, open: s.panel?.open ?? false, shown: true}}));
}

export function openPanel(side: PanelSide = panelSide()) {
  Keyboard.dismiss();
  runtime.set({panel: {side, open: true, shown: true}});
  if (launcher.get().settings.blurWallpaper) {
    native.setWallpaperBlur(70);
  }
  Animated.timing(panelProgress, {
    toValue: 1,
    duration: 440,
    easing: Easing.bezier(0.2, 0.75, 0.2, 1),
    useNativeDriver: true,
  }).start();
}

export function closePanel(animated = true) {
  const p = runtime.get().panel;
  if (!p) {
    return;
  }
  runtime.set({panel: {...p, open: false}, panelEdit: false});
  native.setWallpaperBlur(0);
  const hide = () => runtime.set(s => (s.panel && !s.panel.open ? {panel: {...s.panel, shown: false}} : {}));
  if (!animated) {
    panelProgress.setValue(0);
    hide();
    return;
  }
  Animated.timing(panelProgress, {toValue: 0, duration: 340, easing: Easing.bezier(0.3, 0.3, 0.2, 1), useNativeDriver: true}).start(
    ({finished}) => {
      if (finished) {
        hide();
      }
    },
  );
}

// ------------------------------------------------------------------ content

export type PanelItem =
  | {key: string; custom: CustomWidget; phone?: undefined}
  | {key: string; phone: WidgetEntry; custom?: undefined};

export const customKey = (id: string) => `c:${id}`;
export const phoneKey = (id: number) => `w:${id}`;

/** Everything placed on the panel, in its order. */
export function panelItems(s: Pick<LauncherState, 'customWidgets' | 'widgets' | 'panelOrder'>): PanelItem[] {
  const items: PanelItem[] = [
    ...s.customWidgets.filter(w => w.position === 'panel').map(w => ({key: customKey(w.id), custom: w})),
    ...s.widgets.filter(w => w.place === 'panel').map(w => ({key: phoneKey(w.id), phone: w})),
  ];
  const rank = (key: string) => {
    const i = s.panelOrder.indexOf(key);
    return i < 0 ? s.panelOrder.length : i;
  };
  return items.sort((a, b) => rank(a.key) - rank(b.key));
}

/** Puts a widget at `index` on the panel (the end if the index is left out). */
export function placeOnPanel(key: string, index?: number) {
  launcher.set(s => {
    const keys = panelItems(s)
      .map(i => i.key)
      .filter(k => k !== key);
    const at = index === undefined ? keys.length : Math.max(0, Math.min(keys.length, index));
    keys.splice(at, 0, key);
    return {panelOrder: keys};
  });
}

export function movePanelItem(key: string, delta: number) {
  const i = panelItems(launcher.get()).findIndex(x => x.key === key);
  if (i >= 0) {
    placeOnPanel(key, i + delta);
  }
}

export const clampHeight = (h: number) => Math.max(MIN_HEIGHT, Math.min(MAX_HEIGHT, Math.round(h)));

export function setPanelSize(item: PanelItem, height: number, width: WidgetWidth) {
  const h = clampHeight(height);
  launcher.set(s =>
    item.custom
      ? {customWidgets: s.customWidgets.map(w => (w.id === item.custom.id ? {...w, height: h, width} : w))}
      : {widgets: s.widgets.map(w => (w.id === item.phone.id ? {...w, height: h, width} : w))},
  );
}
