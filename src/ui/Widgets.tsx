import React, {useEffect, useMemo, useState} from 'react';
import {ActivityIndicator, Image, Pressable, StyleSheet, View} from 'react-native';
import {native} from '../native';
import {addWidgetEntry, moveWidget, removeWidgetEntry, resizeWidget, setWidgetPlace} from '../store/actions';
import {clampHeight, MAX_HEIGHT, MIN_HEIGHT, openPanel} from '../store/panel';
import {closeAllOverlays, closeOverlay, launcher, openOverlay, runtime, toast} from '../store/store';
import {useTheme} from '../theme';
import type {CustomWidget, WidgetPosition, WidgetProvider, WidgetShowWhen} from '../types';
import {addCustomWidget, changeCustomWidget, deleteCustomWidget, ownWidgets, putOnPanel} from '../widgets';
import {NOW_PLAYING_NAME, nowPlayingWidget} from '../widgetTemplates/nowPlaying';
import {NEW_APPS_NAME, newAppsWidget} from '../widgetTemplates/newApps';
import {Button, Field, Row, Section, Segmented, Sheet, ToggleRow, Txt} from './kit';

const PLACES: {label: string; value: WidgetPosition}[] = [
  {label: 'Under clock', value: 'top'},
  {label: 'Above dock', value: 'bottom'},
  {label: 'Panel', value: 'panel'},
];

const WHEN: Record<WidgetShowWhen, string> = {
  always: 'Always shown',
  media: 'Shows when media is on',
  playing: 'Shows while media plays',
  charging: 'Shows while charging',
};

function confirmDelete(w: CustomWidget) {
  openOverlay({
    type: 'choice',
    title: `Delete “${w.name}”?`,
    options: [{label: 'Delete it', value: 'delete'}],
    onPick: () => deleteCustomWidget(w.id),
  });
}

export function WidgetsManager() {
  const all = launcher.use(s => s.widgets);
  const custom = launcher.use(s => s.customWidgets);
  const gestures = launcher.use(s => s.settings.gestures);
  const noAccess = runtime.use(s => s.system.notificationAccess === false);
  const widgets = all.filter(w => w.place !== 'panel');
  const swipe =
    gestures.swipeLeft.type === 'panel'
      ? 'Swipe left on the home screen'
      : gestures.swipeRight.type === 'panel'
        ? 'Swipe right on the home screen'
        : 'No swipe opens it. Set one in Settings › Gestures';
  return (
    <Sheet title="Widgets">
      <Section title="Widget panel">
        <Row
          title="Open the widget panel"
          subtitle={swipe}
          onPress={() => {
            closeAllOverlays();
            openPanel();
          }}
        />
        <Row title="Change the swipe" subtitle="Settings › Gestures" onPress={() => openOverlay({type: 'settings', page: 'gestures'})} />
      </Section>
      {noAccess && custom.some(w => w.showWhen === 'media' || w.showWhen === 'playing') ? (
        <Section>
          <Row
            title="Turn on notification access"
            subtitle="So media widgets can see what is playing"
            onPress={() => native.openSystem('notificationAccess')}
          />
        </Section>
      ) : null}
      {custom.map(w => (
        <Section key={w.id} title={w.name}>
          <ToggleRow
            title={w.enabled ? 'On' : 'Off'}
            subtitle={`${WHEN[w.showWhen]} · ${w.height} tall`}
            value={w.enabled}
            onChange={enabled => changeCustomWidget(w.id, {enabled})}
          />
          <View style={styles.where}>
            <Segmented options={PLACES} value={w.position} onChange={position => changeCustomWidget(w.id, {position})} />
          </View>
          <View style={styles.controls}>
            <Button
              kind="ghost"
              title="Shorter"
              disabled={w.height <= MIN_HEIGHT}
              onPress={() => changeCustomWidget(w.id, {height: clampHeight(w.height - 20)})}
              style={styles.ctrl}
            />
            <Button
              kind="ghost"
              title="Taller"
              disabled={w.height >= MAX_HEIGHT}
              onPress={() => changeCustomWidget(w.id, {height: clampHeight(w.height + 20)})}
              style={styles.ctrl}
            />
            <Button kind="danger" title="✕" onPress={() => confirmDelete(w)} style={styles.ctrlSmall} />
          </View>
        </Section>
      ))}
      {custom.some(w => w.name === NOW_PLAYING_NAME) ? null : (
        <Section>
          <Row
            title="Add “Now playing”"
            subtitle="Media controls that pop up when something plays"
            onPress={() => addCustomWidget(nowPlayingWidget())}
          />
        </Section>
      )}
      {custom.some(w => w.name === NEW_APPS_NAME) ? null : (
        <Section>
          <Row
            title="Add “New apps”"
            subtitle="Your latest installs, on the widget panel"
            onPress={() => addCustomWidget(newAppsWidget())}
          />
        </Section>
      )}
      {widgets.length ? (
        <Section title="App widgets under the clock">
          {widgets.map((w, i) => (
            <View key={w.id}>
              <Row title={w.label} subtitle={`Height ${w.height}`} />
              <View style={styles.controls}>
                <Button kind="ghost" title="Shorter" onPress={() => resizeWidget(w.id, -40)} style={styles.ctrl} />
                <Button kind="ghost" title="Taller" onPress={() => resizeWidget(w.id, 40)} style={styles.ctrl} />
                <Button kind="ghost" title="◀" disabled={i === 0} onPress={() => moveWidget(w.id, -1)} style={styles.ctrlSmall} />
                <Button kind="ghost" title="▶" disabled={i === widgets.length - 1} onPress={() => moveWidget(w.id, 1)} style={styles.ctrlSmall} />
                <Button kind="danger" title="✕" onPress={() => removeWidgetEntry(w.id)} style={styles.ctrlSmall} />
              </View>
              <View style={styles.controls}>
                <Button kind="ghost" title="Move to the widget panel" onPress={() => setWidgetPlace(w.id, 'panel')} style={styles.ctrl} />
              </View>
            </View>
          ))}
        </Section>
      ) : null}
      <Button title="＋ Add an app widget" onPress={() => openOverlay({type: 'widgetPicker'})} style={styles.mt} />
      <Txt faint size={12.5} style={styles.tip}>
        Ask Claude to make a widget of your own, or to change any of these.
      </Txt>
    </Sheet>
  );
}

export function WidgetPicker({target}: {target?: 'panel'}) {
  const t = useTheme();
  const [list, setList] = useState<WidgetProvider[] | null>(null);
  const [q, setQ] = useState('');
  useEffect(() => {
    native.getWidgetProviders().then(setList).catch(() => setList([]));
  }, []);
  const groups = useMemo(() => {
    const m = new Map<string, WidgetProvider[]>();
    for (const p of list ?? []) {
      if (q && !`${p.app} ${p.label}`.toLowerCase().includes(q.toLowerCase())) {
        continue;
      }
      m.set(p.app, [...(m.get(p.app) ?? []), p]);
    }
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [list, q]);

  const add = async (p: WidgetProvider) => {
    const id = await native.addWidget(p.provider);
    if (id < 0) {
      toast('The widget was not added');
      return;
    }
    const h = Math.max(110, Math.min(360, p.minHeight + 40));
    if (target === 'panel') {
      // Small widgets sit two to a row.
      addWidgetEntry(id, p.provider, `${p.app} · ${p.label}`, h, 'panel', p.minWidth <= 170 ? 'half' : 'full');
      closeOverlay();
    } else {
      addWidgetEntry(id, p.provider, `${p.app} · ${p.label}`, h);
      closeAllOverlays();
    }
    toast('Widget added');
  };

  const custom = launcher.use(s => s.customWidgets);
  const own = target === 'panel' ? ownWidgets(custom).filter(o => o.widget.name.toLowerCase().includes(q.toLowerCase())) : [];

  return (
    <Sheet title="Add a widget" full>
      <Field value={q} onChangeText={setQ} placeholder="Search widgets" />
      {own.length ? (
        <Section title="Lancher">
          {own.map(({widget, saved}) => {
            const there = saved && widget.position === 'panel' && widget.enabled;
            return (
              <Row
                key={widget.id}
                title={widget.name}
                right={there ? undefined : <Txt color={t.accent} size={22}>＋</Txt>}
                subtitle={
                  there
                    ? 'Already on the panel'
                    : !saved
                    ? 'Tap to add'
                    : widget.position === 'panel'
                    ? 'Turned off, tap to turn on'
                    : 'Tap to move here from the home screen'
                }
                onPress={
                  there
                    ? undefined
                    : () => {
                        putOnPanel(widget, saved);
                        closeOverlay();
                      }
                }
              />
            );
          })}
        </Section>
      ) : null}
      {!list ? <ActivityIndicator color={t.accent} style={styles.mt} /> : null}
      {groups.map(([app, items]) => (
        <Section key={app} title={app}>
          {items.map(p => (
            <Pressable key={p.provider} onPress={() => add(p)} android_ripple={{color: t.chip}} style={styles.item}>
              {p.preview ? (
                <Image source={{uri: p.preview}} style={styles.preview} resizeMode="contain" />
              ) : (
                <View style={[styles.preview, {backgroundColor: t.field}]} />
              )}
              <View style={styles.flex}>
                <Txt>{p.label}</Txt>
                <Txt dim size={12.5}>
                  {p.minWidth} × {p.minHeight}
                </Txt>
              </View>
              <Txt color={t.accent} size={22}>
                ＋
              </Txt>
            </Pressable>
          ))}
        </Section>
      ))}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  flex: {flex: 1},
  mt: {marginTop: 16},
  controls: {flexDirection: 'row', gap: 6, paddingHorizontal: 12, paddingBottom: 12},
  ctrl: {flex: 1, paddingVertical: 9, paddingHorizontal: 6},
  ctrlSmall: {paddingVertical: 9, paddingHorizontal: 12},
  where: {paddingHorizontal: 12, paddingBottom: 10},
  tip: {textAlign: 'center', marginTop: 14},
  item: {flexDirection: 'row', alignItems: 'center', padding: 12, gap: 12},
  preview: {width: 92, height: 64, borderRadius: 10},
});
