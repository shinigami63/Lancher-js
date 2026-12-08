# Lancher: build plan

An Android home screen launcher written in React Native (TypeScript), with small Kotlin
modules for the parts only Android can do. The style is Hybrid: a clock, widgets and
favourites on the home screen, and the full icon grid in the swipe-up drawer.
It's built to look good first: smooth animations, blurred glass panels and colours
taken from your wallpaper.

**Status:** every phase below is written and builds into an APK (version 0.3.1). Nothing has been
tried on a real phone yet, so each item is "built, needs testing". `[x]` means built.

---

## Tech stack

| Part | Choice | Why |
|---|---|---|
| App | React Native 0.88 + TypeScript (new architecture, Hermes) | The launcher is written in JS, as the repo name says |
| Animations | React Native `Animated` (native driver) + `PanResponder` | Smooth swipes with no extra native libraries to break the build |
| Storage | One JSON file written by the Kotlin module | Loads instantly at boot, no extra library |
| Native | Kotlin TurboModule + a Fabric view for widgets | Apps, icons, launching, wallpaper, widgets, badges, the Claude bridge |
| Build | GitHub Actions → APK | Install straight from your phone, no PC needed |
| Weather | Open-Meteo | Free, no API key |

---

## Phase 0: Setup
- [x] React Native project, TypeScript, lint, unit tests
- [x] Registered as a HOME app (Android offers it when you press Home)
- [x] GitHub Actions workflow that builds a signed APK on every push, with a "latest" release
- [x] Set as default: asks Android for the Home role, with a fallback to Android's Home app settings
- [x] Self-update: Settings › Updates checks the "latest" release, downloads the APK (checksum
      checked) and installs it through Android's installer; automatic check every 6 hours
- **Test:** install the APK, press Home, choose Lancher

## Phase 1: Core launcher
- [x] Native module: list installed apps, icons, launch, App info, uninstall
- [x] Live refresh when an app is installed, updated or removed
- [x] Home screen: clock, date and a favourites dock over the system wallpaper
- [x] Swipe-up drawer: A–Z icon grid with a letter bar, search bar, Enter opens the top result
- [x] Long-press menu: home, dock, folder, categories, rename, icon, hide, App info, uninstall
- [x] Settings screen
- [x] Layout and settings saved as one JSON "layout" model

## Phase 2: Look & feel
- [x] Themes: system, light, dark, AMOLED black, accent colour
- [x] Material You: colours taken from the wallpaper
- [x] Glass style for the drawer, folders and menus; wallpaper blur behind the drawer (Android 12+)
- [x] Layout options: grid columns/rows, dock size, drawer columns, icon size and shape, font, labels
- [x] Clock styles: big, stacked, minimal, analog, none; 12/24h; seconds
- [x] Weather under the clock (Open-Meteo, a city you pick)
- [x] Icon packs: detect installed packs and apply one to all apps

## Phase 3: Organisation
- [x] Folders: drag an app onto another to make one, name it, colour it, animated open
- [x] Hide apps, with an optional fingerprint/PIN lock for the hidden list
- [x] Rename any app; custom icon per app (a picture, or a letter/emoji on a colour)
- [x] Smart drawer: sort A–Z, by most used or by recently installed
- [x] Smart categories: Shopping, Social, Games and more, sorted automatically from Android's
      app category and each category's keywords. You (or Claude) can add, edit, delete and
      reorder categories, and move any app in or out by hand. A hand-picked choice always wins.
- [x] Find apps by icon colour: a colour row in the drawer, and colour words in search
      ("red", "blue shop")

## Phase 4: Search & gestures
- [x] Calculator in search (`12*7`, `15% of 80`, `sqrt(2)`)
- [x] Web search fallback plus shortcuts (`yt …`, `maps …`, `g …` and more)
- [x] Contacts search: call, message or WhatsApp from the results
- [x] Phone settings in search ("wifi", "bluetooth", "battery"…)
- [x] App shortcuts: the long-press actions apps offer (e.g. "New chat")
- [x] Gestures: double-tap, swipe down, swipe left, swipe right, each with a chosen action
      (lock, notifications, quick settings, recents, screenshot, an app…)
- [ ] Two-finger gestures (left out for now)

## Phase 5: Claude control bridge ⭐
Lets Claude (through your phone connector's shell) read and change the launcher.
- [x] Off by default; a switch in Settings turns it on and makes a secret token
- [x] Commands are sent as Android broadcasts from the shell, and the reply comes back in the
      same command's output:
      `am broadcast -p com.lancher -a com.lancher.COMMAND --es token … --es cmd '<json>'`
- [x] About 40 commands: state, apps, home and dock, folders, categories, settings, wallpaper
      (picture or gradient), icons, backup. Full list in [docs/CLAUDE_BRIDGE.md](docs/CLAUDE_BRIDGE.md)
- [x] The launcher updates live when a command arrives, with a short "Claude: …" note
- [x] `tools/lancher.sh` helper for the phone shell

## Phase 6: Extras
- [x] Backup & restore: layout and settings to a file in Downloads (same format as `export_layout`)
- [x] Notification badges: dots or counts on icons (needs notification access)
- [x] Notifications in the long-press menu: one card per chat with its recent messages (group
      chats show who said what), reply from the menu through the app's own reply box, the app's
      buttons ("Mark as read"), dismiss, clear all, tap to open the chat
- [x] Widgets: add real Android widgets under the clock, resize, reorder, swipe between them
- [x] Widget panel: a full screen of widgets, swipe sideways, half or full width, any height
- [x] Custom HTML widgets made by Claude over the bridge, with a built-in Now playing media player

## Smart extras added along the way
- Suggested apps at the top of the drawer, based on what you open at this time of day
- Fuzzy and initials search ("whtsp", "yt")
- A dot on newly installed apps
- Haptic feedback on taps, long-presses and drops
- Greeting, battery and next alarm under the clock
- Gradient wallpaper maker (10 presets)
- Home button: closes whatever is open and returns to the home screen
- Drag an app to the top of the screen to remove it from home

---

## Not in scope (for now)
- Screen time / focus mode
- Multiple swipeable home pages

## How we work
1. I build and push to the `ccr-2aae7998-v8ix26` branch.
2. GitHub builds the APK and puts it in the "latest" release; you install it and try it.
3. You say what to fix or change.
