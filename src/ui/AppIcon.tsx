import React, {memo, useRef} from 'react';
import {Animated, GestureResponderEvent, Image, Pressable, StyleSheet, Text, View, ViewStyle} from 'react-native';
import {launcher, runtime} from '../store/store';
import {useTheme} from '../theme';
import type {AppInfo, CustomIcon, Folder, IconShape} from '../types';
import {readableOn, rgba} from '../utils/colors';

export function shapeRadius(shape: IconShape, size: number): ViewStyle {
  switch (shape) {
    case 'circle':
      return {borderRadius: size / 2};
    case 'square':
      return {borderRadius: size * 0.08};
    case 'rounded':
      return {borderRadius: size * 0.24};
    case 'teardrop':
      return {
        borderTopLeftRadius: size / 2,
        borderTopRightRadius: size / 2,
        borderBottomLeftRadius: size / 2,
        borderBottomRightRadius: size * 0.12,
      };
    default:
      return {borderRadius: size * 0.32};
  }
}

const NEW_MS = 2 * 24 * 3600 * 1000;

export function IconImage({app, size, custom}: {app: AppInfo; size: number; custom?: CustomIcon}) {
  const shape = launcher.use(s => s.settings.iconShape);
  if (custom?.type === 'text') {
    return (
      <View
        style={[
          {width: size, height: size, backgroundColor: custom.bg, alignItems: 'center', justifyContent: 'center'},
          shapeRadius(shape, size),
        ]}>
        <Text style={{color: custom.fg || readableOn(custom.bg), fontSize: size * (custom.text.length > 1 ? 0.36 : 0.48), fontWeight: '600'}}>
          {custom.text}
        </Text>
      </View>
    );
  }
  return (
    <Image
      source={{uri: custom?.type === 'image' ? custom.uri : app.icon}}
      style={{width: size, height: size}}
      fadeDuration={0}
    />
  );
}

export interface AppIconProps {
  app: AppInfo;
  size: number;
  width?: number;
  showLabel?: boolean;
  onHome?: boolean;
  dim?: boolean;
  labelLines?: number;
  onPress?: (e: GestureResponderEvent) => void;
  onLongPress?: (e: GestureResponderEvent) => void;
  onPressOut?: () => void;
}

export const AppIcon = memo(function AppIcon({
  app,
  size,
  width,
  showLabel = true,
  onHome,
  dim,
  labelLines = 1,
  onPress,
  onLongPress,
  onPressOut,
}: AppIconProps) {
  const t = useTheme();
  const name = launcher.use(s => s.renames[app.key]);
  const custom = launcher.use(s => s.customIcons[app.key]);
  const badgeMode = launcher.use(s => s.settings.badges);
  const badge = runtime.use(s => s.badges[app.pkg] ?? 0);
  const scale = useRef(new Animated.Value(1)).current;
  const isNew = app.installed > 0 && Date.now() - app.installed < NEW_MS;
  const springTo = (v: number) =>
    Animated.spring(scale, {toValue: v, useNativeDriver: true, speed: 40, bounciness: v === 1 ? 8 : 0}).start();

  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={300}
      onPressIn={() => springTo(0.88)}
      onPressOut={() => {
        springTo(1);
        onPressOut?.();
      }}
      style={[styles.wrap, {width: width ?? size + 24, opacity: dim ? 0.3 : 1}]}>
      <Animated.View style={{transform: [{scale}]}}>
        <IconImage app={app} size={size} custom={custom} />
        {badgeMode !== 'off' && badge > 0 ? (
          <View
            style={[
              badgeMode === 'count' ? styles.badgeCount : styles.badgeDot,
              {backgroundColor: t.accent, borderColor: t.dark ? '#111' : '#fff'},
            ]}>
            {badgeMode === 'count' ? (
              <Text style={[styles.badgeText, {color: t.onAccent}]}>{badge > 99 ? '99+' : badge}</Text>
            ) : null}
          </View>
        ) : null}
      </Animated.View>
      {showLabel ? (
        <Text
          numberOfLines={labelLines}
          style={[
            styles.label,
            {
              color: onHome ? t.homeText : t.text,
              fontFamily: t.font,
              fontSize: Math.max(11, Math.min(13.5, size * 0.23)),
              textShadowColor: onHome ? t.homeShadow : 'transparent',
            },
          ]}>
          {isNew ? '• ' : ''}
          {name ?? app.label}
        </Text>
      ) : null}
    </Pressable>
  );
});

export const FolderIcon = memo(function FolderIcon({
  folder,
  apps,
  size,
  width,
  showLabel = true,
  dim,
  highlight,
  onPress,
  onLongPress,
  onPressOut,
}: {
  folder: Folder;
  apps: AppInfo[];
  size: number;
  width?: number;
  showLabel?: boolean;
  dim?: boolean;
  highlight?: boolean;
  onPress?: () => void;
  onLongPress?: (e: GestureResponderEvent) => void;
  onPressOut?: () => void;
}) {
  const t = useTheme();
  const shape = launcher.use(s => s.settings.iconShape);
  const badges = runtime.use(s => s.badges);
  const badgeMode = launcher.use(s => s.settings.badges);
  const hasBadge = badgeMode !== 'off' && apps.some(a => (badges[a.pkg] ?? 0) > 0);
  const mini = size * 0.36;
  const bg = folder.color ? rgba(folder.color, 0.55) : t.dockBg;
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      onPressOut={onPressOut}
      delayLongPress={300}
      style={[styles.wrap, {width: width ?? size + 24, opacity: dim ? 0.3 : 1}]}>
      <View
        style={[
          styles.folder,
          {width: size, height: size, backgroundColor: bg, borderColor: highlight ? t.accent : 'rgba(255,255,255,0.18)'},
          shapeRadius(shape, size),
          highlight && {transform: [{scale: 1.12}]},
        ]}>
        {apps.slice(0, 4).map(a => (
          <View key={a.key} style={{width: mini, height: mini, margin: size * 0.035}}>
            <Image source={{uri: a.icon}} style={{width: mini, height: mini}} fadeDuration={0} />
          </View>
        ))}
        {hasBadge ? <View style={[styles.badgeDot, {backgroundColor: t.accent, borderColor: t.dark ? '#111' : '#fff'}]} /> : null}
      </View>
      {showLabel ? (
        <Text
          numberOfLines={1}
          style={[styles.label, {color: t.homeText, fontFamily: t.font, textShadowColor: t.homeShadow, fontSize: Math.max(11, Math.min(13.5, size * 0.23))}]}>
          {folder.name}
        </Text>
      ) : null}
    </Pressable>
  );
});

const styles = StyleSheet.create({
  wrap: {alignItems: 'center', paddingVertical: 6},
  label: {
    marginTop: 6,
    textAlign: 'center',
    paddingHorizontal: 2,
    textShadowOffset: {width: 0, height: 1},
    textShadowRadius: 3,
  },
  badgeDot: {position: 'absolute', top: -1, right: -1, width: 13, height: 13, borderRadius: 7, borderWidth: 2},
  badgeCount: {
    position: 'absolute',
    top: -5,
    right: -7,
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
  },
  badgeText: {fontSize: 10.5, fontWeight: '700'},
  folder: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignContent: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    padding: 2,
  },
});
