# Custom widgets and the widget panel

Claude can make Lancher widgets from the chat: a widget is a small HTML page (HTML, CSS and
JavaScript) that Lancher shows in its own transparent box, on the home screen or on the widget
panel. Android app widgets share the same panel.

Contents: Commands · Fields · The page · `window.lancher` · Design rules · Sending a widget ·
Example

## Commands

| Command | Arguments |
|---|---|
| `list_widgets` | custom widgets, app widgets and the panel order |
| `get_widget` | `widget` (name or id). Returns its `html` and any `errors` it threw |
| `create_widget` | `name`, `html`, then any field below |
| `update_widget` | `widget`, then any of `name`, `html` **or** `edits: [{find, replace}]`, the fields below, `index` (place on the panel, from 0) |
| `delete_widget` | `widget` (custom widgets only) |
| `remove_widget` | `id` (an app widget) |
| `open_panel` | shows the widget panel on the phone |

`update_widget` also moves and resizes an Android app widget: `widget` is its id or label, with
`position: "home" | "panel"`, `height`, `width`, `index`. Adding a new app widget needs the
user (Android shows its own screen): widget panel › **＋**.

## Fields

| Field | Values | Default |
|---|---|---|
| `position` | `"top"` (under the clock), `"bottom"` (above the dock), `"panel"` | `bottom` |
| `height` | 80 to 900 (dp) | 140 |
| `width` | `"full"` or `"half"` (used on the panel; home widgets are full width) | `full` |
| `showWhen` | `"always"`, `"media"` (something is loaded in a player), `"playing"`, `"charging"` | `always` |
| `enabled` | `true` / `false` | `true` |

On the home screen a widget with `showWhen` slides in when its moment comes and folds away
after. The panel shows every widget placed on it. Limits: 12 custom widgets, 200,000 characters
of HTML each.

The built-in **Now playing** widget is an ordinary custom widget, so it can be read, restyled,
resized, moved or turned off like any other.

## The page

Write a fragment (style, markup, script). Lancher adds the document around it, with no margins,
a transparent background and no scrolling. The widget draws its own card. External pictures,
fonts and `fetch` (where the server allows cross-site requests) work; frames do not. Links open
in the phone's apps, never inside the widget.

## `window.lancher`

```js
lancher.on(function (state) { /* runs now and on every change */ });
```

| `state` | |
|---|---|
| `media` | `null`, or `{app, pkg, title, artist, art, playing, position, duration, speed, canNext, canPrevious, canSeek}`. `art` is an image URL or `""`; times are ms. Needs notification access. |
| `system` | `{battery, charging, nextAlarm}` (`nextAlarm` is epoch ms, or missing) |
| `weather` | `null`, or `{temp, code, isDay, city}` (WMO weather code, the user's unit) |
| `place` | `"home"` or `"panel"` |
| `newApps` | up to 24 installed apps, newest first: `{key, name, installed, icon}`. `installed` is epoch ms, `icon` an image URL; apps with a letter icon have `text, bg, fg` instead. System and hidden apps are left out. |
| `theme` | also set as CSS variables: `--accent --on-accent --text --text-dim --panel --panel-border --chip --home-text` |

| Call | Does |
|---|---|
| `lancher.media.playPause() / play() / pause() / next() / previous()` | controls the player |
| `lancher.media.seek(ms)`, `lancher.media.position()` | jump, or the live position now |
| `lancher.media.open()` | opens the player app |
| `lancher.launch("Camera")` | opens an app by name, package or key |
| `lancher.openUrl("https://…")` | opens a link (`tel:`, `geo:` and app links too) |
| `lancher.openUrl("lancher://weather")` | opens Lancher's own forecast sheet. Lancher 0.12.2+ |
| `lancher.hide()` | puts a home widget away until its next moment (`showWhen`) |
| `lancher.haptic()` | a small tap of vibration |
| `lancher.run("restart-phone")` | runs `~/.lancher/actions/restart-phone.sh` in Termux in the background; returns a promise of its run (below). Lancher 0.11+ |

There is no access to notifications, contacts, files or the launcher's settings.

### Termux actions

`state.actions` holds the last run of each action, by name:
`{status: "running" | "ok" | "failed", started, finished?, code?, error?, output?}` (`output` is
the last few lines it printed). Draw the button from it, so every widget that shows the same
action agrees, and a second tap while it runs is ignored.

- Only scripts in Termux's `~/.lancher/actions/` folder can run, by plain name (letters, digits,
  `-`, `_`). A widget never passes a command line. To add an action, write
  `~/.lancher/actions/<name>.sh` from Termux (the Phone connector's shell).
- One-time setup: `allow-external-apps = true` in `~/.termux/termux.properties`, and the user
  taps **Allow** the first time Android asks whether Lancher may run commands in Termux.
- A failed run shows a toast with the reason (Termux blocks other apps, no such action, the
  script's last error line).
- Long-running programs the script starts must be detached (`nohup … &`); the run ends when the
  script exits. Runs time out after 3 minutes.

## Design rules

- Round the card like the rest of Lancher (`border-radius: 28px`) and use the theme variables,
  so it follows the user's colours.
- Fill the box (`height: 100%`) and adapt to it. The user resizes panel widgets, so check a
  half-width tile (about 170 dp wide) as well as full width; container queries work well.
- Touch targets of 36 px or more. A touch that starts on the widget belongs to it: taps and
  sideways drags (sliders) never reach the home screen, holding does nothing, and up and down
  drags scroll the panel.
- Animate with `transform` and `opacity`. Update no more than once a second.
- After creating or changing one, call `get_widget` and read `errors`.

## Sending a widget

HTML is full of quotes, so write the whole command to a file and send it as `cmd64`:

```sh
# widget.json holds {"cmd":"create_widget","name":"Battery","html":"...","position":"panel"}
CMD=$(base64 -w0 widget.json)
am broadcast -p com.lancher -a com.lancher.COMMAND --es token "TOKEN" --es cmd64 "$CMD"
```

Build the JSON with a real JSON encoder (`python3 -c`, `jq`) so the HTML is escaped properly.
One command can carry about 90 KB of HTML; most widgets are a few KB. To change a widget, prefer
`edits` (each `find` must occur exactly once) over sending the whole page again.

## Example

A battery ring with the next alarm (`height: 110`):

```html
<style>
  .box{height:100%;container-type:inline-size}
  .card{height:100%;display:flex;align-items:center;gap:16px;padding:16px 18px;border-radius:28px;
    background:var(--panel,rgba(20,20,28,.6));border:1px solid var(--panel-border,rgba(255,255,255,.12))}
  .ring{position:relative;width:72px;height:72px;flex:none;display:grid;place-items:center;font-size:17px;
    font-weight:600}
  .ring i{position:absolute;inset:0;border-radius:50%;
    background:conic-gradient(var(--accent) calc(var(--pct,0)*1%),var(--chip) 0);
    -webkit-mask:radial-gradient(closest-side,transparent calc(100% - 8px),#000 calc(100% - 7px))}
  .words{min-width:0}
  .big{font-size:18px;font-weight:600}
  .dim{font-size:13px;color:var(--text-dim);margin-top:3px}
  /* Half-width tile: smaller ring, tighter text. */
  @container (max-width:230px){
    .card{gap:10px;padding:12px}
    .ring{width:56px;height:56px;font-size:13px}
    .big{font-size:15px}
    .dim{font-size:11.5px}
  }
</style>
<div class="box"><div class="card">
  <div class="ring" id="ring"><i></i><span id="pct">–</span></div>
  <div class="words"><div class="big" id="head">Battery</div><div class="dim" id="sub"></div></div>
</div></div>
<script>
  lancher.on(function (s) {
    var b = s.system.battery;
    document.getElementById('ring').style.setProperty('--pct', b || 0);
    document.getElementById('pct').textContent = b == null ? '–' : b + '%';
    document.getElementById('head').textContent = s.system.charging ? 'Charging' : 'Battery';
    var a = s.system.nextAlarm;
    document.getElementById('sub').textContent = a
      ? 'Alarm ' + new Date(a).toLocaleString([], {weekday: 'short', hour: 'numeric', minute: '2-digit'})
      : 'No alarm set';
  });
</script>
```
