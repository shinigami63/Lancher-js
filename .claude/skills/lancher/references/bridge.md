# Claude bridge: command reference

Every command is one JSON object with a `cmd` field, sent as shown in SKILL.md. Replies are
`{"ok":true,...}` or `{"ok":false,"error":"..."}`. `{"cmd":"help"}` on the phone always gives
the installed version's own list, so trust it over this file if they differ.

Contents: Referring to things · Commands (Reading, Apps, Home and dock, Folders, Categories,
Look and layout, Settings keys, Widgets, Backup, Updates) · Examples · Notes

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
| `set_home` | `items: [...]` replaces the whole grid, row by row. Each item is an app, `{"folder":"Name"}` or `null` for an empty cell. At most `homeColumns × homeRows` items: grow the grid with `set_settings` first if needed. |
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
| `clock24h`, `showSeconds`, `showGreeting`, `showBattery`, `showAlarm`, `showDate` | `true` / `false` |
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

How to write a widget's HTML, with the `window.lancher` API and an example: [widgets.md](references/widgets.md).

### Termux actions (0.11+)

| Command | Arguments |
|---|---|
| `run_action` | `name` (a script in `~/.lancher/actions`, without `.sh`), `wait?: true` to answer with the result if it ends within 8 s |
| `list_actions` | the last run of each action, and `termux: {installed, allowed}` |

Widgets run the same actions with `lancher.run(name)`; see `widgets.md`.

### Backup

| Command | Arguments |
|---|---|
| `export_layout` | returns `state`, the whole layout without the token or usage history |
| `import_layout` | `state` from `export_layout` |
| `list_backups` | the automatic safety copies, newest first (`name`, `size`, `time`) |
| `restore_backup` | `name?` (newest by default). Saves the current layout first, so a restore can be undone too; answers with `restored` and `undo` |

Lancher saves a safety copy before `reset_home`, `delete_folder`, `delete_category`, `import_layout`,
`set_home` and `set_dock` (the last 20 are kept, never with the token) and names it in the answer's
`backup` field. If the copy can't be saved, the command does not run.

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
