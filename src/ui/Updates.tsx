import React from 'react';
import {ActivityIndicator, Pressable, StyleSheet, View} from 'react-native';
import {native} from '../native';
import {launcher, runtime, updateSettings} from '../store/store';
import {useTheme} from '../theme';
import type {RemoteVersion} from '../types';
import {RELEASE_PAGE, checkForUpdate, continueUpdate, formatSize, installUpdate} from '../updates';
import {Button, Row, Section, ToggleRow, Txt} from './kit';

function when(iso: string): string {
  const d = new Date(iso);
  if (!iso || isNaN(d.getTime())) {
    return '';
  }
  return d.toLocaleDateString(undefined, {day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'});
}

function Notes({remote}: {remote: RemoteVersion}) {
  const lines = remote.notes
    .split('\n')
    .map(l => l.trim())
    .filter(Boolean)
    .slice(0, 8);
  if (!lines.length) {
    return null;
  }
  return (
    <View style={styles.notes}>
      {lines.map((l, i) => (
        <Txt key={i} dim size={13.5} style={styles.noteLine}>
          {l.startsWith('-') ? `•${l.slice(1)}` : l}
        </Txt>
      ))}
    </View>
  );
}

function Progress({done, total}: {done: number; total: number}) {
  const t = useTheme();
  const pct = total > 0 ? Math.min(1, done / total) : 0;
  return (
    <View style={styles.mt}>
      <View style={[styles.track, {backgroundColor: t.field}]}>
        <View style={[styles.fill, {backgroundColor: t.accent, width: `${Math.round(pct * 100)}%`}]} />
      </View>
      <Txt dim size={13} style={styles.mtSmall}>
        {total > 0 ? `${formatSize(done)} of ${formatSize(total)}` : formatSize(done)}
      </Txt>
    </View>
  );
}

/** The status card: what is installed, what GitHub has, and the one button that matters now. */
export function UpdateCard() {
  const t = useTheme();
  const build = runtime.use(s => s.build);
  const u = runtime.use(s => s.update);

  let body: React.ReactNode = null;
  switch (u.phase) {
    case 'idle':
      body = <Button title="Check for updates" onPress={() => checkForUpdate(true)} style={styles.mt} />;
      break;
    case 'checking':
      body = (
        <View style={[styles.row, styles.mt]}>
          <ActivityIndicator color={t.accent} />
          <Txt dim style={styles.ml}>
            Checking GitHub…
          </Txt>
        </View>
      );
      break;
    case 'current':
      body = (
        <>
          <Txt style={styles.mt}>✓ You have the newest build</Txt>
          <Button kind="ghost" title="Check again" onPress={() => checkForUpdate(true)} style={styles.mt} />
        </>
      );
      break;
    case 'available':
      body = (
        <>
          <Txt weight="strong" style={styles.mt}>
            New build {u.remote.versionCode} is ready
          </Txt>
          <Txt dim size={13}>
            {[u.remote.versionName && `Version ${u.remote.versionName}`, when(u.remote.date), formatSize(u.remote.size)]
              .filter(Boolean)
              .join(' · ')}
          </Txt>
          <Notes remote={u.remote} />
          <Button title="Download and install" onPress={installUpdate} style={styles.mt} />
        </>
      );
      break;
    case 'permission':
      body = (
        <>
          <Txt weight="strong" style={styles.mt}>
            One-time permission
          </Txt>
          <Txt dim size={13.5} style={styles.mtSmall}>
            Android needs to allow Lancher to install apps. In the screen that opened, turn on “Allow from
            this source”, then come back here. The update carries on by itself.
          </Txt>
          <View style={styles.buttons}>
            <Button kind="ghost" title="Open the setting" onPress={() => native.openSystem('installSources')} style={styles.flex} />
            <Button title="Continue" onPress={installUpdate} style={styles.flex} />
          </View>
        </>
      );
      break;
    case 'downloading':
      body = (
        <>
          <Txt style={styles.mt}>Downloading build {u.remote.versionCode}…</Txt>
          <Progress done={u.done} total={u.total} />
        </>
      );
      break;
    case 'installing':
      body = (
        <View style={[styles.row, styles.mt]}>
          <ActivityIndicator color={t.accent} />
          <Txt dim style={styles.ml}>
            Opening Android's installer…
          </Txt>
        </View>
      );
      break;
    case 'confirm':
      body = (
        <>
          <Txt style={styles.mt}>Tap “Update” in Android's install screen.</Txt>
          <Txt dim size={13} style={styles.mtSmall}>
            Lancher closes for a moment while it updates, then comes back.
          </Txt>
          <Button kind="ghost" title="Show the install screen again" onPress={continueUpdate} style={styles.mt} />
        </>
      );
      break;
    case 'error':
      body = (
        <>
          <Txt color="#ff6b6b" style={styles.mt}>
            {u.message}
          </Txt>
          <Button
            title="Try again"
            onPress={() => (u.remote ? installUpdate() : checkForUpdate(true))}
            style={styles.mt}
          />
        </>
      );
      break;
  }

  return (
    <View style={[styles.card, {backgroundColor: t.chip}]}>
      <Txt size={20} weight="strong">
        Lancher {build.versionName}
      </Txt>
      <Txt dim size={13}>
        Build {build.versionCode || '?'}
        {build.sha && build.sha !== 'local' ? ` · ${build.sha}` : build.sha === 'local' ? ' · built by hand' : ''}
      </Txt>
      {body}
    </View>
  );
}

export function UpdatesPage() {
  const autoCheck = launcher.use(s => s.settings.updates.autoCheck);
  return (
    <>
      <UpdateCard />
      <Section>
        <ToggleRow
          title="Check automatically"
          subtitle="When Lancher starts and every few hours. You always choose when to install."
          value={autoCheck}
          onChange={v => updateSettings({updates: {autoCheck: v}})}
        />
        <Row title="Release page on GitHub" subtitle="Download the APK by hand" onPress={() => native.openUrl(RELEASE_PAGE)} />
      </Section>
      <Txt faint size={12.5} style={styles.mt}>
        Updates come from the “latest” release of the Lancher-js repo on GitHub. Android only accepts an
        update signed with the same key as the installed app.
      </Txt>
    </>
  );
}

/** A small "update ready" strip for the top of Settings. */
export function UpdateBanner({onPress}: {onPress: () => void}) {
  const t = useTheme();
  const u = runtime.use(s => s.update);
  if (u.phase !== 'available' && u.phase !== 'confirm' && u.phase !== 'permission') {
    return null;
  }
  return (
    <Pressable onPress={onPress} style={[styles.banner, {backgroundColor: t.chipActive}]}>
      <Txt size={22}>⬆</Txt>
      <View style={[styles.flex, styles.ml]}>
        <Txt weight="strong">Update ready: build {u.remote.versionCode}</Txt>
        <Txt dim size={13}>Tap to install</Txt>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: {flex: 1},
  card: {borderRadius: 20, padding: 18, marginTop: 8},
  row: {flexDirection: 'row', alignItems: 'center'},
  ml: {marginLeft: 12},
  mt: {marginTop: 12},
  mtSmall: {marginTop: 6},
  buttons: {flexDirection: 'row', gap: 10, marginTop: 12},
  notes: {marginTop: 10},
  noteLine: {marginTop: 2},
  track: {height: 8, borderRadius: 4, overflow: 'hidden'},
  fill: {height: 8, borderRadius: 4},
  banner: {flexDirection: 'row', alignItems: 'center', borderRadius: 20, padding: 14, marginTop: 8},
});
