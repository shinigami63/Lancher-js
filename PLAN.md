# Lancher: build plan

An Android home screen launcher written in React Native (TypeScript), with small Kotlin
modules for the parts only Android can do. The style is Hybrid: a clock, widgets and
favourites on the home screen, and the full icon grid in the swipe-up drawer.
It's built to look good first: smooth animations, blurred glass panels and colours
taken from your wallpaper.

Every phase ends with an APK built by GitHub Actions, which you install and test on
your phone before the next phase starts.

---

## Tech stack

| Part | Choice | Why |
|---|---|---|
| App | React Native + TypeScript | The launcher is written in JS, as the repo name says |
| Animations | Reanimated + Gesture Handler | 60/120 fps swipes, drawer and folder animations |
| Storage | MMKV | Instant load of layout and settings at boot |
| Native | Kotlin modules | Apps, icons, launching, wallpaper, widgets, badges, the Claude bridge |
| Build | GitHub Actions → APK | Install straight from your phone, no PC needed |
| Weather | Open-Meteo | Free, no API key |

---

## Phase 0: Setup
- [ ] React Native project, TypeScript, lint
- [ ] Registered as a HOME app (Android offers it when you press Home)
- [ ] GitHub Actions workflow that builds a signed APK on every push
- **Test:** install the APK, press Home, choose Lancher

## Phase 1: Core launcher
- [ ] Native module: list installed apps, icons, launch, App info, uninstall
- [ ] Live refresh when an app is installed, updated or removed
- [ ] Home screen: clock, date and a favourites dock over the system wallpaper
- [ ] Swipe-up drawer: A–Z icon grid, search bar, Enter opens the top result
- [ ] Long-press menu: favourite/unfavourite, App info, uninstall
- [ ] Settings screen (the base for every later option)
- [ ] Layout and settings saved in MMKV, as one JSON "layout" model (later phases build on it)

## Phase 2: Look & feel
- [ ] Themes: light, dark, AMOLED black, accent colour
- [ ] Material You: colours taken from the wallpaper
- [ ] Glass/blur style for the drawer, folders and menus
- [ ] Layout options: grid columns/rows, icon size, font, labels on or off
- [ ] Clock styles: digital, analog, 12/24h, date format
- [ ] Weather under the clock (Open-Meteo, location or a city you pick)
- [ ] Icon packs: detect installed packs and apply one to all apps

## Phase 3: Organisation
- [ ] Folders: drag an app onto another to make one, name it, animated open
- [ ] Hide apps, with an optional fingerprint/PIN lock for the hidden list
- [ ] Rename any app; custom icon per app (from an icon pack or an image)
- [ ] Smart drawer: sort A–Z, by most used or by recently installed
- [ ] Smart categories: auto tabs in the drawer (Social, Games, Media, Tools…) using
      Android's app categories plus your own overrides

## Phase 4: Search & gestures
- [ ] Calculator in search (`12*7`, `15% of 80`)
- [ ] Web search fallback plus shortcuts (`yt …`, `maps …`, `g …`)
- [ ] Contacts search: call, message or WhatsApp from the results
- [ ] App shortcuts: the long-press actions apps offer (e.g. "New chat")
- [ ] Gestures: double-tap to lock, swipe down for notifications,
      swipe left/right and two-finger gestures, each with a chosen action

## Phase 5: Claude control bridge ⭐
Lets Claude (through your phone connector's shell) read and change the launcher.
- [ ] Off by default; a switch in Settings turns it on and shows a secret token
- [ ] Commands are sent as Android broadcasts from the shell, and the reply comes back in the
      same command's output:
      `am broadcast -a com.lancher.COMMAND --es token … --es cmd '<json>'`
- [ ] Commands:
  - `get_state`: the full layout, the app list and settings as JSON
  - `create_folder`, `rename_folder`, `move_app`, `pin`, `unpin`, `hide`, `rename_app`
  - `set_wallpaper` (from an image file on the phone or a URL)
  - `set_theme`, `set_layout` (grid, icons, clock, fonts…)
  - `import_layout` / `export_layout` (a whole layout at once)
- [ ] The launcher updates live when a command arrives
- [ ] A short command guide in the repo so any Claude session knows how to use it

## Phase 6: Extras
- [ ] Backup & restore: layout and settings to a file (shares the format of `export_layout`)
- [ ] Notification badges: dots or counts on icons (needs notification access)
- [ ] Widgets: add real Android widgets (weather, music, calendar) to the home screen,
      resize and move them (hardest part, so it comes last)

---

## Not in scope (for now)
- Screen time / focus mode
- Multiple swipeable home pages (could come with widgets in Phase 6 if needed)

## How we work
1. I build one phase and push it to the `ccr-2aae7998-v8ix26` branch.
2. GitHub builds the APK; you install it and try it.
3. You say what to fix or change, then we move to the next phase.
