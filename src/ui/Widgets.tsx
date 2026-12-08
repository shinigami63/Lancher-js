import React, {useEffect, useMemo, useState} from 'react';
import {ActivityIndicator, Image, Pressable, StyleSheet, View} from 'react-native';
import {native} from '../native';
import {addWidgetEntry, moveWidget, removeWidgetEntry, resizeWidget} from '../store/actions';
import {closeAllOverlays, launcher, openOverlay, toast} from '../store/store';
import {useTheme} from '../theme';
import type {WidgetProvider} from '../types';
import {Button, Field, Row, Section, Sheet, Txt} from './kit';

export function WidgetsManager() {
  const widgets = launcher.use(s => s.widgets);
  return (
    <Sheet title="Widgets">
      <Txt dim size={14}>
        Widgets sit under the clock. With more than one, swipe sideways between them.
      </Txt>
      {widgets.length ? (
        <Section title="On your home screen">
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
            </View>
          ))}
        </Section>
      ) : null}
      <Button title="＋ Add a widget" onPress={() => openOverlay({type: 'widgetPicker'})} style={styles.mt} />
    </Sheet>
  );
}

export function WidgetPicker() {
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
    addWidgetEntry(id, p.provider, `${p.app} · ${p.label}`, h);
    closeAllOverlays();
    toast('Widget added');
  };

  return (
    <Sheet title="Add a widget" full>
      <Field value={q} onChangeText={setQ} placeholder="Search widgets" />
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
  item: {flexDirection: 'row', alignItems: 'center', padding: 12, gap: 12},
  preview: {width: 92, height: 64, borderRadius: 10},
});
