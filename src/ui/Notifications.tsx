import React, {useCallback, useEffect, useRef, useState} from 'react';
import {ActivityIndicator, AppState, Image, Pressable, StyleSheet, View} from 'react-native';
import {native, onNative} from '../native';
import {closeOverlay, launcher, toast} from '../store/store';
import {useTheme} from '../theme';
import type {AppInfo, AppNotification, AppNotifications} from '../types';
import {cardMessages, initials, otherActions, replyAction, showSenders, timeAgo, withSent} from '../utils/notifications';
import {Icon} from './Icon';
import {Field, Txt} from './kit';

const SHOW = 3;

function Avatar({n, size}: {n: AppNotification; size: number}) {
  const t = useTheme();
  if (n.avatar) {
    return <Image source={{uri: n.avatar}} style={{width: size, height: size, borderRadius: size / 2}} />;
  }
  return (
    <View style={[styles.letter, {width: size, height: size, borderRadius: size / 2, backgroundColor: t.accent}]}>
      <Txt size={size * 0.38} weight="strong" color={t.onAccent}>
        {initials(n.title)}
      </Txt>
    </View>
  );
}

function Card({
  app,
  n,
  replying,
  onReply,
  onSent,
  onGone,
}: {
  app: AppInfo;
  n: AppNotification;
  replying: boolean;
  onReply: (open: boolean) => void;
  onSent: (text: string) => void;
  onGone: () => void;
}) {
  const t = useTheme();
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const ra = replyAction(n);
  const others = otherActions(n);
  const msgs = cardMessages(n, replying ? 10 : 5);
  const senders = showSenders(n);

  const open = () => {
    native.haptic('tap');
    if (!native.openNotification(n.key)) {
      native.launchApp(app.key);
    }
    closeOverlay();
  };

  const send = async (text = draft) => {
    const msg = text.trim();
    if (!msg || !ra || sending) {
      return;
    }
    setSending(true);
    try {
      await native.notificationAction(n.key, ra.index, msg);
      native.haptic('confirm');
      setDraft('');
      onSent(msg);
    } catch (e) {
      toast(e instanceof Error && e.message ? e.message : 'Could not send the reply');
    } finally {
      setSending(false);
    }
  };

  const press = async (index: number, kind: string) => {
    native.haptic('tap');
    try {
      await native.notificationAction(n.key, index, null);
      if (kind === 'markRead' || kind === 'delete') {
        onGone();
      }
    } catch (e) {
      toast(e instanceof Error && e.message ? e.message : 'That did not work');
    }
  };

  const dismiss = () => {
    native.haptic('tick');
    native.dismissNotification(n.key);
    onGone();
  };

  return (
    <Pressable onPress={replying ? undefined : open} style={[styles.card, {backgroundColor: t.chip}]}>
      <View style={styles.cardHead}>
        <Avatar n={n} size={38} />
        <View style={styles.headText}>
          <Txt weight="strong" numberOfLines={1}>
            {n.title || app.label}
          </Txt>
          {n.subText ? (
            <Txt size={12} faint numberOfLines={1}>
              {n.subText}
            </Txt>
          ) : null}
        </View>
        <Txt size={12} faint style={styles.time}>
          {timeAgo(n.time)}
        </Txt>
        {n.clearable ? (
          <Pressable hitSlop={10} onPress={dismiss} style={styles.close}>
            <Txt size={14} faint>
              ✕
            </Txt>
          </Pressable>
        ) : null}
      </View>

      <View style={styles.msgs}>
        {msgs.map((m, i) => (
          <View
            key={i}
            style={[
              styles.bubble,
              m.me
                ? [styles.mine, {backgroundColor: t.accent}]
                : [styles.theirs, {backgroundColor: t.field}],
            ]}>
            {senders && !m.me && m.sender && m.sender !== msgs[i - 1]?.sender ? (
              <Txt size={12} weight="strong" color={t.accent} numberOfLines={1}>
                {m.sender}
              </Txt>
            ) : null}
            <Txt size={14.5} color={m.me ? t.onAccent : undefined} numberOfLines={replying ? 8 : 4}>
              {m.text}
            </Txt>
          </View>
        ))}
      </View>

      {replying && ra ? (
        <View>
          {ra.choices.length ? (
            <View style={styles.choices}>
              {ra.choices.map(c => (
                <Pressable key={c} onPress={() => send(c)} style={[styles.choice, {borderColor: t.accent}]}>
                  <Txt size={13.5}>{c}</Txt>
                </Pressable>
              ))}
            </View>
          ) : null}
          <View style={styles.replyRow}>
            <Field
              autoFocus
              multiline
              value={draft}
              onChangeText={setDraft}
              placeholder={`Reply to ${n.title || app.label}`}
              returnKeyType="send"
              submitBehavior="submit"
              onSubmitEditing={() => send()}
              style={styles.input}
            />
            <Pressable
              onPress={() => send()}
              disabled={!draft.trim() || sending}
              style={[styles.sendBtn, {backgroundColor: t.accent}, !draft.trim() && styles.faded]}>
              {sending ? <ActivityIndicator size="small" color={t.onAccent} /> : <Txt size={18} color={t.onAccent}>➤</Txt>}
            </Pressable>
          </View>
          <Pressable hitSlop={6} onPress={() => onReply(false)} style={styles.doneReply}>
            <Txt size={13} dim>
              Done
            </Txt>
          </Pressable>
        </View>
      ) : ra || others.length ? (
        <View style={styles.actions}>
          {ra ? (
            <Pressable onPress={() => onReply(true)} style={[styles.actionBtn, {backgroundColor: t.accent}]}>
              <Txt size={13.5} weight="strong" color={t.onAccent}>
                ↩ Reply
              </Txt>
            </Pressable>
          ) : null}
          {others.map(a => (
            <Pressable key={a.index} onPress={() => press(a.index, a.kind)} style={[styles.actionBtn, {backgroundColor: t.field}]}>
              <Txt size={13.5} numberOfLines={1}>
                {a.title}
              </Txt>
            </Pressable>
          ))}
        </View>
      ) : null}
    </Pressable>
  );
}

/**
 * The app's notifications at the top of its long-press menu: one card per chat, with its recent
 * messages, a reply box and the app's own buttons (like "Mark as read").
 */
export function AppNotificationsView({app, onReplying}: {app: AppInfo; onReplying?: (on: boolean) => void}) {
  const t = useTheme();
  const enabled = launcher.use(s => s.settings.menuNotifications);
  const [data, setData] = useState<AppNotifications | null>(null);
  const [replyKey, setReplyKey] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const [sent, setSent] = useState<Record<string, string[]>>({});
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(() => {
    native
      .getNotifications(app.pkg)
      .then(setData)
      .catch(() => setData({access: false, items: []}));
  }, [app.pkg]);

  const reloadSoon = useCallback(() => {
    if (timer.current) {
      clearTimeout(timer.current);
    }
    timer.current = setTimeout(load, 150);
  }, [load]);

  useEffect(() => {
    if (!enabled) {
      return;
    }
    load();
    const sub = onNative<{pkg: string}>('notifications', e => (e.pkg === app.pkg || e.pkg === '*') && reloadSoon());
    const st = AppState.addEventListener('change', s => s === 'active' && load());
    return () => {
      sub.remove();
      st.remove();
      if (timer.current) {
        clearTimeout(timer.current);
      }
    };
  }, [enabled, app.pkg, load, reloadSoon]);

  useEffect(() => {
    onReplying?.(replyKey !== null);
  }, [replyKey, onReplying]);

  if (!enabled || !data) {
    return null;
  }
  if (!data.access) {
    return (
      <Pressable onPress={() => native.openSystem('notificationAccess')} style={[styles.access, {backgroundColor: t.chip}]}>
        <Icon name="bell" size={20} />
        <View style={styles.headText}>
          <Txt weight="strong">See notifications and reply here</Txt>
          <Txt size={12.5} dim>
            Tap to give Lancher notification access
          </Txt>
        </View>
      </Pressable>
    );
  }

  // Your replies stay on the card until the app's own notification shows them.
  const items = data.items
    .filter(n => !replyKey || n.key === replyKey)
    .map(n => {
      const mine = (sent[n.key] ?? []).filter(txt => !n.messages.some(m => m.me && m.text === txt));
      return mine.reduce((acc, txt) => withSent(acc, txt), n);
    });
  if (!items.length) {
    return null;
  }
  const shown = all || replyKey ? items : items.slice(0, SHOW);
  const clearable = data.items.filter(n => n.clearable);

  const gone = (key: string) => {
    setData(d => (d ? {...d, items: d.items.filter(n => n.key !== key)} : d));
    if (replyKey === key) {
      setReplyKey(null);
    }
    reloadSoon();
  };

  return (
    <View style={styles.wrap}>
      {!replyKey ? (
        <View style={styles.titleRow}>
          <Txt size={13} weight="strong" color={t.accent} style={styles.title}>
            NOTIFICATIONS · {data.items.length}
          </Txt>
          {clearable.length > 1 ? (
            <Pressable
              hitSlop={8}
              onPress={() => {
                native.haptic('confirm');
                clearable.forEach(n => native.dismissNotification(n.key));
                setData(d => (d ? {...d, items: d.items.filter(n => !n.clearable)} : d));
              }}>
              <Txt size={13} dim>
                Clear all
              </Txt>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {shown.map(n => (
        <Card
          key={n.key}
          app={app}
          n={n}
          replying={replyKey === n.key}
          onReply={open => setReplyKey(open ? n.key : null)}
          onSent={text => {
            setSent(s => ({...s, [n.key]: [...(s[n.key] ?? []), text]}));
            reloadSoon();
          }}
          onGone={() => gone(n.key)}
        />
      ))}
      {!replyKey && items.length > shown.length ? (
        <Pressable onPress={() => setAll(true)} style={styles.more}>
          <Txt size={13.5} color={t.accent}>
            Show {items.length - shown.length} more
          </Txt>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {marginBottom: 12},
  titleRow: {flexDirection: 'row', alignItems: 'center', marginBottom: 8, paddingHorizontal: 6},
  title: {flex: 1, letterSpacing: 0.8},
  access: {flexDirection: 'row', alignItems: 'center', borderRadius: 18, padding: 14, marginBottom: 12},
  card: {borderRadius: 20, padding: 12, marginBottom: 8},
  cardHead: {flexDirection: 'row', alignItems: 'center'},
  headText: {flex: 1, marginLeft: 12},
  time: {marginLeft: 8},
  close: {marginLeft: 10, paddingHorizontal: 4},
  letter: {alignItems: 'center', justifyContent: 'center'},
  msgs: {marginTop: 10},
  bubble: {borderRadius: 16, paddingHorizontal: 12, paddingVertical: 7, marginTop: 4, maxWidth: '88%'},
  theirs: {alignSelf: 'flex-start', borderTopLeftRadius: 6},
  mine: {alignSelf: 'flex-end', borderTopRightRadius: 6},
  actions: {flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10},
  actionBtn: {borderRadius: 14, paddingHorizontal: 14, paddingVertical: 8, maxWidth: '60%'},
  choices: {flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10},
  choice: {borderWidth: 1, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 6},
  replyRow: {flexDirection: 'row', alignItems: 'flex-end', marginTop: 10},
  input: {flex: 1, maxHeight: 120, marginRight: 8},
  sendBtn: {width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center'},
  faded: {opacity: 0.45},
  doneReply: {alignSelf: 'flex-end', marginTop: 8, paddingHorizontal: 4},
  more: {alignItems: 'center', paddingVertical: 6},
});
