import React, {useMemo, useRef, useState} from 'react';
import {Image, Pressable, StyleSheet, View} from 'react-native';
import {useCategoryMap} from '../bootstrap';
import {native} from '../native';
import {
  assignToCategory,
  createCategory,
  deleteCategory,
  labelOf,
  moveCategory,
  setAppCategories,
  updateCategory,
} from '../store/actions';
import {defaultCategories} from '../store/defaults';
import {closeOverlay, launcher, openOverlay, runtime, toast, updateSettings} from '../store/store';
import {useTheme} from '../theme';
import {autoCategories} from '../utils/categorize';
import {PALETTE} from '../utils/colors';
import {Glyph} from './Icon';
import {Button, Chip, Field, Row, Section, Sheet, Swatches, ToggleRow, Txt} from './kit';

const EMOJIS = ['🛍️', '💬', '🍔', '💳', '🎮', '🎵', '🎬', '📷', '🗺️', '📋', '📰', '💪', '📚', '🧰', '⭐', '❤️', '🏠', '✈️', '🚗', '💼', '🎨', '🧠', '🕌', '👶', '🐾', '⚽', '🎓', '🛒', '☕', '📁'];

export function CategoriesManager() {
  const t = useTheme();
  const categories = launcher.use(s => s.categories);
  const smart = launcher.use(s => s.settings.smartCategories);
  const catMap = useCategoryMap();
  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    Object.values(catMap).forEach(ids => ids.forEach(id => (c[id] = (c[id] ?? 0) + 1)));
    return c;
  }, [catMap]);
  return (
    <Sheet title="Categories" full>
      <Txt dim size={14}>
        Categories group your apps in the drawer (tap a chip there to filter). Lancher sorts new apps
        on its own using each category's keywords; anything you set by hand always wins. Claude can
        also manage these through the bridge.
      </Txt>
      <Section>
        <ToggleRow
          title="Smart sorting"
          subtitle="Put apps into categories automatically"
          value={smart}
          onChange={v => updateSettings({smartCategories: v})}
        />
      </Section>
      <Section title={`${categories.length} categories`}>
        {categories.map((c, i) => (
          <Row
            key={c.id}
            left={
              <View style={[styles.emoji, {backgroundColor: c.color + '33', borderColor: c.color}]}>
                <Glyph emoji={c.emoji} size={19} color={t.text} />
              </View>
            }
            title={c.name}
            subtitle={`${counts[c.id] ?? 0} apps`}
            onPress={() => openOverlay({type: 'categoryEdit', id: c.id})}
            right={
              <View style={styles.order}>
                <Pressable hitSlop={6} disabled={i === 0} onPress={() => moveCategory(c.id, -1)} style={styles.orderBtn}>
                  <Txt faint={i === 0}>▲</Txt>
                </Pressable>
                <Pressable hitSlop={6} disabled={i === categories.length - 1} onPress={() => moveCategory(c.id, 1)} style={styles.orderBtn}>
                  <Txt faint={i === categories.length - 1}>▼</Txt>
                </Pressable>
              </View>
            }
          />
        ))}
      </Section>
      <Button title="＋ New category" onPress={() => openOverlay({type: 'categoryEdit', id: null})} style={styles.mt} />
      <Button
        kind="ghost"
        title="Restore missing default categories"
        style={styles.mt}
        onPress={() => {
          const have = new Set(launcher.get().categories.map(c => c.id));
          const missing = defaultCategories.filter(c => !have.has(c.id));
          if (!missing.length) {
            toast('All default categories are already here');
            return;
          }
          launcher.set(s => ({categories: [...s.categories, ...missing]}));
          toast(`Added ${missing.length} categories`);
        }}
      />
      <View style={{height: 20, backgroundColor: t.panelStrong}} />
    </Sheet>
  );
}

export function CategoryEditor({id}: {id: string | null}) {
  const found = launcher.use(s => s.categories.find(c => c.id === id));
  // Held on to, so a deleted category does not read "New category" while the screen eases out.
  const last = useRef(found);
  if (found) {
    last.current = found;
  }
  const existing = last.current;
  const apps = runtime.use(s => s.apps);
  const catMap = useCategoryMap();
  const [name, setName] = useState(existing?.name ?? '');
  const [emoji, setEmoji] = useState(existing?.emoji ?? '⭐');
  const [color, setColor] = useState(existing?.color ?? PALETTE[10]);
  const [keywords, setKeywords] = useState((existing?.keywords ?? []).join(', '));

  const members = useMemo(() => (id ? apps.filter(a => catMap[a.key]?.includes(id)) : []), [apps, catMap, id]);

  const save = () => {
    if (!name.trim()) {
      toast('Give the category a name');
      return;
    }
    const kw = keywords
      .split(',')
      .map(k => k.trim().toLowerCase())
      .filter(Boolean);
    if (existing) {
      updateCategory(existing.id, {name: name.trim(), emoji, color, keywords: kw});
      closeOverlay();
    } else {
      const newId = createCategory({name: name.trim(), emoji, color, keywords: kw});
      closeOverlay();
      openOverlay({type: 'categoryEdit', id: newId});
    }
  };

  return (
    <Sheet title={existing ? `Edit ${existing.name}` : 'New category'} full>
      <Section title="Name">
        <View style={styles.pad}>
          <Field value={name} onChangeText={setName} placeholder="e.g. Shopping" />
        </View>
      </Section>
      <Section title="Emoji">
        <View style={[styles.pad, styles.emojiGrid]}>
          {EMOJIS.map(e => (
            <Chip key={e} label="" emoji={e} active={emoji === e} onPress={() => setEmoji(e)} style={styles.emojiChip} />
          ))}
          <Field value={emoji} onChangeText={v => setEmoji(v.slice(0, 4))} style={styles.emojiField} />
        </View>
      </Section>
      <Section title="Colour">
        <View style={styles.pad}>
          <Swatches colors={PALETTE} value={color} onChange={setColor} size={32} />
        </View>
      </Section>
      <Section title="Smart keywords">
        <View style={styles.pad}>
          <Field value={keywords} onChangeText={setKeywords} placeholder="amazon, shein, shop" multiline />
          <Txt dim size={12.5} style={styles.mtSmall}>
            Apps whose name or package contains one of these words join this category automatically.
          </Txt>
        </View>
      </Section>
      <Button title={existing ? 'Save' : 'Create and add apps'} onPress={save} style={styles.mt} />

      {existing ? (
        <>
          <Section title={`Apps in ${existing.name} (${members.length})`}>
            {members.map(a => (
              <Row
                key={a.key}
                left={<Image source={{uri: a.icon}} style={styles.appIcon} />}
                title={labelOf(a.key)}
                right={
                  <Pressable hitSlop={8} onPress={() => assignToCategory([a.key], existing.id, catMap, false)}>
                    <Txt dim>Remove</Txt>
                  </Pressable>
                }
              />
            ))}
            <Row
              title="＋ Add or remove apps"
              onPress={() =>
                openOverlay({
                  type: 'appPicker',
                  title: `Apps in ${existing.name}`,
                  multi: true,
                  selected: members.map(m => m.key),
                  onDone: keys => {
                    const before = members.map(m => m.key);
                    const removed = before.filter(k => !keys.includes(k));
                    const added = keys.filter(k => !before.includes(k));
                    if (added.length) {
                      assignToCategory(added, existing.id, catMap, true);
                    }
                    if (removed.length) {
                      assignToCategory(removed, existing.id, catMap, false);
                    }
                  },
                })
              }
            />
          </Section>
          <Button
            kind="danger"
            title="Delete category"
            style={styles.mt}
            onPress={() =>
              openOverlay({
                type: 'choice',
                title: `Delete ${existing.name}?`,
                options: [
                  {label: 'Delete (apps are not removed from the phone)', value: 'yes'},
                  {label: 'Cancel', value: 'no'},
                ],
                onPick: v => {
                  if (v === 'yes') {
                    deleteCategory(existing.id);
                    closeOverlay();
                  }
                },
              })
            }
          />
        </>
      ) : null}
    </Sheet>
  );
}

/** Pick the categories of one app. */
export function AppCategories({appKey}: {appKey: string}) {
  const t = useTheme();
  const categories = launcher.use(s => s.categories);
  const manual = launcher.use(s => s.appCategories[appKey]);
  const app = runtime.use(s => s.apps.find(a => a.key === appKey));
  const catMap = useCategoryMap();
  const current = catMap[appKey] ?? [];
  if (!app) {
    return null;
  }
  const suggested = autoCategories(app, categories);
  const toggle = (id: string) => {
    native.haptic('tick');
    setAppCategories(appKey, current.includes(id) ? current.filter(x => x !== id) : [...current, id]);
  };
  return (
    <Sheet title={`Categories for ${labelOf(appKey)}`}>
      <View style={styles.chips}>
        {categories.map(c => (
          <Chip
            key={c.id}
            emoji={c.emoji}
            label={c.name}
            active={current.includes(c.id)}
            color={c.color}
            onPress={() => toggle(c.id)}
            style={styles.chipGap}
          />
        ))}
        <Chip label="＋ New" onPress={() => openOverlay({type: 'categoryEdit', id: null})} style={styles.chipGap} />
      </View>
      <Txt dim size={13} style={styles.mt}>
        {manual ? 'Set by you.' : 'Picked automatically.'} Lancher would suggest:{' '}
        {suggested.length ? suggested.map(id => categories.find(c => c.id === id)?.name).join(', ') : 'nothing'}.
      </Txt>
      {manual ? (
        <Button kind="ghost" title="Go back to automatic" style={styles.mt} onPress={() => setAppCategories(appKey, null)} />
      ) : null}
      <Button title="Done" onPress={closeOverlay} style={[styles.mt, {backgroundColor: t.accent}]} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  pad: {padding: 14},
  mt: {marginTop: 14},
  mtSmall: {marginTop: 8},
  emoji: {width: 40, height: 40, borderRadius: 14, alignItems: 'center', justifyContent: 'center', borderWidth: 1},
  order: {flexDirection: 'row'},
  orderBtn: {paddingHorizontal: 8, paddingVertical: 4},
  emojiGrid: {flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center'},
  emojiChip: {marginBottom: 8},
  emojiField: {width: 70, textAlign: 'center'},
  appIcon: {width: 34, height: 34},
  chips: {flexDirection: 'row', flexWrap: 'wrap', marginTop: 4},
  chipGap: {marginBottom: 10},
});
