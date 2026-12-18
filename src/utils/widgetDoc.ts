/**
 * Turns the HTML of a custom widget into the page the launcher shows. A small script gives it
 * `window.lancher` (live values and actions); see .claude/skills/lancher/references/widgets.md.
 */
import type {CustomWidget, MediaInfo} from '../types';

const SCRIPT = `
(function(){
  var subs = [];
  function send(m){ try { window.LancherNative.post(JSON.stringify(m)); } catch (e) {} }
  function call(fn){ try { fn(api.state); } catch (e) { send({type:'error', message:String(e && e.message || e)}); } }
  function media(action, value){ send({type:'media', action:action, value:value || 0}); }
  var api = {
    state: {ready:false, media:null, theme:{}, system:{}, weather:null, place:'home', newApps:[], actions:{}},
    on: function(fn){ subs.push(fn); if (api.state.ready) call(fn); },
    media: {
      playPause: function(){ media('playPause'); },
      play: function(){ media('play'); },
      pause: function(){ media('pause'); },
      next: function(){ media('next'); },
      previous: function(){ media('previous'); },
      seek: function(ms){ media('seek', Math.round(ms)); },
      open: function(){ media('open'); },
      position: function(){
        var m = api.state.media;
        if (!m) return 0;
        var p = m.position + (m.playing ? (Date.now() - m.updatedAt) * (m.speed || 1) : 0);
        return Math.max(0, m.duration > 0 ? Math.min(p, m.duration) : p);
      }
    },
    launch: function(app){ send({type:'launch', app:String(app)}); },
    openUrl: function(url){ send({type:'open', url:String(url)}); },
    hide: function(){ send({type:'hide'}); },
    haptic: function(){ send({type:'haptic'}); },
    // Runs ~/.lancher/actions/<name>.sh in Termux; resolves with its run once it finishes.
    run: function(name){
      name = String(name);
      var asked = Date.now();
      send({type:'run', name:name});
      return new Promise(function(resolve){ waits.push({name:name, asked:asked, resolve:resolve}); });
    }
  };
  var waits = [];
  function settle(){
    var runs = api.state.actions || {};
    waits = waits.filter(function(w){
      var r = runs[w.name];
      if (r && r.status !== 'running' && r.finished >= w.asked - 1000) { w.resolve(r); return false; }
      return true;
    });
  }
  window.lancher = api;
  window.__lancher = function(next){
    for (var k in next) api.state[k] = next[k];
    api.state.ready = true;
    var theme = next.theme || {}, style = document.documentElement.style;
    for (var name in theme) style.setProperty('--' + name, theme[name]);
    subs.forEach(call);
    settle();
  };
  // The values are there for the first paint, then the launcher is told it can show the widget.
  document.addEventListener('DOMContentLoaded', function(){
    try { var s = window.LancherNative.state(); if (s && !api.state.ready) window.__lancher(JSON.parse(s)); } catch (e) {}
    setTimeout(function(){ send({type:'ready'}); }, 40);
  });
  window.addEventListener('error', function(e){ send({type:'error', message:String(e.message)}); });
  window.addEventListener('unhandledrejection', function(e){ send({type:'error', message:'Promise: ' + String(e.reason)}); });
})();
`;

const HEAD =
  '<meta charset="utf-8">' +
  '<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">' +
  // Frames could reach the launcher's message channel, so a widget gets none.
  '<meta http-equiv="Content-Security-Policy" content="frame-src \'none\'; object-src \'none\'">' +
  '<style>html,body{margin:0;padding:0;height:100%;overflow:hidden;background:transparent;' +
  'color:var(--text,#fff);font-family:sans-serif;user-select:none;-webkit-user-select:none;' +
  '-webkit-tap-highlight-color:transparent}*{box-sizing:border-box}</style>' +
  `<script>${SCRIPT}</script>`;

/** The full page for a widget's HTML, whether it is a fragment or a whole document. */
export function widgetDocument(html: string): string {
  const head = /<head(\s[^>]*)?>/i.exec(html);
  if (head) {
    const at = head.index + head[0].length;
    return html.slice(0, at) + HEAD + html.slice(at);
  }
  const root = /<html(\s[^>]*)?>/i.exec(html);
  if (root) {
    const at = root.index + root[0].length;
    return `${html.slice(0, at)}<head>${HEAD}</head>${html.slice(at)}`;
  }
  return `<!doctype html><html><head>${HEAD}</head><body>${html.replace(/^\s*<!doctype[^>]*>/i, '')}</body></html>`;
}

/** Whether a widget has something to show right now. */
export function widgetShown(w: CustomWidget, media: MediaInfo | null, charging: boolean, dismissed: string[]): boolean {
  if (!w.enabled || dismissed.includes(w.id)) {
    return false;
  }
  switch (w.showWhen) {
    case 'media':
      return media !== null;
    case 'playing':
      return media !== null && media.playing;
    case 'charging':
      return charging;
    default:
      return true;
  }
}
