/**
 * The widget panel: a full screen of widgets, pulled in with a sideways swipe. Custom widgets
 * and phone widgets share it, each half or full width and any height. "Edit" shows the handles.
 */
import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  Animated,
  LayoutAnimation,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import LancherWidgetView from '../../specs/LancherWidgetViewNativeComponent';
import {native} from '../native';
import {removeWidgetEntry, setWidgetPlace} from '../store/actions';
import {
  closePanel,
  MIN_HEIGHT,
  movePanelItem,
  openPanel,
  PanelItem,
  panelItems,
  panelProgress,
  PanelSide,
  setPanelSize,
} from '../store/panel';
import {launcher, openOverlay, runtime, toast} from '../store/store';
import {useTheme} from '../theme';
import {withAlpha} from '../utils/colors';
import type {CustomWidget, WidgetShowWhen, WidgetWidth} from '../types';
import {widgetShown} from '../utils/widgetDoc';
import {changeCustomWidget, deleteCustomWidget} from '../widgets';
import {HtmlFrame, useWidgetFeed} from './CustomWidgets';
import {Button, Txt} from './kit';

const PAD = 16;
const GAP = 12;

/** The next layout change glides instead of jumping. */
function glide() {
  LayoutAnimation.configureNext({duration: 220, update: {type: LayoutAnimation.Types.easeInEaseOut}});
}

const WHEN: Record<WidgetShowWhen, string> = {
  always: '',
  media: 'Shows when media is on',
  playing: 'Shows while media plays',
  charging: 'Shows while charging',
};

function addToPanel() {
  const picker = () => openOverlay({type: 'widgetPicker', target: 'panel'});
  const others = launcher.get().customWidgets.filter(w => w.position !== 'panel');
  if (!others.length) {
    picker();
    return;
  }
  openOverlay({
    type: 'choice',
    title: 'Add to the widget panel',
    options: [
      {label: 'A widget from your apps', value: 'phone'},
      ...others.map(w => ({label: `Move “${w.name}” here`, value: w.id})),
    ],
    onPick: v => (v === 'phone' ? picker() : changeCustomWidget(v, {position: 'panel', enabled: true})),
  });
}

function removeCustom(w: CustomWidget) {
  openOverlay({
    type: 'choice',
    title: `Remove “${w.name}”?`,
    options: [
      {label: 'Turn it off and keep it', value: 'off'},
      {label: 'Delete it', value: 'delete'},
    ],
    onPick: v => {
      glide();
      if (v === 'delete') {
        deleteCustomWidget(w.id);
      } else {
        changeCustomWidget(w.id, {enabled: false});
      }
    },
  });
}

function Mini({label, hint, onPress, disabled, danger}: {label: string; hint: string; onPress: () => void; disabled?: boolean; danger?: boolean}) {
  return (
    <Pressable
      accessibilityLabel={hint}
      hitSlop={3}
      disabled={disabled}
      onPress={() => {
        native.haptic('tick');
        onPress();
      }}
      style={({pressed}) => [
        styles.mini,
        danger ? styles.miniDanger : null,
        {opacity: disabled ? 0.3 : 1, transform: [{scale: pressed ? 0.86 : 1}]},
      ]}>
      <Txt size={16} color="#ffffff">
        {label}
      </Txt>
    </Pressable>
  );
}

function Card({
  item,
  index,
  last,
  fullWidth,
  maxHeight,
  editing,
  feed,
  dir,
  onResizing,
}: {
  item: PanelItem;
  index: number;
  last: boolean;
  fullWidth: number;
  maxHeight: number;
  editing: boolean;
  feed: string;
  dir: 1 | -1;
  onResizing: (on: boolean) => void;
}) {
  const t = useTheme();
  const base = item.custom ?? item.phone;
  const [live, setLive] = useState<{h: number; w: WidgetWidth} | null>(null);
  const height = live?.h ?? Math.min(base.height, maxHeight);
  const mode: WidgetWidth = live?.w ?? base.width ?? 'full';
  const width = mode === 'half' ? Math.floor((fullWidth - GAP) / 2) : fullWidth;

  const edit = useRef(new Animated.Value(editing ? 1 : 0)).current;
  useEffect(() => {
    Animated.timing(edit, {toValue: editing ? 1 : 0, duration: 200, useNativeDriver: true}).start();
  }, [editing, edit]);

  // Dragging the corner: down for taller, sideways to switch between half and full width.
  const now = useRef({item, height, mode, maxHeight, onResizing});
  now.current = {item, height, mode, maxHeight, onResizing};
  const start = useRef({h: 0, w: 'full' as WidgetWidth});
  const sizing = useRef<{h: number; w: WidgetWidth} | null>(null);
  const grip = useMemo(() => {
    const done = () => {
      const size = sizing.current;
      sizing.current = null;
      if (size) {
        setPanelSize(now.current.item, size.h, size.w);
      }
      setLive(null);
      now.current.onResizing(false);
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        start.current = {h: now.current.height, w: now.current.mode};
        now.current.onResizing(true);
        native.haptic('tick');
      },
      onPanResponderMove: (_e, g) => {
        const from = start.current;
        const h = Math.max(MIN_HEIGHT, Math.min(now.current.maxHeight, Math.round((from.h + g.dy) / 8) * 8));
        let w = from.w;
        if (from.w === 'half' && g.dx > 56) {
          w = 'full';
        } else if (from.w === 'full' && g.dx < -72) {
          w = 'half';
        }
        const before = sizing.current;
        if (before?.h === h && before.w === w) {
          return;
        }
        if (before && before.w !== w) {
          glide();
          native.haptic('tick');
        }
        sizing.current = {h, w};
        setLive(sizing.current);
      },
      onPanResponderRelease: done,
      onPanResponderTerminate: done,
    });
  }, []);

  const name = item.custom ? item.custom.name : item.phone.label;
  const note = item.custom
    ? !item.custom.enabled
      ? 'Turned off'
      : WHEN[item.custom.showWhen]
    : '';

  const toHome = () => {
    glide();
    if (item.custom) {
      changeCustomWidget(item.custom.id, {position: 'bottom'});
    } else {
      setWidgetPlace(item.phone.id, 'home');
    }
    toast('Moved to the home screen');
  };
  const remove = () => {
    if (item.custom) {
      removeCustom(item.custom);
    } else {
      glide();
      removeWidgetEntry(item.phone.id);
    }
  };

  // Cards trail the panel a little as it slides in, one after the other.
  const trail = panelProgress.interpolate({inputRange: [0, 1], outputRange: [dir * (28 + Math.min(index, 6) * 30), 0]});
  return (
    <Animated.View
      style={{
        width,
        height,
        transform: [{translateX: trail}, {scale: edit.interpolate({inputRange: [0, 1], outputRange: [1, 0.965]})}],
      }}>
      <View
        style={StyleSheet.absoluteFill}
        pointerEvents={editing ? 'none' : 'auto'}
        onStartShouldSetResponder={() => !item.custom}>
        {item.custom ? (
          <HtmlFrame widget={item.custom} feed={feed} />
        ) : (
          <LancherWidgetView widgetId={item.phone.id} style={{width, height}} />
        )}
      </View>
      {editing ? (
        <Animated.View style={[styles.overlay, {borderColor: t.accent, opacity: edit}]}>
          <View style={styles.tools}>
            <Mini label="‹" hint="Move earlier" disabled={index === 0} onPress={() => (glide(), movePanelItem(item.key, -1))} />
            <Mini label="›" hint="Move later" disabled={last} onPress={() => (glide(), movePanelItem(item.key, 1))} />
            <View style={styles.flex} />
            <Mini label="⌂" hint="Move to the home screen" onPress={toHome} />
            <Mini label="✕" hint="Remove" danger onPress={remove} />
          </View>
          <View style={styles.middle} pointerEvents="box-none">
            {height >= 136 ? (
              <>
                <Txt size={14} weight="strong" color="#ffffff" numberOfLines={1}>
                  {name}
                </Txt>
                {note ? (
                  <Txt size={12} color="rgba(255,255,255,0.72)" numberOfLines={1}>
                    {note}
                  </Txt>
                ) : null}
              </>
            ) : null}
            {item.custom && !item.custom.enabled && height >= 112 ? (
              <Pressable onPress={() => changeCustomWidget(item.custom.id, {enabled: true})} style={styles.pill}>
                <Txt size={12.5} color="#ffffff">
                  Turn on
                </Txt>
              </Pressable>
            ) : null}
          </View>
          <View style={styles.tools}>
            <Pressable
              onPress={() => {
                native.haptic('tick');
                glide();
                setPanelSize(item, height, mode === 'full' ? 'half' : 'full');
              }}
              style={styles.pill}>
              <Txt size={12.5} color="#ffffff">
                {mode === 'full' ? 'Full width' : 'Half width'}
              </Txt>
            </Pressable>
            <View style={styles.flex} />
            <View {...grip.panHandlers} accessibilityLabel="Drag to resize" style={[styles.grip, {backgroundColor: t.accent}]}>
              <View style={[styles.gripLong, {backgroundColor: t.onAccent}]} />
              <View style={[styles.gripShort, {backgroundColor: t.onAccent}]} />
            </View>
          </View>
        </Animated.View>
      ) : null}
    </Animated.View>
  );
}

function HeaderButton({label, onPress, active, round}: {label: string; onPress: () => void; active?: boolean; round?: boolean}) {
  const t = useTheme();
  return (
    <Pressable
      onPress={() => {
        native.haptic('tick');
        onPress();
      }}
      style={({pressed}) => [
        styles.headerBtn,
        round ? styles.headerRound : null,
        {backgroundColor: active ? t.accent : t.chip, transform: [{scale: pressed ? 0.92 : 1}]},
      ]}>
      <Txt size={round ? 20 : 14} weight="strong" color={active ? t.onAccent : t.text}>
        {label}
      </Txt>
    </Pressable>
  );
}

function Empty({hasItems}: {hasItems: boolean}) {
  const t = useTheme();
  return (
    <View style={styles.empty}>
      <View style={styles.squares}>
        {[t.accent, t.chipActive, t.chipActive, t.chip].map((c, i) => (
          <View key={i} style={[styles.square, {backgroundColor: c}]} />
        ))}
      </View>
      <Txt size={18} weight="strong">
        {hasItems ? 'Nothing to show right now' : 'Your widget screen'}
      </Txt>
      <Txt dim size={14} style={styles.emptyText}>
        {hasItems
          ? 'The widgets here appear when their moment comes, like when music is playing.'
          : 'Add widgets from your apps, or ask Claude to make one that lives here.'}
      </Txt>
      {hasItems ? null : <Button title="＋ Add a widget" onPress={addToPanel} style={styles.emptyButton} />}
    </View>
  );
}

function Panel({side, open, shown}: {side: PanelSide; open: boolean; shown: boolean}) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const {width, height} = useWindowDimensions();
  const customWidgets = launcher.use(s => s.customWidgets);
  const widgets = launcher.use(s => s.widgets);
  const panelOrder = launcher.use(s => s.panelOrder);
  const editing = runtime.use(s => s.panelEdit);
  const media = runtime.use(s => s.media);
  const charging = runtime.use(s => !!s.system.charging);
  const dismissed = runtime.use(s => s.dismissedWidgets);
  const noAccess = runtime.use(s => s.system.notificationAccess === false);
  const feed = useWidgetFeed('panel');
  const [resizing, setResizing] = useState(false);

  const items = useMemo(() => panelItems({customWidgets, widgets, panelOrder}), [customWidgets, widgets, panelOrder]);
  const visible = editing
    ? items
    : items.filter(i => !i.custom || widgetShown(i.custom, media, charging, dismissed));
  const needsAccess = noAccess && items.some(i => i.custom?.showWhen === 'media' || i.custom?.showWhen === 'playing');
  const dir = side === 'right' ? 1 : -1;

  // Swiping back the way it came closes the panel, following the finger.
  const live = useRef({dir, width, side});
  live.current = {dir, width, side};
  const pan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponderCapture: (_e, g) =>
          !!runtime.get().panel?.open && g.dx * live.current.dir > 18 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
        onPanResponderMove: (_e, g) => {
          panelProgress.setValue(1 - Math.min(1, Math.max(0, g.dx * live.current.dir) / live.current.width));
        },
        onPanResponderRelease: (_e, g) => {
          const L = live.current;
          if (g.dx * L.dir > L.width * 0.28 || g.vx * L.dir > 0.4) {
            closePanel();
          } else {
            openPanel(L.side);
          }
        },
        onPanResponderTerminate: () => openPanel(live.current.side),
        onPanResponderTerminationRequest: () => false,
      }),
    [],
  );

  const slide = {
    opacity: panelProgress.interpolate({inputRange: [0, 0.25, 1], outputRange: [0, 1, 1], extrapolate: 'clamp'}),
    transform: [
      {translateX: panelProgress.interpolate({inputRange: [0, 1], outputRange: [dir * width, 0], extrapolate: 'clamp'})},
    ],
  };
  return (
    <Animated.View
      pointerEvents={open ? 'auto' : 'none'}
      style={[
        StyleSheet.absoluteFill,
        {backgroundColor: withAlpha(t.drawerBg, t.amoled ? 0.97 : t.dark ? 0.76 : 0.9), paddingTop: insets.top + 6},
        shown ? null : styles.gone,
        slide,
      ]}
      {...pan.panHandlers}>
      <View style={styles.header}>
        <Txt size={30} weight="light" style={styles.flex}>
          Widgets
        </Txt>
        {items.length ? (
          <HeaderButton
            label={editing ? 'Done' : 'Edit'}
            active={editing}
            onPress={() => runtime.set({panelEdit: !editing})}
          />
        ) : null}
        <HeaderButton label="＋" round onPress={addToPanel} />
      </View>
      <ScrollView
        scrollEnabled={!resizing}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.body, {paddingBottom: insets.bottom + 28}]}>
        {needsAccess ? (
          <Pressable onPress={() => native.openSystem('notificationAccess')} style={[styles.access, {backgroundColor: t.chip}]}>
            <Txt size={13.5}>Turn on notification access so media widgets can see what is playing ›</Txt>
          </Pressable>
        ) : null}
        <View style={styles.grid}>
          {visible.map((item, i) => (
            <Card
              key={item.key}
              item={item}
              index={i}
              last={i === visible.length - 1}
              fullWidth={width - PAD * 2}
              maxHeight={Math.max(200, height - insets.top - insets.bottom - 96)}
              editing={editing}
              feed={feed}
              dir={dir}
              onResizing={setResizing}
            />
          ))}
        </View>
        {visible.length ? null : <Empty hasItems={items.length > 0} />}
        {editing ? (
          <Txt faint size={12.5} style={styles.hint}>
            Drag the round corner to resize. Arrows change the order.
          </Txt>
        ) : null}
      </ScrollView>
    </Animated.View>
  );
}

export function WidgetPanel() {
  const panel = runtime.use(s => s.panel);
  return panel ? <Panel side={panel.side} open={panel.open} shown={panel.shown} /> : null;
}

const styles = StyleSheet.create({
  flex: {flex: 1},
  gone: {display: 'none'},
  header: {flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: PAD + 6, paddingTop: 8, paddingBottom: 14},
  headerBtn: {height: 38, minWidth: 38, paddingHorizontal: 16, borderRadius: 19, alignItems: 'center', justifyContent: 'center'},
  headerRound: {width: 38, paddingHorizontal: 0},
  body: {paddingHorizontal: PAD, flexGrow: 1},
  grid: {flexDirection: 'row', flexWrap: 'wrap', gap: GAP},
  access: {borderRadius: 18, padding: 14, marginBottom: GAP},
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: 26,
    borderWidth: 1.5,
    backgroundColor: 'rgba(8,8,14,0.8)',
    padding: 7,
    justifyContent: 'space-between',
  },
  tools: {flexDirection: 'row', alignItems: 'center', gap: 5},
  middle: {position: 'absolute', left: 12, right: 12, top: 40, bottom: 40, alignItems: 'center', justifyContent: 'center'},
  mini: {width: 31, height: 31, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center'},
  miniDanger: {backgroundColor: 'rgba(255,82,82,0.78)'},
  pill: {height: 31, paddingHorizontal: 12, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center'},
  grip: {width: 34, height: 34, borderRadius: 17},
  gripLong: {position: 'absolute', width: 16, height: 2, borderRadius: 1, left: 10, top: 18, transform: [{rotate: '-45deg'}]},
  gripShort: {position: 'absolute', width: 8, height: 2, borderRadius: 1, left: 17, top: 22, transform: [{rotate: '-45deg'}]},
  empty: {flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 30, paddingBottom: 90},
  squares: {width: 76, flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 22},
  square: {width: 34, height: 34, borderRadius: 11},
  emptyText: {textAlign: 'center', marginTop: 8, lineHeight: 20},
  emptyButton: {marginTop: 22},
  hint: {textAlign: 'center', marginTop: 18},
});
