import React, {useEffect, useRef} from 'react';
import {Animated, Easing, Pressable, StyleSheet, View, useWindowDimensions} from 'react-native';
import {native} from '../native';
import {addToFolder, deleteFolder, launch, updateFolder} from '../store/actions';
import {closeOverlay, launcher, openOverlay, runtime} from '../store/store';
import {useTheme} from '../theme';
import type {AppInfo} from '../types';
import {PALETTE} from '../utils/colors';
import {AppIcon} from './AppIcon';
import {Txt} from './kit';

export function FolderView({id}: {id: string}) {
  const t = useTheme();
  const {width} = useWindowDimensions();
  const folder = launcher.use(s => s.folders[id]);
  const apps = runtime.use(s => s.apps);
  const showLabels = launcher.use(s => s.settings.showLabels);
  const iconSize = launcher.use(s => s.settings.iconSize);
  const anim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(anim, {toValue: 1, duration: 230, easing: Easing.out(Easing.back(1.2)), useNativeDriver: true}).start();
  }, [anim]);

  if (!folder) {
    return null;
  }
  const list = folder.apps.map(k => apps.find(a => a.key === k)).filter(Boolean) as AppInfo[];
  const cols = 4;
  const panelW = width - 40;
  const cellW = (panelW - 24) / cols;

  const menu = () =>
    openOverlay({
      type: 'choice',
      title: folder.name,
      options: [
        {label: 'Rename', value: 'rename'},
        {label: 'Change colour', value: 'color'},
        {label: 'Add apps', value: 'add'},
        {label: 'Sort A to Z', value: 'sort'},
        {label: 'Remove folder (apps go back to home)', value: 'delete'},
      ],
      onPick: v => {
        if (v === 'rename') {
          openOverlay({type: 'prompt', title: 'Folder name', initial: folder.name, onSubmit: n => updateFolder(id, {name: n || 'Folder'})});
        } else if (v === 'color') {
          openOverlay({
            type: 'choice',
            title: 'Folder colour',
            options: [{label: 'Default (glass)', value: ''}, ...PALETTE.map(c => ({label: c, value: c}))],
            onPick: c => updateFolder(id, {color: c || undefined}),
          });
        } else if (v === 'add') {
          openOverlay({
            type: 'appPicker',
            title: `Apps in ${folder.name}`,
            multi: true,
            selected: folder.apps,
            onDone: keys => {
              updateFolder(id, {apps: folder.apps.filter(k => keys.includes(k))});
              addToFolder(id, keys);
            },
          });
        } else if (v === 'sort') {
          const label = (k: string) => apps.find(a => a.key === k)?.label ?? k;
          updateFolder(id, {apps: [...folder.apps].sort((a, b) => label(a).localeCompare(label(b)))});
        } else if (v === 'delete') {
          closeOverlay();
          deleteFolder(id, true);
        }
      },
    });

  return (
    <View style={StyleSheet.absoluteFill}>
      <Animated.View style={[StyleSheet.absoluteFill, {backgroundColor: t.scrim, opacity: anim}]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={closeOverlay} />
      </Animated.View>
      <View style={styles.center} pointerEvents="box-none">
        <Animated.View
          style={[
            styles.panel,
            {
              width: panelW,
              backgroundColor: t.panel,
              borderColor: folder.color ?? t.panelBorder,
              opacity: anim,
              transform: [{scale: anim.interpolate({inputRange: [0, 1], outputRange: [0.85, 1]})}],
            },
          ]}>
          <View style={styles.titleRow}>
            <Pressable
              style={styles.flex}
              onPress={() =>
                openOverlay({type: 'prompt', title: 'Folder name', initial: folder.name, onSubmit: n => updateFolder(id, {name: n || 'Folder'})})
              }>
              <Txt size={22} weight="strong" numberOfLines={1}>
                {folder.name}
              </Txt>
            </Pressable>
            <Pressable hitSlop={10} onPress={menu} style={[styles.more, {backgroundColor: t.field}]}>
              <Txt size={18}>⋯</Txt>
            </Pressable>
          </View>
          <View style={styles.grid}>
            {list.map(a => (
              <AppIcon
                key={a.key}
                app={a}
                size={Math.min(iconSize, 58)}
                width={cellW}
                showLabel={showLabels}
                onPress={() => launch(a.key)}
                onLongPress={() => {
                  native.haptic('long');
                  openOverlay({type: 'appMenu', key: a.key, area: 'folder', folderId: id});
                }}
              />
            ))}
          </View>
        </Animated.View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: {flex: 1},
  center: {flex: 1, alignItems: 'center', justifyContent: 'center'},
  panel: {borderRadius: 32, padding: 12, paddingTop: 18, borderWidth: 1.2},
  titleRow: {flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, marginBottom: 8},
  more: {width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center'},
  grid: {flexDirection: 'row', flexWrap: 'wrap'},
});
