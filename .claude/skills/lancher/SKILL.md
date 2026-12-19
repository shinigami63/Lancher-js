---
name: lancher
description: Use and control Lancher, the user's own Android home-screen launcher (package com.lancher, repo shinigami63/Lancher-js). Covers every feature (home screen, dock, drawer, search, categories, icon-colour search, folders, hidden apps, notifications with reply in the long-press menu, widgets, custom widgets Claude makes, the widget panel, the Now playing media player, gestures, themes, wallpapers, backup, self-update, setting it as the default launcher) and the Claude bridge, which lets Claude read and rearrange the launcher from the phone's shell with `am broadcast`. Use this skill whenever the user mentions Lancher, "my launcher" or their home screen; wants apps, folders, the dock, categories, icons, the theme or the wallpaper on their phone arranged or changed; wants a widget made or changed; asks how to do something in Lancher; pastes a "Lancher bridge for Claude" setup message or token; or asks about updating Lancher or making it the default home app, even if they don't name Lancher.
---

# Lancher

Lancher is the user's own Android launcher (home screen app), written in React Native with
Kotlin parts. Package name `com.lancher`. Source: https://github.com/shinigami63/Lancher-js.
It is installed from that repo's GitHub releases and updates itself from them.

There are two kinds of request, and they need different things:

1. **"How do I…?"**: the user wants to do something themselves. Answer with exact taps, using
   the names on Lancher's screens. Read `references/features.md`, which describes every screen
   and feature. Keep the answer short and step by step: they are usually holding the phone.
2. **"Do it for me"**: rearrange apps, make folders, sort categories, change the look, make or
   change widgets and so on. Use the Claude bridge (below). The full command reference is in
   `references/bridge.md`; **read `references/widgets.md` before writing a widget.**

When both would work, for example "put my shopping apps in a folder", doing it through the
bridge is nicer, if you can run shell commands on the phone. If you can't, give the steps.

## The Claude bridge

Lancher listens for commands on a local address on the phone (127.0.0.1:47615) and replies in the
same call; Android broadcasts still work as a fallback. Anything that can run a shell command on
the phone works: the Phone connector's shell or Shizuku tool,
Termux, or `adb shell` from a computer.

### Before the first command

- **The bridge must be on** and you need its **token**. Don't ask the user for it: Lancher keeps it
  in a file on the phone. Look there first. In the Phone connector's Termux shell:
  `cat ~/.lancher/bridge.env` (it holds `LANCHER_URL` and `LANCHER_TOKEN`). If that file isn't
  there, through Shizuku: `rish -c 'cat /sdcard/Android/data/com.lancher/files/bridge.env' </dev/null`.
  Only if neither exists, ask the user to open Lancher › Settings › Claude bridge, switch it on and
  tap **Connect automatically** (or, if that can't work, **Share setup message** and paste it).
- The token is a password for the launcher. Use it in commands, but don't save it to memory or
  notes, and don't repeat it back in your replies more than needed: read it from the phone each
  time you need it. If it might have leaked, the user taps **New token** on the same page.
- Lancher must be running. After a reboot, the user presses Home once.

### Sending a command

In Termux (the Phone connector), the helper Lancher writes does it all and prints only the JSON:

```sh
~/.lancher/lancher get_state
~/.lancher/lancher '{"cmd":"list_apps","filter":"wa"}'
```

Without it, or from another shell, post the command to the local endpoint (no 9 second limit):

```sh
. ~/.lancher/bridge.env
printf '%s' '{"cmd":"get_state"}' | curl -s -H "X-Lancher-Token: $LANCHER_TOKEN" --data-binary @- "$LANCHER_URL/cmd"
```

`curl -s "$LANCHER_URL/ping"` answers without a token, to check that the endpoint is up. If it
can't be reached (an older build, or no token file), fall back to a broadcast:

```sh
am broadcast -p com.lancher -a com.lancher.COMMAND --es token "TOKEN" --es cmd '{"cmd":"get_state"}'
```

The answer is the JSON inside `data="…"` on the last line:

```
Broadcast completed: result=1, data="{"ok":true,…}"
```

- `"ok":true` means it worked. On failure you get `{"ok":false,"error":"…"}` with a reason
  written for people; read it and act on it.
- Quoting JSON through a tool's shell is error-prone. With the endpoint, pipe the JSON in with
  `printf '%s'` as above (or write it to a file and use `--data-binary @file`). With a broadcast,
  for anything with spaces, quotes, emoji or non-English text, send it base64-encoded as `cmd64`
  instead of `cmd`:

  ```sh
  CMD=$(printf '%s' '{"cmd":"create_folder","name":"Shop","apps":["Amazon","SHEIN","Temu"]}' | base64 -w0)
  am broadcast -p com.lancher -a com.lancher.COMMAND --es token "TOKEN" --es cmd64 "$CMD"
  ```

- **From the Phone connector (Termux)**, `am` often prints no answer. Send it through Shizuku
  instead, with input closed so it doesn't hang:

  ```sh
  C=$(printf '%s' '{"cmd":"get_state"}' | base64 -w0)
  rish -c "am broadcast -p com.lancher -a com.lancher.COMMAND --es token TOKEN --es cmd64 $C" </dev/null
  ```

  If the call still sits there, press Ctrl-C (the connector's interrupt tool) to flush the output.
- If `am` fails with a permission error about users ("asks to run as user -2" or
  INTERACT_ACROSS_USERS), add `--user 0` after `broadcast`. If it still fails, run it through
  Shizuku (shell identity) or adb.
- The endpoint answers within 30 seconds; a broadcast only gets about 9. A big `get_state` or
  `list_apps` can print a lot; it is fine to filter `list_apps` with `filter`, `category` or `color`.
- `{"cmd":"help"}` lists every command the installed version knows. If a command in this skill
  comes back as unknown, the phone has an older build: check `help`, or suggest updating
  (Settings › Updates).

### How to work

- **Look before you change.** Start with `get_state` (layout, settings, folders, categories,
  hidden apps, widgets, version) and `list_apps` (names, packages, keys, icon colours,
  categories). Refer to apps by the names they return.
- **Apps** can be named loosely (`"whats"` finds WhatsApp), by package (`com.whatsapp`) or by
  `key`. If two apps match a loose name, use the package. Folders and categories go by name.
- **Home cells** are numbered row by row from 0: `index = row * homeColumns + col`.
- **Keep what the user didn't ask to change.** `set_home` replaces the whole grid and `set_dock`
  the whole dock, so build the new list from `get_state` and change only what was asked.
  `reset_home`, `delete_category`, `delete_folder` and `import_layout` undo the user's own
  arrangement. Say what will change and get a yes before running those, unless the user already
  asked for exactly that. Lancher saves a safety copy first (the answer names it in `backup`, and
  `restore_backup` puts it back), but still ask.
- **One call per idea.** Make a folder with all its apps in one `create_folder` call, not
  one app at a time; set several settings in one `set_settings` patch.
- **Check, then report.** After changing things, read `get_state` again and tell the user
  in plain words what is now where ("Shop folder with Amazon, SHEIN and Temu, top row,
  second cell"). Every change also shows a short "Claude: …" note on the phone.
- **Never `am force-stop com.lancher`.** Android then turns off Lancher's gestures
  (accessibility) switch, which only the user can turn back on. Updating with `pm install -r`
  keeps it on.
- Lancher never uninstalls apps and the bridge cannot. "Remove" means off the home screen or
  dock; the app stays in the drawer.

### Common jobs

| The user wants | Commands |
|---|---|
| A folder of apps of one kind | `list_apps {category:"Shopping"}`, then `create_folder {name, apps:[…], index?}` |
| Apps with a red / blue … icon | `list_apps {color:"red"}` |
| Different dock apps | `get_state`, then `set_dock {apps:[…]}` (dock size is `dockCount`) |
| An app on the home screen | `pin {app, where:"home", index?}`; off it: `unpin {app}` |
| Move or swap two things | `move {from:{area:"home",index:3}, to:{area:"dock",index:0}}` |
| Tidy the home screen | `get_state`, plan the grid, show the plan, then `set_home {items:[…]}` |
| Their own groups in the drawer | `create_category {name, emoji, color, keywords}`, then `assign_category {apps, category}` |
| A new look | `set_settings {patch:{theme:"amoled", iconShape:"circle", accent:"wallpaper", clockStyle:"analog"}}` |
| A wallpaper | `set_wallpaper {url, target:"both"}` (fitted to the screen; for a file on the phone see `references/bridge.md`) or `set_wallpaper_gradient {colors:[…], angle}` |
| Hide or rename apps | `hide {apps:[…]}`, `rename_app {app, name}` (`name:null` restores) |
| A custom icon | `set_icon {app, url}` or `set_icon {app, text:"🎧", bg:"#111827"}`; undo: `reset_icon` |
| A new widget | read `references/widgets.md`, then `create_widget {name, html, position}` |
| Change a widget | `get_widget`, then `update_widget {widget, edits:[…]}` |
| Resize or move a widget | `update_widget {widget, height, width, position, index}` |
| Gestures | `set_settings {patch:{gestures:{doubleTap:{type:"lock"}, swipeLeft:{type:"app", app:"<key>"}}}}` |
| A backup before big changes | `export_layout`; restore with `import_layout {state}`. Lancher also saves a safety copy by itself before `reset_home`, `delete_folder`, `delete_category`, `import_layout`, `set_home` and `set_dock`; see them with `list_backups` and put one back with `restore_backup {name?}` (newest by default) |
| Is there an update? | `check_update`; `install_update` (the user still taps Update on the phone) |

Settings keys and values, gesture types, colour names and more examples are in
`references/bridge.md`.

### What needs the user's own hands

The bridge deliberately can't do these. Tell the user the taps (see `references/features.md`):

- Turning the bridge on or off, changing its token, or tapping **Connect automatically** (once, so
  the token file is on the phone for you to read).
- Adding an Android app widget (Android shows its own picker): widget panel › ＋, or
  long-press empty home › Widgets. Moving, resizing and removing work through the bridge, and
  Claude can create its own custom widgets without any taps.
- Permissions: notification access (badges and notifications in the app menu), the "Lancher
  gestures" accessibility switch (lock, recents, screenshot…), contacts (search), photos (for
  `set_wallpaper`/`set_icon` with a `path`), "Install unknown apps" (updates).
- Making Lancher the default home app, and confirming Android's update screen.
- Reading or replying to notifications. The bridge does not expose them, to keep messages
  private; the user does this from the app's long-press menu.

## Troubleshooting

| What you see | What it means / what to do |
|---|---|
| `Claude bridge is off…` | Ask the user to switch it on: Settings › Claude bridge |
| `Wrong or missing token.` | The token changed: read the token file again (Lancher rewrites it); if that fails, ask the user to tap Connect automatically |
| `curl: (7)`, connection refused on 127.0.0.1:47615 | Lancher isn't running (press Home once), the bridge is off, or the build is older than 0.12: use the broadcast fallback |
| `Lancher is not running…` | Ask them to press Home once, then retry |
| `Timed out waiting for the launcher…` | Lancher is busy or was closed; press Home, retry once |
| No `data=` in the output, `result=0` | Lancher is not installed, or the package/action is misspelt |
| Permission denial from `am` | Add `--user 0`, or run through Shizuku / adb |
| `No app matches "…"` | Run `list_apps {filter:"…"}` and use the package name |
| `am` prints nothing in Termux | Run it through Shizuku with `rish` (see Sending a command) |
| A command is unknown | Older build on the phone: run `help`, or update via Settings › Updates |

## Updating Lancher and setting it as default

- **Update:** Settings › Updates › Check for updates › Download and install. The first time,
  Android asks to allow installs from Lancher ("Allow from this source"); after that it carries
  on by itself. Builds come from the repo's `latest` release (`Lancher.apk` + `version.json`).
  Lancher also checks on its own every 6 hours and shows "Update ready" in Settings.
- **Make it the home app:** Settings › Set as home app (top banner) › Set as default. If no
  dialog appears: Android Settings › Apps › Default apps › Home app › Lancher; Lancher's
  Settings › About has a button that opens that page.
- If an update fails with "signed differently", the installed copy came from a different build
  key: the user must uninstall Lancher once and install `Lancher.apk` from the release page.
  Suggest a backup first (Settings › Backup & restore), because uninstalling clears the layout.
