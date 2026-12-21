# Claude bridge

Lancher can be driven by Claude from the phone's own shell (the Phone connector, Termux, adb or
Shizuku). Claude sends JSON commands as Android broadcasts and Lancher answers in the same call.
With it Claude can read your layout, build folders, sort apps into categories, change the theme,
grid and gestures, set wallpapers and icons, and make its own widgets.

## Turn it on

1. Open Lancher › Settings › **Claude bridge** and switch it on. A random token is made for you.
2. Tap **Connect automatically**. Lancher puts the address and token on your phone, in two places
   only Claude's shell can reach, so nobody has to paste them into a chat:
   - Termux: `~/.lancher/bridge.env` and `bridge.json`, plus a `lancher` helper script. Needs Termux
     installed with `allow-external-apps = true`; Android asks once whether Lancher may run Termux
     commands.
   - Lancher's own folder, `Android/data/com.lancher/files/bridge.env`, which Shizuku or adb can read.
   After the first time Lancher keeps these files up to date by itself (a new token rewrites them,
   switching the bridge off removes them).
3. Optional: tap **Allow images from your phone** so Claude can use your photos as wallpapers and
   icons.

**Share setup message** still works as a fallback: it holds the token and an example command.
**New token** makes old ones stop working at once.

## Sending a command

Lancher listens on `127.0.0.1:47615` (the phone itself, nothing else can reach it). Post the
command as the body, with the token in a header:

```sh
curl -s -H "X-Lancher-Token: $LANCHER_TOKEN" --data-binary '{"cmd":"get_state"}' http://127.0.0.1:47615/cmd
```

The body of the answer is the JSON result, with no `data="..."` wrapper and a 30 second limit.

- `ok` is `true` on success. On failure you get `{"ok":false,"error":"…"}` with the reason.
- `GET /ping` answers without a token, to check that the endpoint is up.
- Lancher must be running (press Home once after a reboot).
- Requests from a browser, or to any host name other than `127.0.0.1` or `localhost`, are refused.
- In Termux, the helper does it all: `~/.lancher/lancher get_state`, or
  `~/.lancher/lancher '{"cmd":"list_apps","filter":"wa"}'`.
- `tools/lancher.sh` does the same from any shell (it reads the token from the files above) and
  falls back to a broadcast.

### Broadcast (fallback)

```sh
am broadcast -p com.lancher -a com.lancher.COMMAND \
  --es token "$TOKEN" \
  --es cmd '{"cmd":"get_state"}'
```

The answer is the `data="…"` part of the output. Android gives a broadcast about 9 seconds, and in
Termux `am` often prints nothing (run it through Shizuku then). If quoting gets awkward, send the
JSON base64-encoded as `cmd64` instead of `cmd`.

Commands that change something show a short "Claude: …" note on the phone.

## Referring to things

- **Apps.** An app name (`"WhatsApp"`, matched loosely: `"whats"` works), a package name
  (`"com.whatsapp"`) or the exact `key` from `list_apps`. Names you gave apps with `rename_app`
  also match.
- **Folders.** The folder name or its `id`.
- **Categories.** The category name (`"Shopping"`) or its `id` (`"shopping"`).
- **Home cells.** Numbered row by row from 0: `index = row * homeColumns + col`. `get_state` lists
  every cell with its row and column.

## Commands

### Reading

| Command | Arguments | Returns |
|---|---|---|
| `help` | | every command, grouped |
| `ping` | | `{"pong":true}` |
| `get_state` | | settings, home cells, dock, folders, categories, hidden apps, renames, widgets, and `version` (`versionName`, `versionCode`, `sha`) |
| `list_apps` | `filter?`, `category?`, `color?` | name, package, key, icon colours, categories |
| `get_app` | `app` | everything Lancher knows about one app |
| `get_usage` | `app?`, `top?` (1-20, default 5) | how often each app was opened from Lancher and at which hours (phone time): `apps` (count, last, `hours[24]`), `byHour` (total and top apps per hour), `totals`. Recorded whether or not suggestions are shown |
| `list_icon_packs` | | installed icon packs (use the `pkg` with `set_settings`) |
| `list_widget_providers` | | widgets that can be added (adding one needs the phone) |

`color` is one of: `red orange yellow brown green teal blue purple pink white gray black`.

### Apps

| Command | Arguments |
|---|---|
| `launch` | `app` |
| `hide` / `unhide` | `app` or `apps: [...]` |
| `rename_app` | `app`, `name` (`null` restores the real name) |
| `set_icon` | `app` and one of `url`, `path` (a picture), or `text` (1–3 letters or an emoji) with optional `bg`, `fg` colours |
| `reset_icon` | `app` |

### Home and dock

| Command | Arguments |
|---|---|
| `pin` | `app`, `where: "home" \| "dock"`, `index?` (first free cell if left out) |
| `unpin` | `app`, `where?` (both if left out) |
| `move` | `from: {area, index}`, `to: {area, index}`. `area` is `"home"` or `"dock"`. Dropping an app on another app makes a folder; otherwise the two swap. |
| `set_home` | `items: [...]` replaces the whole grid, row by row. Each item is an app, `{"folder":"Name"}` or `null` for an empty cell. |
| `set_dock` | `apps: [...]` |
| `reset_home` | empties the home grid and removes all folders (apps stay installed) |
| `go_home` | closes the drawer and any open panels |

### Folders

| Command | Arguments |
|---|---|
| `create_folder` | `name`, `apps: [...]` (2 or more), `index?`, `color?` |
| `rename_folder` | `folder`, `name` |
| `set_folder_color` | `folder`, `color` (`"#hex"`) |
| `add_to_folder` | `folder`, `app` or `apps` |
| `remove_from_folder` | `folder`, `app`, `to_home?` (default `true`) |
| `delete_folder` | `folder`, `keep_apps?` (default `true`: its apps go back on the home screen) |

### Categories

Categories are the groups in the drawer (Shopping, Social, Games and so on). Apps are sorted into
them automatically from the Android app category and each category's keywords. A category set by
hand, by you or by Claude, always wins over the automatic one.

| Command | Arguments |
|---|---|
| `create_category` | `name`, `emoji?`, `color?`, `keywords?: [...]` |
| `update_category` | `category`, then any of `name`, `emoji`, `color`, `keywords` |
| `delete_category` | `category` |
| `assign_category` | `app` or `apps`, `category` |
| `unassign_category` | `app` or `apps`, `category` |
| `set_app_categories` | `app`, `categories: [...]` (exact list) or `null` (back to automatic) |

### Look and layout

| Command | Arguments |
|---|---|
| `set_settings` (alias `set_layout`) | `patch: {...}` with any settings below. Nested objects merge. |
| `set_wallpaper` | `url` or `path`, `target?: "home" \| "lock" \| "both"` (default `home`) |
| `set_wallpaper_gradient` | `colors: ["#hex", ...]`, `angle?` (degrees, default 135), `target?` |

`set_wallpaper` centre-crops and scales the picture to the exact screen size (a stretched
wallpaper can make bright details blink on some phones). For a picture already on the phone,
`path` may be refused (`EACCES`, even in Download). Scan it and pass its media address as `url`:

```sh
content call --uri content://media --method scan_file --arg /sdcard/Download/pic.png
content query --uri content://media/external/images/media --projection _id --where "_display_name='pic.png'"
# then: {"cmd":"set_wallpaper","url":"content://media/external/images/media/<_id>","target":"both"}
```

Run the two `content` lines with ADB rights (the Phone connector's `shizuku`).

Settings keys:

| Key | Values |
|---|---|
| `theme` | `system light dark amoled` |
| `accent` | `"wallpaper"` (Material You) or `"#hex"` |
| `glass`, `blurWallpaper` | `true` / `false` |
| `font` | `system light thin condensed medium serif mono casual` |
| `iconShape` | `system circle squircle rounded square teardrop` |
| `iconPack` | `""` (none) or an icon pack package |
| `iconSize` | number, about 40–72 |
| `showLabels` | `true` / `false` |
| `homeColumns`, `homeRows`, `dockCount`, `drawerColumns` | numbers |
| `clockStyle` | `big stacked minimal analog none` |
| `clock24h`, `showSeconds`, `showGreeting`, `showBattery`, `showAlarm`, `showDate`, `showCalendar` | `true` / `false` |
| `weather` | `{enabled, city, lat, lon, unit: "c" \| "f"}` |
| `drawerSort` | `az usage recent` |
| `showSuggestions`, `smartCategories`, `hiddenLock`, `searchContacts` | `true` / `false` |
| `badges` | `off dot count` |
| `menuNotifications` | `true` / `false`: notifications and reply in the long-press menu |
| `updates` | `{autoCheck: true \| false}`: look for new builds by itself |
| `gestures` | `{doubleTap, swipeDown, swipeLeft, swipeRight}`, each `{type}` or `{type:"app", app:"<key>"}` |
| `webEngine` | `google duckduckgo bing brave` |

Gesture types: `none lock notifications quickSettings recents drawer search settings screenshot
powerMenu panel app`.

`panel` is the widget panel; give it to `swipeLeft` or `swipeRight`.

The bridge's own settings (on/off, token) cannot be changed through the bridge.

### Widgets and the widget panel

| Command | Arguments |
|---|---|
| `list_widgets` | |
| `get_widget` | `widget` (name or id): its `html` and any errors |
| `create_widget` | `name`, `html`, `height?`, `position?: "top" \| "bottom" \| "panel"`, `width?: "full" \| "half"`, `showWhen?: "always" \| "media" \| "playing" \| "charging"`, `enabled?` |
| `update_widget` | `widget`, any of the above or `edits: [{find, replace}]`, `index?` (panel order). Also moves and resizes app widgets. |
| `delete_widget` | `widget` (custom) |
| `remove_widget` | `id` (app widget, from `get_state`) |
| `open_panel` | |

How to write a widget's HTML, with the `window.lancher` API and an example: [widgets.md](../.claude/skills/lancher/references/widgets.md).

### Backup

| Command | Arguments |
|---|---|
| `export_layout` | returns `state`, the whole layout without the token or usage history |
| `import_layout` | `state` from `export_layout` |
| `list_backups` | the automatic safety copies, newest first |
| `restore_backup` | `name?` (newest by default). Saves the current layout first, so a restore can be undone too |

**Safety copies.** Before `reset_home`, `delete_folder`, `delete_category`, `import_layout`,
`set_home` and `set_dock`, Lancher saves the whole layout on the phone (the last 20 are kept, never
with the token) and names it in the answer's `backup` field. If the copy can't be saved, the command
doesn't run.

### Updates

| Command | Arguments | Does |
|---|---|---|
| `check_update` | | asks GitHub for the newest build. Returns `installed` (this build), `status`: `available`, `current` or `error`, plus `latest` (the build on GitHub) when there is one and `message` on error |
| `install_update` | | if a newer build exists, downloads it and opens Android's installer; otherwise returns `status` as above. The user still taps **Update** on the phone; the first time they also allow Lancher to install apps |

## Examples

```jsonc
// Everything that is a shopping app, by category
{"cmd":"list_apps","category":"Shopping"}

// All apps with a mostly red icon
{"cmd":"list_apps","color":"red"}

// A folder of shopping apps on the second row
{"cmd":"create_folder","name":"Shop","apps":["Amazon","SHEIN","Temu"],"index":4,"color":"#f97316"}

// A new category and two apps in it
{"cmd":"create_category","name":"Uni","emoji":"🎓","color":"#6366f1","keywords":["moodle","teams"]}
{"cmd":"assign_category","apps":["Moodle","Teams"],"category":"Uni"}

// Dark theme, round icons, 5 columns, analog clock
{"cmd":"set_settings","patch":{"theme":"dark","iconShape":"circle","homeColumns":5,"clockStyle":"analog"}}

// A sunset gradient on both screens
{"cmd":"set_wallpaper_gradient","colors":["#ff7e5f","#feb47b","#6a3093"],"angle":160,"target":"both"}

// Double-tap opens the camera
{"cmd":"set_settings","patch":{"gestures":{"doubleTap":{"type":"app","app":"com.android.camera"}}}}
```

## Notes for Claude

- Start with `get_state` and `list_apps` to see what is there, and use the names they return.
- `set_home` replaces the whole grid: read `get_state` first and keep what the user did not ask to
  change.
- Put a folder's apps in one call: `create_folder` with all of them.
- Lancher never uninstalls apps, and nothing here can.
- `install_update` needs the user at the phone to confirm Android's install screen. Lancher
  restarts after the update, so the next command may time out once.
