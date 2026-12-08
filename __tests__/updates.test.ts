/**
 * Self-update flow with GitHub and Android's installer mocked.
 */
import {DeviceEventEmitter} from 'react-native';

jest.mock('../specs/NativeLancher', () => {
  const fns: Record<string, unknown> = {
    loadState: jest.fn(() => ''),
    saveState: jest.fn(),
    getBuildInfo: jest.fn(() =>
      JSON.stringify({versionName: '0.2.0', versionCode: 3, sha: 'abc1234', installedAt: 0, updatedAt: 0}),
    ),
    canInstallUpdates: jest.fn(() => true),
    openSystem: jest.fn(),
    downloadUpdate: jest.fn(() =>
      Promise.resolve(JSON.stringify({path: '/cache/update/Lancher.apk', versionName: '0.2.0', versionCode: 5})),
    ),
    installUpdate: jest.fn(() => Promise.resolve(true)),
    continueUpdate: jest.fn(() => false),
  };
  return {
    __esModule: true,
    fns,
    default: new Proxy(fns, {
      get: (target, key: string) => (key in target ? target[key] : () => Promise.resolve('')),
    }),
  };
});

const mockNative = jest.requireMock('../specs/NativeLancher').fns as Record<string, jest.Mock>;

import {launcher, runtime} from '../src/store/store';
import {checkForUpdate, installUpdate, listenForUpdates, startupUpdateCheck, VERSION_URL} from '../src/updates';

const remote = (versionCode: number, extra: Record<string, unknown> = {}) => ({
  versionCode,
  versionName: '0.2.0',
  sha: 'def5678',
  date: '2026-12-08T08:00:00Z',
  notes: 'Faster drawer\n- New icon',
  apk: 'https://github.com/shinigami63/Lancher-js/releases/download/latest/Lancher.apk',
  size: 19_000_000,
  sha256: 'ab'.repeat(32),
  ...extra,
});

function mockFetch(status: number, body: unknown) {
  globalThis.fetch = jest.fn(() =>
    Promise.resolve({ok: status >= 200 && status < 300, status, json: () => Promise.resolve(body)}),
  ) as unknown as typeof fetch;
}

let stop: () => void;

beforeAll(() => {
  stop = listenForUpdates();
});

afterAll(() => stop());

beforeEach(() => {
  jest.clearAllMocks();
  runtime.set({update: {phase: 'idle'}});
});

it('reads its own build number', () => {
  expect(runtime.get().build.versionCode).toBe(3);
});

it('finds a newer build on GitHub', async () => {
  mockFetch(200, remote(5));
  const st = await checkForUpdate(true);
  expect(globalThis.fetch).toHaveBeenCalledWith(VERSION_URL, expect.anything());
  expect(st.phase).toBe('available');
  expect(runtime.get().update.phase).toBe('available');
});

it('says up to date for the same build', async () => {
  mockFetch(200, remote(3));
  expect((await checkForUpdate(true)).phase).toBe('current');
});

it('explains a missing release', async () => {
  mockFetch(404, {});
  const st = await checkForUpdate(true);
  expect(st.phase).toBe('error');
  expect(st.phase === 'error' && st.message).toMatch(/No build is published/);
});

it('rejects an APK link outside the project', async () => {
  mockFetch(200, remote(9, {apk: 'https://evil.example.com/Lancher.apk'}));
  expect((await checkForUpdate(true)).phase).toBe('error');
});

it('stays quiet when an automatic check fails offline', async () => {
  globalThis.fetch = jest.fn(() => Promise.reject(new Error('Network request failed'))) as unknown as typeof fetch;
  expect((await checkForUpdate(false)).phase).toBe('idle');
});

it('asks for the install permission first', async () => {
  mockFetch(200, remote(5));
  await checkForUpdate(true);
  mockNative.canInstallUpdates.mockReturnValueOnce(false);
  await installUpdate();
  expect(runtime.get().update.phase).toBe('permission');
  expect(mockNative.openSystem).toHaveBeenCalledWith('installSources');
  expect(mockNative.downloadUpdate).not.toHaveBeenCalled();
});

it('downloads with the checksum, installs, and follows the installer', async () => {
  mockFetch(200, remote(5));
  await checkForUpdate(true);
  await installUpdate();
  expect(mockNative.downloadUpdate).toHaveBeenCalledWith(remote(5).apk, remote(5).sha256);
  expect(mockNative.installUpdate).toHaveBeenCalledWith('/cache/update/Lancher.apk');
  expect(runtime.get().update.phase).toBe('installing');

  DeviceEventEmitter.emit('updateStatus', JSON.stringify({state: 'confirm'}));
  expect(runtime.get().update.phase).toBe('confirm');

  DeviceEventEmitter.emit('updateStatus', JSON.stringify({state: 'cancelled'}));
  expect(runtime.get().update.phase).toBe('available');

  DeviceEventEmitter.emit('updateStatus', JSON.stringify({state: 'failed', message: 'signed differently'}));
  const st = runtime.get().update;
  expect(st.phase === 'error' && st.message).toBe('signed differently');
});

it('shows a download error and keeps the build to retry', async () => {
  mockFetch(200, remote(5));
  await checkForUpdate(true);
  mockNative.downloadUpdate.mockImplementationOnce(() => Promise.reject(new Error('The download was damaged')));
  await installUpdate();
  const st = runtime.get().update;
  expect(st.phase).toBe('error');
  expect(st.phase === 'error' && st.remote?.versionCode).toBe(5);
});

it('announces a finished update once, after restart', () => {
  launcher.set(s => ({settings: {...s.settings, updates: {...s.settings.updates, lastRunBuild: 2, autoCheck: false}}}));
  startupUpdateCheck();
  expect(runtime.get().toast?.text).toMatch(/updated to build 3/);
  expect(launcher.get().settings.updates.lastRunBuild).toBe(3);
});
