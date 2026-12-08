/**
 * The built-in "New apps" widget: the latest installs, newest first. Tap one to open it. Like
 * Now playing it is an ordinary custom widget, and it shows as many apps as its size holds.
 */
import type {CustomWidget} from '../types';

export const NEW_APPS_NAME = 'New apps';

const CSS = `
#w{position:absolute;inset:0 1px 1px 0}
#card{width:100%;height:100%;display:flex;flex-direction:column;padding:14px 10px 10px;border-radius:28px;
  background:var(--panel,rgba(20,20,28,.6));border:1px solid var(--panel-border,rgba(255,255,255,.12));overflow:hidden}
#head{flex:none;padding:0 8px;font-size:13px;line-height:18px;font-weight:600;color:var(--text-dim,#aaa)}
#grid{flex:1;min-height:0;display:grid;align-content:space-evenly}
button{border:0;padding:0;margin:0;background:transparent;color:inherit;font:inherit;outline:none;min-width:0;
  display:flex;flex-direction:column;align-items:center;transition:transform .18s cubic-bezier(.3,1.6,.5,1),opacity .18s}
button:active{transform:scale(.9);opacity:.7}
.icon{width:46px;height:46px;flex:none;display:grid;place-items:center;font-size:19px;font-weight:600}
img.icon{object-fit:contain}
.letters{border-radius:30%;background:var(--chip,rgba(255,255,255,.14))}
.name,.when{max-width:100%;padding:0 3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.name{margin-top:6px;font-size:11.5px;line-height:14px}
.when{font-size:10px;line-height:13px;color:var(--text-dim,#aaa)}
#none{margin:auto;font-size:13px;color:var(--text-dim,#aaa)}
`;

const BODY = `<div id="w"><div id="card"><div id="head">New apps</div><div id="grid"></div></div></div>`;

const JS = `
(function(){
  var CELL_W = 72, CELL_H = 82;
  var MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  var grid = document.getElementById('grid'), apps = [], drawn = '';

  function when(ms){
    var d = new Date(ms), now = new Date();
    var days = Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()) -
      new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 86400000);
    if (days <= 0) return 'Today';
    if (days === 1) return 'Yesterday';
    if (days < 7) return days + ' days ago';
    var s = d.getDate() + ' ' + MONTHS[d.getMonth()];
    return d.getFullYear() === now.getFullYear() ? s : s + ' ' + d.getFullYear();
  }
  function el(tag, cls, text){
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }
  function letters(app){
    var e = el('span', 'icon letters', app.text || Array.from(app.name)[0] || '?');
    if (app.bg) e.style.background = app.bg;
    if (app.fg) e.style.color = app.fg;
    return e;
  }
  function tile(app){
    var b = el('button'), icon;
    if (app.icon) {
      icon = el('img', 'icon');
      icon.alt = '';
      icon.onerror = function(){ b.replaceChild(letters(app), icon); };
      icon.src = app.icon;
    } else {
      icon = letters(app);
    }
    b.appendChild(icon);
    b.appendChild(el('span', 'name', app.name));
    b.appendChild(el('span', 'when', when(app.installed)));
    b.addEventListener('click', function(){ lancher.haptic(); lancher.launch(app.key); });
    return b;
  }
  function draw(){
    var cols = Math.max(1, Math.floor(grid.clientWidth / CELL_W));
    var rows = Math.max(1, Math.floor(grid.clientHeight / CELL_H));
    var show = apps.slice(0, cols * rows);
    // Redraw only when something visible changed, not on every battery or song update.
    var next = cols + 'x' + rows + JSON.stringify(show) + new Date().toDateString();
    if (next === drawn) return;
    drawn = next;
    grid.textContent = '';
    grid.style.gridTemplateColumns = 'repeat(' + cols + ',minmax(0,1fr))';
    if (!show.length) {
      grid.style.gridTemplateColumns = '1fr';
      var none = el('div', '', 'Nothing new yet');
      none.id = 'none';
      grid.appendChild(none);
      return;
    }
    show.forEach(function(app){ grid.appendChild(tile(app)); });
  }
  window.addEventListener('resize', draw);
  lancher.on(function(state){ apps = state.newApps || []; draw(); });
})();
`;

export const NEW_APPS_HTML = `<style>${CSS}</style>${BODY}<script>${JS}</script>`;

export function newAppsWidget(): CustomWidget {
  return {
    id: 'cw_newapps',
    name: NEW_APPS_NAME,
    html: NEW_APPS_HTML,
    height: 224,
    position: 'panel',
    width: 'full',
    showWhen: 'always',
    enabled: true,
  };
}
