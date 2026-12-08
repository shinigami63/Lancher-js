/**
 * The drawer's app grid and its A–Z letters. Both are native views, so scrolling and sliding along
 * the letters never wait for JavaScript; this file only tells them what to show.
 */
import React, {useEffect, useMemo, useState} from 'react';
import {Keyboard, StyleProp, StyleSheet, ViewStyle, processColor} from 'react-native';
import Grid from '../../specs/LancherAppGridNativeComponent';
import Strip from '../../specs/LancherAzStripNativeComponent';
import {launch} from '../store/actions';
import {native} from '../native';
import {launcher, openOverlay, runtime} from '../store/store';
import {useTheme} from '../theme';
import type {AppInfo} from '../types';
import {firstLetter} from '../utils/letters';

const NEW_MS = 2 * 24 * 3600 * 1000;
const argb = (color: string) => processColor(color) as number;

export function AppGrid({
  apps,
  listed,
  columns,
  iconSize,
  rowHeight,
  side,
  bottom,
  middle,
  resetToken,
  style,
}: {
  /** Every app that can be shown, A to Z: what the letters go through. */
  apps: AppInfo[];
  /** The ones on show now, in the drawer's order. */
  listed: AppInfo[];
  columns: number;
  iconSize: number;
  rowHeight: number;
  side: number;
  bottom: number;
  middle: number;
  resetToken: number;
  style?: StyleProp<ViewStyle>;
}) {
  const t = useTheme();
  const settings = launcher.use(s => s.settings);
  const renames = launcher.use(s => s.renames);
  const customIcons = launcher.use(s => s.customIcons);
  const badges = runtime.use(s => s.badges);

  const appData = useMemo(
    () =>
      JSON.stringify(
        apps.map(a => {
          const name = renames[a.key] ?? a.label;
          const custom = customIcons[a.key];
          return {
            k: a.key,
            p: a.pkg,
            l: name,
            h: firstLetter(name),
            n: a.installed > 0 && Date.now() - a.installed < NEW_MS,
            ...(custom?.type === 'text'
              ? {t: custom.text, bg: argb(custom.bg), fg: argb(custom.fg || '#ffffff')}
              : {i: custom?.type === 'image' ? custom.uri : a.icon}),
          };
        }),
      ),
    [apps, renames, customIcons],
  );

  const order = useMemo(() => {
    const index = new Map(apps.map((a, i) => [a.key, i]));
    return JSON.stringify(listed.map(a => index.get(a.key)).filter(i => i !== undefined));
  }, [apps, listed]);

  const gridStyle = useMemo(
    () =>
      JSON.stringify({
        columns,
        icon: iconSize,
        row: rowHeight,
        side,
        bottom,
        middle,
        labels: settings.showLabels,
        labelSize: Math.max(11, Math.min(13.5, iconSize * 0.23)),
        badges: settings.badges,
        shape: settings.iconShape,
        font: t.font ?? '',
        textColor: argb(t.text),
        accent: argb(t.accent),
        onAccent: argb(t.onAccent),
        badgeBorder: argb(t.dark ? '#111111' : '#ffffff'),
      }),
    [columns, iconSize, rowHeight, side, bottom, middle, settings.showLabels, settings.badges, settings.iconShape, t],
  );

  const badgeData = useMemo(() => JSON.stringify(badges), [badges]);

  return (
    <Grid
      style={style}
      gridStyle={gridStyle}
      apps={appData}
      order={order}
      badges={badgeData}
      resetToken={resetToken}
      onAppPress={e => launch(e.nativeEvent.key)}
      onAppLongPress={e => {
        native.haptic('long');
        openOverlay({type: 'appMenu', key: e.nativeEvent.key, area: 'drawer'});
      }}
    />
  );
}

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

export function AzStrip({
  letters,
  middle,
  visible,
  onStart,
}: {
  letters: string[];
  /** Where the column is centred, from the top of the drawer. */
  middle: number;
  visible: boolean;
  onStart: () => void;
}) {
  const t = useTheme();
  const keyboard = useKeyboardShown();
  const strip = useMemo(
    () => JSON.stringify({letters: letters.join(''), middle, color: argb(t.textDim), accent: argb(t.accent), onAccent: argb(t.onAccent)}),
    [letters, middle, t],
  );
  return (
    <Strip
      accessibilityLabel="A to Z app slider"
      style={StyleSheet.absoluteFill}
      strip={strip}
      shown={visible && !keyboard && letters.length > 1}
      onScrubStart={onStart}
      onScrub={e => runtime.set({scrub: e.nativeEvent.letter || null})}
    />
  );
}
