# Lancher

A good-looking Android home screen (launcher) written in React Native, with small Kotlin modules
for the parts only Android can do. It also has a bridge so Claude can rearrange it for you from
the phone's shell.

- **Home:** clock (5 styles), greeting, date, weather, battery and next alarm, Android widgets, and
  a dock. Drag to move apps, drop one app on another to make a folder.
- **Drawer:** swipe up. Search by name, initials, **icon colour** or **category**. Search also
  does maths, contacts, phone settings and the web (`yt lofi`, `maps cafe`).
- **Categories:** Shopping, Social, Games and more, filled in automatically. Add, edit, delete
  and reorder them, and move apps in or out by hand.
- **Look:** Material You colours from your wallpaper, light, dark or AMOLED, glass panels, icon
  shapes and icon packs, fonts, grid size, gradient wallpapers.
- **Widget panel:** swipe sideways for a full screen of widgets, app widgets and your own, each
  half or full width and any height.
- **Widgets made by Claude:** ask for one in the chat and it appears on your home screen or panel.
  A **Now playing** media player and a **New apps** list of your latest installs are built in.
- **Notifications in the app menu:** long-press an app to see its notifications, one card per
  chat with the recent messages. Reply from there, mark as read, dismiss, or tap to open the chat.
- **Also:** hidden apps behind your fingerprint, rename apps, custom icons, app shortcuts,
  notification badges, gestures, backup and restore.

See [PLAN.md](PLAN.md) for the full feature list and status.

## Install

1. On your phone, open the **Releases** page of this repo and download `Lancher.apk` from the
   **latest** release (it is rebuilt on every push).
2. Open it and allow installing from your browser or file manager.
3. Set it as your home app, in any of these ways:
   - Open Lancher's Settings and tap **Set as home app** at the top. Android asks "Set Lancher
     as your default home app?"; tap **Set as default**.
   - Or press Home and pick **Lancher**, then **Always**.
   - Or, if neither asks you: Android Settings › Apps › Default apps › **Home app** › Lancher.
     Lancher's Settings has an *Open Android's Home app settings* button that goes straight there.

Optional, from Lancher's settings:

- **Gestures** (lock, notifications, recents, screenshot): turn on *Lancher gestures* in
  Accessibility.
- **Badges and notifications in the app menu:** allow notification access (Settings ›
  Notifications). Lancher reads notifications only to show them; nothing leaves the phone.
- **Contacts in search:** allow contacts.
- **Claude bridge:** see below.

## Updates

Lancher updates itself from this repo's **latest** release.

- Settings › **Updates** shows your version and build number. Tap **Check for updates**; if
  GitHub has a newer build, tap **Download and install**.
- The first time, Android asks to allow Lancher to install apps ("Allow from this source"). Turn
  it on and come back: the update carries on by itself. Then tap **Update** in Android's install
  screen. Later updates may install without that screen (Android 12 and newer).
- Lancher also checks by itself when it starts and every 6 hours (switch this off in
  Settings › Updates). It never installs without you tapping.
- The download is checked against the SHA-256 checksum in `version.json` before it is installed,
  and Android only accepts an update signed with the same key as the installed app.

How it works: every push builds an APK whose build number is the GitHub Actions run number. The
workflow publishes it as `Lancher.apk` in the `latest` release, next to `version.json`
(`versionCode`, `versionName`, `sha`, `notes`, `apk`, `size`, `sha256`). Lancher reads
`version.json` and compares `versionCode` with its own.

## Claude bridge

Turn it on in Settings › Claude bridge and share the setup message with Claude. Claude can then
run commands like these from the phone's shell:

```sh
am broadcast -p com.lancher -a com.lancher.COMMAND --es token TOKEN \
  --es cmd '{"cmd":"create_folder","name":"Shop","apps":["Amazon","SHEIN","Temu"]}'
```

Full command list: [docs/CLAUDE_BRIDGE.md](docs/CLAUDE_BRIDGE.md).

## Build

Needs Node 22+, JDK 17 or 21 and the Android SDK (platform 37).

```sh
npm ci
npm run typecheck && npm test
cd android && ./gradlew assembleRelease
# APK: android/app/build/outputs/apk/release/app-release.apk
```

GitHub Actions does the same on every push (`.github/workflows/android.yml`). The APK is
signed with the debug key in the repo, so updates install over each other.

A local build has build number 1 unless you set `LANCHER_BUILD`. Android refuses to install a
lower build over a higher one, so to install a hand-made build over a GitHub one, build with
`LANCHER_BUILD=<a higher number> ./gradlew assembleRelease`.

## Layout

| Path | What |
|---|---|
| `src/` | The launcher UI and logic (TypeScript) |
| `src/bridge.ts` | Claude bridge commands |
| `src/updates.ts` | Self-update from the GitHub release |
| `src/store/` | State: layout, settings, categories |
| `src/utils/` | Search, calculator, categories, colours, weather |
| `specs/` | Native module and widget view interfaces (codegen) |
| `src/widgetTemplates/` | Built-in HTML widgets (Now playing, New apps) |
| `android/app/src/main/java/com/lancher/` | Kotlin: apps and icons, wallpaper, widgets, badges, gestures, media, HTML widgets, bridge, updater |
| `tools/lancher.sh` | Send a bridge command from the phone shell |
