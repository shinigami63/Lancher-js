import React, {useMemo, useRef, useState} from 'react';
import {
  Animated,
  GestureResponderEvent,
  PanResponder,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {native} from '../native';
import {
  deleteFolder,
  drawerProgress,
  dropItem,
  launch,
  openDrawer,
  removeFromDock,
  removeFromHome,
  runGesture,
  Slot,
} from '../store/actions';
import {closePanel, openPanel, panelProgress, PanelSide, preparePanel} from '../store/panel';
import {closeOverlay, launcher, openOverlay, runtime, toast} from '../store/store';
import {useTheme} from '../theme';
import type {AppInfo, HomeItem} from '../types';
import {AppIcon, FolderIcon, IconImage} from './AppIcon';
import {CustomWidgets, useShownWidgets, WIDGET_GAP} from './CustomWidgets';
import {Header} from './Header';
import {WidgetArea} from './WidgetArea';

type Rect = {x: number; y: number; w: number; h: number};
type Target = Slot | 'remove' | null;

function sameTarget(a: Target, b: Target) {
  if (a === b) {
    return true;
  }
  if (!a || !b || a === 'remove' || b === 'remove') {
    return false;
  }
  return a.area === b.area && a.index === b.index;
}

export function HomeScreen() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const {width, height} = useWindowDimensions();
  const settings = launcher.use(s => s.settings);
  const home = launcher.use(s => s.home);
  const dock = launcher.use(s => s.dock);
  const folders = launcher.use(s => s.folders);
  const hidden = launcher.use(s => s.hidden);
  const apps = runtime.use(s => s.apps);
  const bottomWidgets = useShownWidgets('bottom');
  const panelFrom = runtime.use(s => s.panel?.side ?? 'right');
  const appMap = useMemo(() => new Map(apps.map(a => [a.key, a])), [apps]);

  const cols = settings.homeColumns;
  const rows = settings.homeRows;
  const size = settings.iconSize;
  const hPad = 12;
  const cellW = (width - hPad * 2) / cols;
  const cellH = size + (settings.showLabels ? 40 : 18);
  const dockCount = settings.dockCount;

  // ------------------------------------------------------------ drag & drop
  const gridRef = useRef<React.ComponentRef<typeof View>>(null);
  const dockRef = useRef<React.ComponentRef<typeof View>>(null);
  const gridRect = useRef<Rect | null>(null);
  const dockRect = useRef<Rect | null>(null);
  const drag = useRef<{from: Slot; item: HomeItem; moved: boolean} | null>(null);
  const [dragging, setDragging] = useState<{from: Slot; item: HomeItem} | null>(null);
  const [hover, setHover] = useState<Target>(null);
  const hoverRef = useRef<Target>(null);
  const pos = useRef(new Animated.ValueXY()).current;

  const live = useRef({cols, rows, dockCount, size, settings, insetsTop: insets.top});
  live.current = {cols, rows, dockCount, size, settings, insetsTop: insets.top};

  const measure = () => {
    gridRef.current?.measureInWindow((x, y, w, h) => {
      gridRect.current = {x, y, w, h};
    });
    dockRef.current?.measureInWindow((x, y, w, h) => {
      dockRect.current = {x, y, w, h};
    });
  };

  const targetAt = (x: number, y: number): Target => {
    const L = live.current;
    if (y < L.insetsTop + 96) {
      return 'remove';
    }
    const g = gridRect.current;
    if (g && L.rows > 0 && x >= g.x && x < g.x + g.w && y >= g.y && y < g.y + g.h) {
      const c = Math.min(L.cols - 1, Math.floor(((x - g.x) / g.w) * L.cols));
      const r = Math.min(L.rows - 1, Math.floor(((y - g.y) / g.h) * L.rows));
      return {area: 'home', index: r * L.cols + c};
    }
    const d = dockRect.current;
    if (d && L.dockCount > 0 && x >= d.x && x < d.x + d.w && y >= d.y - 12 && y < d.y + d.h + 12) {
      return {area: 'dock', index: Math.min(L.dockCount - 1, Math.floor(((x - d.x) / d.w) * L.dockCount))};
    }
    return null;
  };

  const startDrag = (item: HomeItem, from: Slot, e: GestureResponderEvent) => {
    measure();
    native.haptic('long');
    const s = live.current.size;
    drag.current = {from, item, moved: false};
    pos.setValue({x: e.nativeEvent.pageX - s / 2, y: e.nativeEvent.pageY - s / 2 - 20});
    // Show the menu right away; it closes as soon as you start dragging.
    if (item.type === 'app') {
      openOverlay({type: 'appMenu', key: item.key, area: from.area, index: from.index});
    } else {
      openOverlay({type: 'folder', id: item.id});
    }
  };

  const onIconPressOut = () => {
    setTimeout(() => {
      const d = drag.current;
      if (d && !d.moved) {
        drag.current = null;
      }
    }, 0);
  };

  const finishDrag = (x: number, y: number) => {
    const d = drag.current;
    drag.current = null;
    setDragging(null);
    setHover(null);
    hoverRef.current = null;
    if (!d) {
      return;
    }
    const target = targetAt(x, y);
    if (target === 'remove') {
      native.haptic('confirm');
      if (d.from.area === 'dock' && d.item.type === 'app') {
        removeFromDock(d.item.key);
      } else if (d.item.type === 'app') {
        removeFromHome(d.item.key);
      } else {
        deleteFolder(d.item.id, false);
        toast('Folder removed. The apps are still in the app drawer.');
      }
    } else if (target) {
      dropItem(d.from, target);
    }
  };

  // --------------------------------------------------------------- gestures
  const gesture = useRef<{
    mode: null | 'up' | 'panel' | 'other';
    side: PanelSide;
    timer: ReturnType<typeof setTimeout> | null;
    menu: boolean;
    lastTap: number;
    /** The finger came down on the home screen itself, not on something that handed it over. */
    fromStart: boolean;
    /** This swipe already sent the drawer or the panel on its way. */
    opened: boolean;
  }>({
    mode: null,
    side: 'right',
    timer: null,
    menu: false,
    lastTap: 0,
    fromStart: false,
    opened: false,
  });

  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => {
          gesture.current.fromStart = true;
          return true;
        },
        onMoveShouldSetPanResponderCapture: (_e, g) => {
          const d = drag.current;
          if (d && Math.abs(g.dx) + Math.abs(g.dy) > 10) {
            if (!d.moved) {
              d.moved = true;
              closeOverlay();
              setDragging({from: d.from, item: d.item});
            }
            return true;
          }
          return false;
        },
        onMoveShouldSetPanResponder: (_e, g) => {
          const claim =
            !runtime.get().drawerOpen &&
            !runtime.get().panel?.open &&
            !runtime.get().overlays.length &&
            (Math.abs(g.dy) > 14 || Math.abs(g.dx) > 20);
          if (claim) {
            gesture.current.fromStart = false;
          }
          return claim;
        },
        onPanResponderTerminationRequest: () => !drag.current,
        onPanResponderGrant: () => {
          const gs = gesture.current;
          if (gs.timer) {
            clearTimeout(gs.timer);
            gs.timer = null;
          }
          gs.mode = null;
          gs.menu = false;
          gs.opened = false;
          // Long-press means holding still from the start, never a swipe that began elsewhere.
          if (!drag.current && gs.fromStart) {
            gs.timer = setTimeout(() => {
              gs.menu = true;
              native.haptic('long');
              openOverlay({type: 'homeMenu'});
            }, 520);
          }
        },
        onPanResponderMove: (e, g) => {
          const gs = gesture.current;
          if (drag.current) {
            const s = live.current.size;
            pos.setValue({x: e.nativeEvent.pageX - s / 2, y: e.nativeEvent.pageY - s / 2 - 20});
            const tg = targetAt(e.nativeEvent.pageX, e.nativeEvent.pageY);
            if (!sameTarget(tg, hoverRef.current)) {
              hoverRef.current = tg;
              setHover(tg);
              if (tg) {
                native.haptic('tick');
              }
            }
            return;
          }
          if (Math.abs(g.dx) + Math.abs(g.dy) > 10 && gs.timer) {
            clearTimeout(gs.timer);
            gs.timer = null;
          }
          if (gs.menu) {
            return;
          }
          if (!gs.mode && (Math.abs(g.dy) > 10 || Math.abs(g.dx) > 10)) {
            gs.mode = g.dy < 0 && Math.abs(g.dy) > Math.abs(g.dx) ? 'up' : 'other';
            const sideways = g.dx < 0 ? live.current.settings.gestures.swipeLeft : live.current.settings.gestures.swipeRight;
            if (Math.abs(g.dx) > Math.abs(g.dy) && sideways.type === 'panel') {
              // The panel comes in from the edge the finger moves away from.
              gs.mode = 'panel';
              gs.side = g.dx < 0 ? 'right' : 'left';
              preparePanel(gs.side);
            }
          }
          if (gs.mode === 'up') {
            // The drawer does not follow the finger: a short swipe opens it by itself.
            if (!gs.opened && g.dy < -10) {
              gs.opened = true;
              openDrawer();
            }
          } else if (gs.mode === 'panel') {
            // Same for the panel: no following the finger, it glides in on its own.
            if (!gs.opened && g.dx * (gs.side === 'right' ? -1 : 1) > 10) {
              gs.opened = true;
              openPanel(gs.side);
            }
          }
        },
        onPanResponderRelease: (e, g) => {
          const gs = gesture.current;
          if (gs.timer) {
            clearTimeout(gs.timer);
            gs.timer = null;
          }
          if (drag.current) {
            finishDrag(e.nativeEvent.pageX, e.nativeEvent.pageY);
            return;
          }
          if (gs.menu) {
            return;
          }
          const st = live.current.settings;
          if (gs.mode === 'up') {
            // A quick flick that was over before it travelled far.
            if (!gs.opened && g.dy < -12 && g.vy < -0.3) {
              openDrawer();
            }
          } else if (gs.mode === 'panel') {
            const dir = gs.side === 'right' ? -1 : 1;
            if (!gs.opened) {
              if (g.dx * dir > 12 && g.vx * dir > 0.3) {
                openPanel(gs.side);
              } else {
                closePanel();
              }
            }
          } else if (g.dy > 70 && Math.abs(g.dy) > Math.abs(g.dx)) {
            runGesture(st.gestures.swipeDown);
          } else if (Math.abs(g.dx) > 80 && Math.abs(g.dx) > Math.abs(g.dy)) {
            runGesture(g.dx < 0 ? st.gestures.swipeLeft : st.gestures.swipeRight, g.dx < 0 ? 'right' : 'left');
          } else if (Math.abs(g.dx) < 10 && Math.abs(g.dy) < 10) {
            const now = Date.now();
            if (now - gs.lastTap < 320) {
              gs.lastTap = 0;
              runGesture(st.gestures.doubleTap);
            } else {
              gs.lastTap = now;
            }
          }
        },
        onPanResponderTerminate: () => {
          const gs = gesture.current;
          if (gs.timer) {
            clearTimeout(gs.timer);
            gs.timer = null;
          }
          if (drag.current) {
            drag.current = null;
            setDragging(null);
            setHover(null);
          }
          if (gs.mode === 'panel' && !runtime.get().panel?.open) {
            closePanel();
          }
        },
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  // ----------------------------------------------------------------- render
  const homeStyle = {
    opacity: Animated.multiply(
      drawerProgress.interpolate({inputRange: [0, 0.4], outputRange: [1, 0], extrapolate: 'clamp'}),
      panelProgress.interpolate({inputRange: [0, 0.75], outputRange: [1, 0], extrapolate: 'clamp'}),
    ),
    transform: [
      {scale: drawerProgress.interpolate({inputRange: [0, 1], outputRange: [1, 0.92]})},
      {translateY: drawerProgress.interpolate({inputRange: [0, 1], outputRange: [0, -60]})},
      // Home drifts away behind the incoming widget panel.
      {translateX: panelProgress.interpolate({inputRange: [0, 1], outputRange: [0, panelFrom === 'right' ? -width * 0.32 : width * 0.32]})},
    ],
  };

  const visibleApp = (key: string): AppInfo | undefined => (hidden.includes(key) ? undefined : appMap.get(key));
  const isDragFrom = (sl: Slot) => dragging && dragging.from.area === sl.area && dragging.from.index === sl.index;
  const isHover = (sl: Slot) => hover && hover !== 'remove' && hover.area === sl.area && hover.index === sl.index;

  const renderHomeItem = (item: HomeItem | null, index: number) => {
    const slot: Slot = {area: 'home', index};
    const hl = isHover(slot);
    let content: React.ReactNode = null;
    if (item?.type === 'app') {
      const app = visibleApp(item.key);
      if (app) {
        content = (
          <AppIcon
            app={app}
            size={size}
            width={cellW}
            onHome
            showLabel={settings.showLabels}
            dim={!!isDragFrom(slot)}
            onPress={() => launch(app.key)}
            onLongPress={e => startDrag(item, slot, e)}
            onPressOut={onIconPressOut}
          />
        );
      }
    } else if (item?.type === 'folder') {
      const f = folders[item.id];
      if (f) {
        content = (
          <FolderIcon
            folder={f}
            apps={f.apps.map(k => appMap.get(k)).filter(Boolean) as AppInfo[]}
            size={size}
            width={cellW}
            showLabel={settings.showLabels}
            dim={!!isDragFrom(slot)}
            highlight={!!hl && dragging?.item.type === 'app'}
            onPress={() => {
              native.haptic('tap');
              openOverlay({type: 'folder', id: f.id});
            }}
            onLongPress={e => startDrag(item, slot, e)}
            onPressOut={onIconPressOut}
          />
        );
      }
    }
    return (
      <View key={index} style={[styles.cell, {width: cellW, height: cellH}]}>
        {dragging && hl ? <View style={[styles.cellHighlight, {width: size + 18, height: size + 18, borderColor: t.homeText}]} /> : null}
        {content}
      </View>
    );
  };

  const gridItems = home.slice(0, cols * rows);
  const rowsEls = [];
  for (let r = 0; r < rows; r++) {
    rowsEls.push(
      <View key={r} style={styles.gridRow}>
        {gridItems.slice(r * cols, r * cols + cols).map((it, c) => renderHomeItem(it, r * cols + c))}
      </View>,
    );
  }

  // Widgets above the dock sit in the empty rows at the bottom of the grid when they fit there.
  let emptyRows = 0;
  while (
    emptyRows < rows &&
    gridItems
      .slice((rows - emptyRows - 1) * cols, (rows - emptyRows) * cols)
      .every(it => !it || (it.type === 'app' ? !visibleApp(it.key) : !folders[it.id]))
  ) {
    emptyRows++;
  }
  // The last height is remembered, so nothing jumps while the last widget folds away.
  const shownHeight = bottomWidgets.reduce((sum, w) => sum + w.height + WIDGET_GAP, 0);
  const lastHeight = useRef(0);
  if (shownHeight > 0) {
    lastHeight.current = shownHeight;
  }
  const overGrid = lastHeight.current > 0 && lastHeight.current <= emptyRows * cellH;

  const dockSize = Math.min(size, 56);
  const dragItemApp = dragging?.item.type === 'app' ? appMap.get(dragging.item.key) : undefined;
  const dragFolder = dragging?.item.type === 'folder' ? folders[dragging.item.id] : undefined;

  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, {paddingTop: insets.top, paddingBottom: insets.bottom + 6}, homeStyle]}
      {...pan.panHandlers}>
      <Header />
      <CustomWidgets position="top" />
      <WidgetArea />
      <View style={styles.flex} />
      <View
        style={[styles.bottomWidgets, overGrid ? {marginBottom: -rows * cellH} : null, dragging ? styles.faded : null]}
        pointerEvents={dragging ? 'none' : 'box-none'}>
        <CustomWidgets position="bottom" />
      </View>
      <View ref={gridRef} onLayout={measure} style={{paddingHorizontal: hPad}} collapsable={false}>
        {rowsEls}
      </View>
      {dockCount > 0 ? (
        <View
          ref={dockRef}
          onLayout={measure}
          collapsable={false}
          style={[styles.dock, {backgroundColor: settings.glass ? t.dockBg : 'transparent', borderColor: t.panelBorder}]}>
          {dock.map((k, i) => {
            const app = k ? visibleApp(k) : undefined;
            const slot: Slot = {area: 'dock', index: i};
            return (
              <View key={i} style={[styles.dockCell, isHover(slot) && dragging ? {backgroundColor: 'rgba(255,255,255,0.16)'} : null]}>
                {app ? (
                  <AppIcon
                    app={app}
                    size={dockSize}
                    width={dockSize + 14}
                    showLabel={false}
                    dim={!!isDragFrom(slot)}
                    onPress={() => launch(app.key)}
                    onLongPress={e => startDrag({type: 'app', key: app.key}, slot, e)}
                    onPressOut={onIconPressOut}
                  />
                ) : (
                  <View style={{width: dockSize + 14, height: dockSize + 12}} />
                )}
              </View>
            );
          })}
        </View>
      ) : null}
      <View style={styles.hint} pointerEvents="none">
        <View style={[styles.hintBar, {backgroundColor: t.homeTextDim}]} />
      </View>

      {dragging ? (
        <View pointerEvents="none" style={[styles.removeZone, {top: insets.top + 18}]}>
          <View style={[styles.removePill, {backgroundColor: hover === 'remove' ? 'rgba(255,80,80,0.9)' : 'rgba(0,0,0,0.45)'}]}>
            <Text style={styles.removeText}>✕  Remove</Text>
          </View>
        </View>
      ) : null}
      {dragging ? (
        <Animated.View
          pointerEvents="none"
          style={[styles.floating, {transform: [...pos.getTranslateTransform(), {scale: 1.18}]}]}>
          {dragItemApp ? <IconImage app={dragItemApp} size={size} custom={launcher.get().customIcons[dragItemApp.key]} /> : null}
          {dragFolder ? (
            <FolderIcon folder={dragFolder} apps={dragFolder.apps.map(k => appMap.get(k)).filter(Boolean) as AppInfo[]} size={size} width={size} showLabel={false} />
          ) : null}
        </Animated.View>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  flex: {flex: 1},
  bottomWidgets: {zIndex: 2},
  faded: {opacity: 0},
  gridRow: {flexDirection: 'row'},
  cell: {alignItems: 'center', justifyContent: 'center'},
  cellHighlight: {position: 'absolute', borderRadius: 22, borderWidth: 2, opacity: 0.7},
  dock: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
    marginHorizontal: 14,
    marginTop: 8,
    paddingVertical: 6,
    borderRadius: 32,
    borderWidth: StyleSheet.hairlineWidth,
  },
  dockCell: {borderRadius: 20, alignItems: 'center'},
  hint: {alignItems: 'center', paddingTop: 10},
  hintBar: {width: 36, height: 4, borderRadius: 2, opacity: 0.5},
  removeZone: {position: 'absolute', left: 0, right: 0, alignItems: 'center'},
  removePill: {paddingHorizontal: 20, paddingVertical: 10, borderRadius: 22},
  removeText: {color: '#fff', fontSize: 15, fontWeight: '600'},
  floating: {position: 'absolute', left: 0, top: 0},
});
