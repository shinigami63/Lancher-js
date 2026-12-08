import {useMemo} from 'react';
import {useColorScheme} from 'react-native';
import {launcher, runtime} from './store/store';
import type {FontChoice, MaterialColors, Settings} from './types';
import {mix, readableOn, rgba} from './utils/colors';

export interface Theme {
  dark: boolean;
  amoled: boolean;
  accent: string;
  onAccent: string;
  text: string;
  textDim: string;
  textFaint: string;
  /** Glass panels (menus, sheets, folders). */
  panel: string;
  panelStrong: string;
  panelBorder: string;
  /** Background of the app drawer. */
  drawerBg: string;
  scrim: string;
  chip: string;
  chipActive: string;
  field: string;
  divider: string;
  /** Text drawn straight on the wallpaper (clock, labels). */
  homeText: string;
  homeTextDim: string;
  homeShadow: string;
  dockBg: string;
  font?: string;
  fontLight?: string;
  fontStrong?: string;
}

const FONT_MAP: Record<FontChoice, string | undefined> = {
  system: undefined,
  light: 'sans-serif-light',
  thin: 'sans-serif-thin',
  condensed: 'sans-serif-condensed',
  medium: 'sans-serif-medium',
  serif: 'serif',
  mono: 'monospace',
  casual: 'casual',
};

export function buildTheme(settings: Settings, material: MaterialColors, systemDark: boolean): Theme {
  const dark = settings.theme === 'system' ? systemDark : settings.theme !== 'light';
  const amoled = settings.theme === 'amoled';
  const a1 = material.accent1;
  let accent: string;
  if (settings.accent === 'wallpaper') {
    accent = a1 && a1.length >= 9 ? (dark ? a1[4] : a1[8]) : material.primary ?? '#7aa2ff';
    if (!a1 && material.primary) {
      accent = dark ? mix(material.primary, '#ffffff', 0.35) : mix(material.primary, '#000000', 0.2);
    }
  } else {
    accent = settings.accent;
  }
  const n1 = material.neutral1;
  const base = amoled ? '#000000' : dark ? n1?.[11] ?? '#121318' : n1?.[2] ?? '#f6f7fb';
  const glass = settings.glass;
  const panelAlpha = amoled ? 0.96 : glass ? (dark ? 0.72 : 0.78) : 0.98;
  const text = dark ? '#f2f3f7' : '#14161c';
  const homeDarkText = material.darkText === true;

  return {
    dark,
    amoled,
    accent,
    onAccent: readableOn(accent),
    text,
    textDim: dark ? 'rgba(242,243,247,0.68)' : 'rgba(20,22,28,0.64)',
    textFaint: dark ? 'rgba(242,243,247,0.4)' : 'rgba(20,22,28,0.38)',
    panel: rgba(base, panelAlpha),
    panelStrong: rgba(base, Math.min(1, panelAlpha + 0.18)),
    panelBorder: dark ? 'rgba(255,255,255,0.09)' : 'rgba(0,0,0,0.07)',
    drawerBg: rgba(base, amoled ? 0.97 : glass ? (dark ? 0.6 : 0.7) : 0.97),
    scrim: amoled ? 'rgba(0,0,0,0.7)' : 'rgba(0,0,0,0.38)',
    chip: dark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.05)',
    chipActive: rgba(accent, dark ? 0.32 : 0.22),
    field: dark ? 'rgba(255,255,255,0.09)' : 'rgba(0,0,0,0.06)',
    divider: dark ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.06)',
    homeText: homeDarkText ? '#121212' : '#ffffff',
    homeTextDim: homeDarkText ? 'rgba(18,18,18,0.7)' : 'rgba(255,255,255,0.82)',
    homeShadow: homeDarkText ? 'rgba(255,255,255,0.35)' : 'rgba(0,0,0,0.45)',
    dockBg: amoled ? 'rgba(0,0,0,0.55)' : dark ? 'rgba(255,255,255,0.13)' : 'rgba(255,255,255,0.32)',
    font: FONT_MAP[settings.font],
    fontLight: settings.font === 'system' ? 'sans-serif-light' : FONT_MAP[settings.font],
    fontStrong: settings.font === 'system' ? 'sans-serif-medium' : FONT_MAP[settings.font],
  };
}

export function useTheme(): Theme {
  const settings = launcher.use(s => s.settings);
  const material = runtime.use(s => s.material);
  const scheme = useColorScheme();
  return useMemo(() => buildTheme(settings, material, scheme !== 'light'), [settings, material, scheme]);
}
