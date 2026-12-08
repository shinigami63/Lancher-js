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
- **Also:** hidden apps behind your fingerprint, rename apps, custom icons, app shortcuts,
  notification badges, gestures, backup and restore.

See [PLAN.md](PLAN.md) for the full feature list and status.

## Install

1. On your phone, open the **Releases** page of this repo and download the `.apk` from the
   **latest** release (it is rebuilt on every push).
2. Open it and allow installing from your browser or file manager.
3. Press Home and pick **Lancher**, then **Always**. Or open Lancher's Settings and tap
   *Set as home app* at the top.

Optional, from Lancher's settings:

- **Gestures** (lock, notifications, recents, screenshot): turn on *Lancher gestures* in
  Accessibility.
- **Badges:** allow notification access.
- **Contacts in search:** allow contacts.
- **Claude bridge:** see below.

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

## Layout

| Path | What |
|---|---|
| `src/` | The launcher UI and logic (TypeScript) |
| `src/bridge.ts` | Claude bridge commands |
| `src/store/` | State: layout, settings, categories |
| `src/utils/` | Search, calculator, categories, colours, weather |
| `specs/` | Native module and widget view interfaces (codegen) |
| `android/app/src/main/java/com/lancher/` | Kotlin: apps and icons, wallpaper, widgets, badges, gestures, bridge |
| `tools/lancher.sh` | Send a bridge command from the phone shell |
