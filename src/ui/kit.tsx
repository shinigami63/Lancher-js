import React, {createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react';
import {
  Animated,
  Easing,
  Keyboard,
  PanResponder,
  Pressable,
  ScrollView,
  StyleProp,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TextInputProps,
  TextProps,
  View,
  ViewStyle,
} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {native} from '../native';
import {withAlpha} from '../utils/colors';
import {Glyph} from './Icon';
import {closeOverlay, runtime} from '../store/store';
import {useTheme} from '../theme';

export function Txt(props: TextProps & {dim?: boolean; faint?: boolean; size?: number; weight?: 'light' | 'normal' | 'strong'; color?: string}) {
  const t = useTheme();
  const {dim, faint, size = 15, weight = 'normal', color, style, ...rest} = props;
  return (
    <Text
      {...rest}
      style={[
        {
          color: color ?? (faint ? t.textFaint : dim ? t.textDim : t.text),
          fontSize: size,
          fontFamily: weight === 'strong' ? t.fontStrong : weight === 'light' ? t.fontLight : t.font,
        },
        style,
      ]}
    />
  );
}

/** True inside a menu or folder that has been closed and is on its way out. */
export const Leaving = createContext(false);
export const LEAVE_MS = 220;

/** 0 to 1 as an overlay arrives, and back to 0 as it leaves. */
export function useArrival(duration = 380) {
  const leaving = useContext(Leaving);
  const anim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(anim, {
      toValue: leaving ? 0 : 1,
      duration: leaving ? LEAVE_MS : duration,
      easing: leaving ? Easing.bezier(0.4, 0, 0.8, 0.6) : Easing.bezier(0.2, 0.75, 0.2, 1),
      useNativeDriver: true,
    }).start();
  }, [anim, leaving, duration]);
  return anim;
}

/**
 * How far the keyboard reaches up from the bottom of the screen (0 when closed). The window is
 * edge to edge, so Android never resizes it for the keyboard: a panel has to move itself.
 */
function useKeyboardLift() {
  const insets = useSafeAreaInsets();
  const [height, setHeight] = useState(() => Keyboard.metrics()?.height ?? 0);
  useEffect(() => {
    const on = Keyboard.addListener('keyboardDidShow', e => setHeight(e.endCoordinates.height));
    const off = Keyboard.addListener('keyboardDidHide', () => setHeight(0));
    return () => {
      on.remove();
      off.remove();
    };
  }, []);
  // The reported height leaves out the navigation bar under the keyboard.
  return height > 0 ? height + insets.bottom : 0;
}

/** Panel that slides up from the bottom (or fills the screen with `full`). */
export function Sheet({
  title,
  children,
  onClose = closeOverlay,
  full,
  scroll = true,
  right,
  onBack,
  contentStyle,
  toEnd,
  swipeDown,
  solid,
}: {
  title?: string;
  children: React.ReactNode;
  onClose?: () => void;
  full?: boolean;
  scroll?: boolean;
  right?: React.ReactNode;
  onBack?: () => void;
  contentStyle?: StyleProp<ViewStyle>;
  /** Keep the bottom of the content in view, where the reply box is. */
  toEnd?: boolean;
  /** A swipe down closes the panel (from anywhere while its content is at the top). */
  swipeDown?: boolean;
  /** No glass: for dense panels that open over the clock. */
  solid?: boolean;
}) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  // With widgets behind it the sheet is solid: a player or a bright panel would show through.
  const overWidgets = runtime.use(s => !!s.panel?.open || !!s.media);
  const anim = useArrival();
  const lift = useKeyboardLift();
  // The panel glides to its new place when the keyboard opens or closes.
  const glide = useRef(new Animated.Value(0)).current;
  const lastLift = useRef(lift);
  useLayoutEffect(() => {
    glide.setValue(lift - lastLift.current);
    lastLift.current = lift;
    Animated.timing(glide, {toValue: 0, duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: true}).start();
  }, [glide, lift]);
  const scroller = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const scrolled = useRef(0);
  const close = useRef(onClose);
  close.current = onClose;
  // The swipe only starts the motion; the panel finishes leaving on its own.
  const swipe = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponderCapture: (_e, g) => scrolled.current <= 0 && g.dy > 12 && g.dy > Math.abs(g.dx) * 2,
        onPanResponderGrant: () => close.current(),
        onPanResponderTerminationRequest: () => false,
      }),
    [],
  );
  const showEnd = () => {
    if (toEnd) {
      scroller.current?.scrollToEnd({animated: false});
    }
  };
  return (
    <View style={StyleSheet.absoluteFill}>
      <Animated.View style={[StyleSheet.absoluteFill, {backgroundColor: t.scrim, opacity: anim}]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
      </Animated.View>
      <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, {bottom: lift}]}>
        <Animated.View
          {...(swipeDown ? swipe.panHandlers : {})}
          style={[
            styles.sheet,
            {
              backgroundColor: solid || overWidgets ? withAlpha(t.panelStrong, 1) : t.panelStrong,
              borderColor: t.panelBorder,
              paddingBottom: lift ? 8 : insets.bottom + 8,
              opacity: anim,
              transform: [
                {translateY: Animated.add(anim.interpolate({inputRange: [0, 1], outputRange: [full ? 44 : 120, 0]}), glide)},
              ],
            },
            full ? {top: 0, paddingTop: insets.top + 4, borderTopLeftRadius: 0, borderTopRightRadius: 0} : {maxHeight: '88%'},
          ]}>
          {!full && <View style={[styles.grabber, {backgroundColor: t.textFaint}]} />}
          {(title || onBack || right) && (
            <View style={styles.header}>
              {onBack ? (
                <Pressable hitSlop={12} onPress={onBack} style={styles.headerBtn}>
                  <Txt size={22}>‹</Txt>
                </Pressable>
              ) : null}
              <Txt size={20} weight="strong" style={styles.headerTitle} numberOfLines={1}>
                {title}
              </Txt>
              {right}
              {full && !right ? (
                <Pressable hitSlop={12} onPress={onClose} style={styles.headerBtn}>
                  <Txt size={18} dim>
                    ✕
                  </Txt>
                </Pressable>
              ) : null}
            </View>
          )}
          {scroll ? (
            <ScrollView
              ref={scroller}
              onLayout={showEnd}
              onContentSizeChange={showEnd}
              onScroll={e => {
                scrolled.current = e.nativeEvent.contentOffset.y;
              }}
              scrollEventThrottle={16}
              contentContainerStyle={[styles.body, contentStyle]}
              keyboardShouldPersistTaps="handled">
              {children}
            </ScrollView>
          ) : (
            <View style={[styles.flexBody, contentStyle]}>{children}</View>
          )}
        </Animated.View>
      </View>
    </View>
  );
}

export function Section({title, children}: {title?: string; children: React.ReactNode}) {
  const t = useTheme();
  return (
    <View style={styles.section}>
      {title ? (
        <Txt size={13} weight="strong" color={t.accent} style={styles.sectionTitle}>
          {title.toUpperCase()}
        </Txt>
      ) : null}
      <View style={[styles.card, {backgroundColor: t.chip}]}>{children}</View>
    </View>
  );
}

export function Row({
  title,
  subtitle,
  left,
  right,
  onPress,
  onLongPress,
  danger,
}: {
  title: string;
  subtitle?: string;
  left?: React.ReactNode;
  right?: React.ReactNode;
  onPress?: () => void;
  onLongPress?: () => void;
  danger?: boolean;
}) {
  const t = useTheme();
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      disabled={!onPress && !onLongPress}
      android_ripple={{color: t.chip}}
      style={styles.row}>
      {left ? <View style={styles.rowLeft}>{left}</View> : null}
      <View style={styles.rowText}>
        <Txt size={15.5} color={danger ? '#ff6b6b' : undefined}>
          {title}
        </Txt>
        {subtitle ? (
          <Txt size={13} dim style={styles.rowSub}>
            {subtitle}
          </Txt>
        ) : null}
      </View>
      {right ?? (onPress ? <Txt faint size={20}>›</Txt> : null)}
    </Pressable>
  );
}

export function ToggleRow({
  title,
  subtitle,
  value,
  onChange,
}: {
  title: string;
  subtitle?: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  const t = useTheme();
  return (
    <Row
      title={title}
      subtitle={subtitle}
      onPress={() => onChange(!value)}
      right={
        <Switch
          value={value}
          onValueChange={onChange}
          trackColor={{true: t.accent, false: t.field}}
          thumbColor={value ? t.onAccent : t.dark ? '#cfd2da' : '#ffffff'}
        />
      }
    />
  );
}

export function Segmented<T extends string | number>({
  options,
  value,
  onChange,
}: {
  options: {label: string; value: T}[];
  value: T;
  onChange: (v: T) => void;
}) {
  const t = useTheme();
  return (
    <View style={[styles.segment, {backgroundColor: t.field}]}>
      {options.map(o => {
        const active = o.value === value;
        return (
          <Pressable
            key={String(o.value)}
            onPress={() => {
              native.haptic('tick');
              onChange(o.value);
            }}
            style={[styles.segmentItem, active && {backgroundColor: t.accent}]}>
            <Txt size={13.5} color={active ? t.onAccent : t.textDim} numberOfLines={1}>
              {o.label}
            </Txt>
          </Pressable>
        );
      })}
    </View>
  );
}

export function SegmentRow<T extends string | number>(props: {
  title: string;
  subtitle?: string;
  options: {label: string; value: T}[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <View style={styles.segmentRow}>
      <Txt size={15.5}>{props.title}</Txt>
      {props.subtitle ? (
        <Txt size={13} dim style={styles.rowSub}>
          {props.subtitle}
        </Txt>
      ) : null}
      <View style={styles.segmentWrap}>
        <Segmented options={props.options} value={props.value} onChange={props.onChange} />
      </View>
    </View>
  );
}

export function Stepper({
  title,
  value,
  min,
  max,
  step = 1,
  onChange,
  format,
}: {
  title: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
  format?: (v: number) => string;
}) {
  const t = useTheme();
  const btn = (d: number, label: string) => (
    <Pressable
      hitSlop={6}
      disabled={value + d < min || value + d > max}
      onPress={() => {
        native.haptic('tick');
        onChange(Math.min(max, Math.max(min, value + d)));
      }}
      style={[styles.stepBtn, {backgroundColor: t.field, opacity: value + d < min || value + d > max ? 0.35 : 1}]}>
      <Txt size={18}>{label}</Txt>
    </Pressable>
  );
  return (
    <Row
      title={title}
      right={
        <View style={styles.stepper}>
          {btn(-step, '−')}
          <Txt size={15} style={styles.stepValue}>
            {format ? format(value) : value}
          </Txt>
          {btn(step, '+')}
        </View>
      }
    />
  );
}

export function Button({
  title,
  onPress,
  kind = 'primary',
  style,
  disabled,
}: {
  title: string;
  onPress: () => void;
  kind?: 'primary' | 'ghost' | 'danger';
  style?: StyleProp<ViewStyle>;
  disabled?: boolean;
}) {
  const t = useTheme();
  const bg = kind === 'primary' ? t.accent : kind === 'danger' ? 'rgba(255,90,90,0.16)' : t.field;
  const fg = kind === 'primary' ? t.onAccent : kind === 'danger' ? '#ff6b6b' : t.text;
  return (
    <Pressable
      disabled={disabled}
      onPress={onPress}
      style={({pressed}) => [styles.button, {backgroundColor: bg, opacity: disabled ? 0.4 : pressed ? 0.8 : 1}, style]}>
      <Txt size={15} weight="strong" color={fg}>
        {title}
      </Txt>
    </Pressable>
  );
}

export function Chip({
  label,
  emoji,
  active,
  onPress,
  onLongPress,
  color,
  style,
}: {
  label: string;
  /** A category's sign, drawn before the label. */
  emoji?: string;
  active?: boolean;
  onPress?: () => void;
  onLongPress?: () => void;
  color?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const t = useTheme();
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      style={[
        styles.chip,
        {backgroundColor: active ? (color ? color + '44' : t.chipActive) : t.chip, borderColor: active ? color ?? t.accent : 'transparent'},
        style,
      ]}>
      {emoji ? <Glyph emoji={emoji} size={14} color={active ? t.text : t.textDim} style={label ? styles.chipIcon : undefined} /> : null}
      <Txt size={13.5} color={active ? t.text : t.textDim} numberOfLines={1}>
        {label}
      </Txt>
    </Pressable>
  );
}

export function Field(props: TextInputProps) {
  const t = useTheme();
  return (
    <TextInput
      placeholderTextColor={t.textFaint}
      selectionColor={t.accent}
      cursorColor={t.accent}
      {...props}
      style={[styles.field, {backgroundColor: t.field, color: t.text, fontFamily: t.font}, props.style]}
    />
  );
}

export function Swatches({
  colors,
  value,
  onChange,
  size = 34,
}: {
  colors: string[];
  value?: string;
  onChange: (c: string) => void;
  size?: number;
}) {
  const t = useTheme();
  return (
    <View style={styles.swatches}>
      {colors.map(c => (
        <Pressable
          key={c}
          onPress={() => {
            native.haptic('tick');
            onChange(c);
          }}
          style={[
            styles.swatch,
            {
              width: size,
              height: size,
              borderRadius: size / 2,
              backgroundColor: c,
              borderColor: value?.toLowerCase() === c.toLowerCase() ? t.text : t.panelBorder,
              borderWidth: value?.toLowerCase() === c.toLowerCase() ? 3 : 1,
            },
          ]}
        />
      ))}
    </View>
  );
}

export const styles = StyleSheet.create({
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  grabber: {width: 38, height: 4, borderRadius: 2, alignSelf: 'center', marginTop: 10, opacity: 0.6},
  header: {flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingTop: 14, paddingBottom: 6},
  headerTitle: {flex: 1},
  headerBtn: {paddingHorizontal: 6, paddingVertical: 2, marginRight: 6},
  body: {paddingHorizontal: 16, paddingBottom: 18, paddingTop: 6},
  flexBody: {flex: 1},
  section: {marginTop: 14},
  sectionTitle: {marginLeft: 6, marginBottom: 8, letterSpacing: 0.8},
  card: {borderRadius: 20, overflow: 'hidden'},
  row: {flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 13, minHeight: 54},
  rowLeft: {marginRight: 14},
  rowText: {flex: 1, paddingRight: 8},
  rowSub: {marginTop: 2},
  segment: {flexDirection: 'row', borderRadius: 14, padding: 3},
  segmentItem: {flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: 11, paddingHorizontal: 4},
  segmentRow: {paddingHorizontal: 16, paddingVertical: 12},
  segmentWrap: {marginTop: 10},
  stepper: {flexDirection: 'row', alignItems: 'center'},
  stepBtn: {width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center'},
  stepValue: {minWidth: 44, textAlign: 'center'},
  button: {borderRadius: 16, paddingVertical: 13, paddingHorizontal: 18, alignItems: 'center', justifyContent: 'center'},
  chipIcon: {marginRight: 6},
  chip: {flexDirection: 'row', alignItems: 'center', paddingHorizontal: 13, paddingVertical: 7, borderRadius: 18, marginRight: 8, borderWidth: 1.2},
  field: {borderRadius: 14, paddingHorizontal: 14, paddingVertical: 11, fontSize: 16},
  swatches: {flexDirection: 'row', flexWrap: 'wrap', gap: 10},
  swatch: {},
});
