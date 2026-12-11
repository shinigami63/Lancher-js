import React, {useContext, useEffect, useRef, useState} from 'react';
import {Image, Pressable, ScrollView, StyleSheet, View} from 'react-native';
import {useCategoryMap} from '../bootstrap';
import {native} from '../native';
import {
  addToDock,
  addToFolder,
  addToHome,
  createFolder,
  isOnDock,
  isOnHome,
  removeFromDock,
  removeFromFolder,
  removeFromHome,
  renameApp,
  setHidden,
} from '../store/actions';
import {closeOverlay, launcher, openOverlay, Overlay, replaceOverlay, runtime, toast} from '../store/store';
import {useTheme} from '../theme';
import type {Shortcut} from '../types';
import {IconImage} from './AppIcon';
import {Icon, IconName} from './Icon';
import {Leaving, Sheet, Txt} from './kit';
import {AppNotificationsView} from './Notifications';

type MenuOverlay = Extract<Overlay, {type: 'appMenu'}>;

export function AppMenu({o}: {o: MenuOverlay}) {
  const t = useTheme();
  const app = runtime.use(s => s.apps.find(a => a.key === o.key));
  const current = launcher.use(s => s);
  // While the menu eases out, its labels stay as they were.
  const leaving = useContext(Leaving);
  const kept = useRef(current);
  if (!leaving) {
    kept.current = current;
  }
  const state = kept.current;
  const catMap = useCategoryMap();
  const [shortcuts, setShortcuts] = useState<Shortcut[]>([]);
  // While a reply is being typed, the menu shows only that chat.
  const [replying, setReplying] = useState(false);

  useEffect(() => {
    native.getShortcuts(o.key).then(setShortcuts).catch(() => {});
  }, [o.key]);

  if (!app) {
    return null;
  }
  const name = state.renames[app.key] ?? app.label;
  const hidden = state.hidden.includes(app.key);
  const onHome = isOnHome(app.key, state);
  const onDock = isOnDock(app.key, state);
  const cats = (catMap[app.key] ?? []).map(id => state.categories.find(c => c.id === id)).filter(Boolean);
  const folders = Object.values(state.folders);

  const act = (fn: () => void) => () => {
    native.haptic('tap');
    closeOverlay();
    fn();
  };

  const actions: {label: string; icon: IconName; onPress: () => void; danger?: boolean}[] = [];
  if (o.area === 'folder' && o.folderId) {
    actions.push({label: 'Out of folder', icon: 'folder-output', onPress: act(() => removeFromFolder(o.folderId!, app.key))});
  }
  if (!hidden) {
    actions.push(
      onHome
        ? {label: 'Off home', icon: 'square-minus', onPress: act(() => removeFromHome(app.key))}
        : {label: 'Add to home', icon: 'house-plus', onPress: act(() => addToHome(app.key) && toast(`${name} added to home`))},
    );
    actions.push(
      onDock
        ? {label: 'Off dock', icon: 'panel-bottom', onPress: act(() => removeFromDock(app.key))}
        : {label: 'Add to dock', icon: 'panel-bottom', onPress: act(() => addToDock(app.key))},
    );
    actions.push({
      label: 'To folder',
      icon: 'folder-plus',
      onPress: () =>
        replaceOverlay({
          type: 'choice',
          title: `Put ${name} in…`,
          options: [
            ...folders.map(f => ({label: f.name, value: f.id, hint: `${f.apps.length} apps`})),
            {label: '＋ New folder', value: '__new'},
          ],
          onPick: v => {
            if (v === '__new') {
              openOverlay({
                type: 'prompt',
                title: 'New folder name',
                placeholder: 'e.g. Shopping',
                onSubmit: text => {
                  openOverlay({
                    type: 'appPicker',
                    title: 'Pick more apps for the folder',
                    multi: true,
                    selected: [app.key],
                    onDone: keys => {
                      if (keys.length < 2) {
                        toast('A folder needs at least 2 apps');
                        return;
                      }
                      createFolder(text || 'Folder', keys);
                    },
                  });
                },
              });
            } else {
              addToFolder(v, [app.key]);
              toast(`Moved to ${state.folders[v]?.name}`);
            }
          },
        }),
    });
  }
  actions.push({label: 'Categories', icon: 'tag', onPress: () => replaceOverlay({type: 'appCategories', key: app.key})});
  actions.push({
    label: 'Rename',
    icon: 'pencil',
    onPress: () =>
      replaceOverlay({
        type: 'prompt',
        title: `Rename ${app.label}`,
        initial: name,
        placeholder: app.label + ' (leave empty to reset)',
        onSubmit: text => renameApp(app.key, text || null),
      }),
  });
  actions.push({label: 'Icon', icon: 'shapes', onPress: () => replaceOverlay({type: 'iconEditor', key: app.key})});
  actions.push({label: hidden ? 'Unhide' : 'Hide', icon: hidden ? 'eye' : 'eye-off', onPress: act(() => setHidden(app.key, !hidden))});
  actions.push({label: 'App info', icon: 'info', onPress: act(() => native.openAppInfo(app.key))});
  if (!app.system) {
    actions.push({label: 'Uninstall', icon: 'trash-2', danger: true, onPress: act(() => native.uninstallApp(app.pkg))});
  }

  return (
    <Sheet toEnd={replying}>
      <View style={styles.head}>
        <IconImage app={app} size={52} custom={state.customIcons[app.key]} />
        <View style={styles.headText}>
          <Txt size={19} weight="strong" numberOfLines={1}>
            {name}
          </Txt>
          <Pressable onPress={() => replaceOverlay({type: 'appCategories', key: app.key})}>
            <Txt size={13} dim numberOfLines={1}>
              {cats.length ? cats.map(c => c!.name).join('   ') : 'No category · tap to add'}
            </Txt>
          </Pressable>
        </View>
      </View>
      <AppNotificationsView app={app} onReplying={setReplying} />
      {shortcuts.length && !replying ? (
        <View style={[styles.shortcuts, {backgroundColor: t.chip}]}>
          {shortcuts.map(s => (
            <Pressable
              key={s.id}
              android_ripple={{color: t.chip}}
              onPress={act(() => native.launchShortcut(s.pkg, s.id))}
              style={styles.shortcut}>
              {s.icon ? <Image source={{uri: s.icon}} style={styles.scIcon} /> : <View style={styles.scIcon} />}
              <Txt numberOfLines={1} style={styles.flex}>
                {s.label}
              </Txt>
            </Pressable>
          ))}
        </View>
      ) : null}
      {replying ? null : (
        <ScrollView horizontal={false} contentContainerStyle={styles.grid}>
          {actions.map(a => (
            <Pressable key={a.label} onPress={a.onPress} style={({pressed}) => [styles.action, {backgroundColor: pressed ? t.chipActive : t.chip}]}>
              <Icon name={a.icon} size={21} color={a.danger ? '#ff6b6b' : t.accent} />
              <Txt size={12.5} dim={!a.danger} color={a.danger ? '#ff6b6b' : undefined} numberOfLines={1} style={styles.actionLabel}>
                {a.label}
              </Txt>
            </Pressable>
          ))}
        </ScrollView>
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  flex: {flex: 1},
  head: {flexDirection: 'row', alignItems: 'center', paddingTop: 10, paddingBottom: 14, paddingHorizontal: 4},
  headText: {flex: 1, marginLeft: 14},
  shortcuts: {borderRadius: 18, marginBottom: 12, overflow: 'hidden'},
  shortcut: {flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 11},
  scIcon: {width: 26, height: 26, marginRight: 14},
  grid: {flexDirection: 'row', flexWrap: 'wrap', gap: 8},
  action: {width: '23.4%', aspectRatio: 1.05, borderRadius: 18, alignItems: 'center', justifyContent: 'center', padding: 4},
  actionLabel: {marginTop: 6},
});
