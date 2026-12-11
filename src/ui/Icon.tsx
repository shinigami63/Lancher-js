/**
 * Line icons from Lucide (docs/LUCIDE-LICENSE.txt), drawn from the font in assets/fonts.
 */
import React from 'react';
import {StyleProp, Text, TextStyle} from 'react-native';
import {useTheme} from '../theme';

const GLYPHS = {
  'image': 0xe0f6,
  'blocks': 0xe4fa,
  'panel-right-open': 0xe434,
  'palette': 0xe1dd,
  'layout-grid': 0xe0ff,
  'tags': 0xe35c,
  'pointer': 0xe1e8,
  'settings': 0xe154,
  'house': 0xe0f5,
  'grid-3x3': 0xe0e9,
  'search': 0xe151,
  'bell': 0xe059,
  'sparkles': 0xe412,
  'hard-drive-download': 0xe4e5,
  'circle-arrow-up': 0xe07b,
  'info': 0xe0f9,
  'folder-output': 0xe337,
  'house-plus': 0xe5f1,
  'square-minus': 0xe171,
  'panel-bottom': 0xe42c,
  'folder-plus': 0xe0d9,
  'tag': 0xe17f,
  'pencil': 0xe1f9,
  'shapes': 0xe4b3,
  'eye': 0xe0ba,
  'eye-off': 0xe0bb,
  'trash-2': 0xe18e,
  'battery-medium': 0xe057,
  'battery-charging': 0xe054,
  'alarm-clock': 0xe03a,
  'calendar-days': 0xe2b9,
  'sun': 0xe178,
  'moon': 0xe11e,
  'cloud-sun': 0xe216,
  'cloud-moon': 0xe215,
  'cloud': 0xe088,
  'cloud-fog': 0xe214,
  'cloud-drizzle': 0xe08a,
  'cloud-rain': 0xe08e,
  'snowflake': 0xe165,
  'cloud-lightning': 0xe08c,
  'thermometer': 0xe186,
  'droplet': 0xe0b4,
  'refresh-cw': 0xe145,
  'x': 0xe1b2,
  'ellipsis-vertical': 0xe0b7,
  'phone': 0xe133,
  'message-square': 0xe117,
  'message-circle': 0xe116,
  'globe': 0xe0e8,
  'shopping-bag': 0xe15b,
  'utensils': 0xe2f6,
  'credit-card': 0xe0aa,
  'gamepad-2': 0xe0df,
  'music': 0xe122,
  'clapperboard': 0xe29b,
  'camera': 0xe064,
  'map': 0xe110,
  'clipboard-list': 0xe086,
  'newspaper': 0xe348,
  'dumbbell': 0xe3a1,
  'book-open': 0xe05f,
  'wrench': 0xe1b1,
  'star': 0xe176,
  'heart': 0xe0f2,
  'plane': 0xe1de,
  'car': 0xe1d5,
  'briefcase': 0xe062,
  'shopping-cart': 0xe15c,
  'brain': 0xe3c6,
  'moon-star': 0xe410,
  'baby': 0xe2ce,
  'paw-print': 0xe4f5,
  'wallet': 0xe204,
  'hand': 0xe1d7,
  'arrow-up': 0xe04a,
  'arrow-left': 0xe048,
};

export type IconName = keyof typeof GLYPHS;

/** Categories and the forecast are saved as emoji; the ones we know are drawn as icons. */
const EMOJI: Record<string, IconName> = {
  '🛍': 'shopping-bag',
  '💬': 'message-circle',
  '🍔': 'utensils',
  '💳': 'credit-card',
  '🎮': 'gamepad-2',
  '🎵': 'music',
  '🎬': 'clapperboard',
  '📷': 'camera',
  '🗺': 'map',
  '📋': 'clipboard-list',
  '📰': 'newspaper',
  '💪': 'dumbbell',
  '📚': 'book-open',
  '🧰': 'wrench',
  '⭐': 'star',
  '❤': 'heart',
  '🏠': 'house',
  '✈': 'plane',
  '🚗': 'car',
  '💼': 'briefcase',
  '🛒': 'shopping-cart',
  '🧠': 'brain',
  '🕌': 'moon-star',
  '👶': 'baby',
  '🐾': 'paw-print',
  '💰': 'wallet',
  '🎓': 'book-open',
  '☀': 'sun',
  '🌙': 'moon',
  '🌤': 'cloud-sun',
  '☁': 'cloud',
  '🌫': 'cloud-fog',
  '🌦': 'cloud-drizzle',
  '🌧': 'cloud-rain',
  '❄': 'snowflake',
  '⛈': 'cloud-lightning',
  '🌡': 'thermometer',
};

export const iconFor = (emoji: string): IconName | undefined => EMOJI[emoji.replace(/\uFE0F/g, '')];

export function Icon({name, size = 18, color, style}: {name: IconName; size?: number; color?: string; style?: StyleProp<TextStyle>}) {
  const t = useTheme();
  return (
    <Text
      testID={`icon-${name}`}
      accessible={false}
      allowFontScaling={false}
      style={[{fontFamily: 'lucide', fontSize: size, lineHeight: size * 1.15, color: color ?? t.text, includeFontPadding: false}, style]}>
      {String.fromCodePoint(GLYPHS[name])}
    </Text>
  );
}

/** A saved emoji: as its icon when there is one, otherwise as it is. */
export function Glyph({emoji, size = 18, color, style}: {emoji: string; size?: number; color?: string; style?: StyleProp<TextStyle>}) {
  const name = iconFor(emoji);
  return name ? (
    <Icon name={name} size={size} color={color} style={style} />
  ) : (
    <Text style={[{fontSize: size, color}, style]}>{emoji}</Text>
  );
}
