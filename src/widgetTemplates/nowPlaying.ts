/**
 * The built-in "Now playing" widget. It is an ordinary custom widget (HTML), so Claude can read
 * and change it over the bridge like any other one. It reshapes itself to the space it gets:
 * a slim bar, a card, a tall player, or a half-width tile in the widget panel.
 */
import type {CustomWidget} from '../types';

export const NOW_PLAYING_NAME = 'Now playing';

const CSS = `
#w{position:absolute;inset:0 1px 1px 0;container-type:size}
#card{position:relative;width:100%;height:100%;border-radius:28px;overflow:hidden;color:#fff;
  isolation:isolate;touch-action:none;
  display:grid;gap:0 14px;padding:14px 16px 12px 14px;
  grid-template-columns:auto minmax(0,1fr);grid-template-rows:1fr auto auto;
  grid-template-areas:"cover meta" "cover seek" "cover controls";
  transition:transform .32s cubic-bezier(.2,.9,.3,1.2),opacity .25s}
#card.dragging{transition:none}
#bg,#shade{position:absolute;inset:0;z-index:-1}
#bg{background:linear-gradient(135deg,color-mix(in srgb,var(--accent,#7aa2ff) 48%,#17171f),#17171f 78%);
  background-size:cover;background-position:center;transition:opacity .4s}
#card.art #bg{filter:blur(26px) saturate(1.5);transform:scale(1.35)}
#shade{background:linear-gradient(160deg,rgba(12,12,18,.30),rgba(12,12,18,.62));
  border:1px solid rgba(255,255,255,.13);border-radius:28px}
#cover{grid-area:cover;align-self:center;position:relative;
  width:min(calc(100cqh - 28px),33cqw);aspect-ratio:1;border-radius:18px;overflow:hidden;
  background:rgba(255,255,255,.10);box-shadow:0 8px 22px rgba(0,0,0,.34);
  transform:scale(.9);transition:transform .45s cubic-bezier(.3,1.5,.5,1)}
#card.playing #cover{transform:scale(1)}
#art{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:none}
#card.art #art{display:block}
#note{position:absolute;inset:0;margin:auto;width:38%;height:38%;fill:rgba(255,255,255,.7)}
#card.art #note{display:none}
#meta{grid-area:meta;align-self:center;min-width:0}
#titleBox{overflow:hidden;white-space:nowrap}
#titleBox.run{-webkit-mask-image:linear-gradient(90deg,transparent,#000 8px,#000 calc(100% - 14px),transparent)}
#title{display:inline-block;font-size:16.5px;font-weight:600;letter-spacing:.1px;line-height:22px}
#titleBox.run #title{animation:slide var(--dur,9s) ease-in-out infinite}
@keyframes slide{0%,16%{transform:translateX(0)}46%,62%{transform:translateX(var(--shift,0))}92%,100%{transform:translateX(0)}}
#sub{display:flex;align-items:center;gap:7px;min-width:0}
#artist{font-size:13px;line-height:18px;opacity:.76;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#eq{display:flex;align-items:flex-end;gap:2px;height:11px;flex:none;overflow:hidden;width:0;margin-right:-7px;opacity:0;
  transition:opacity .3s,width .3s,margin .3s}
#eq i{width:2.5px;height:100%;border-radius:2px;background:color-mix(in srgb,var(--accent,#9bbcff) 45%,#fff);transform-origin:bottom;
  transform:scaleY(.3);animation:eq .9s ease-in-out infinite alternate;animation-play-state:paused}
#eq i:nth-child(2){animation-duration:.62s;animation-delay:-.3s}
#eq i:nth-child(3){animation-duration:.78s;animation-delay:-.55s}
#card.playing #eq{opacity:1;width:11.5px;margin-right:0}
#card.playing #eq i{animation-play-state:running}
@keyframes eq{0%{transform:scaleY(.25)}100%{transform:scaleY(1)}}
.swap{animation:swap .42s cubic-bezier(.2,.8,.2,1)}
@keyframes swap{0%{opacity:0;translate:0 7px}100%{opacity:1;translate:0 0}}
#seek{grid-area:seek;min-width:0}
#bar{position:relative;height:18px;display:flex;align-items:center;touch-action:none}
#bar::before{content:"";position:absolute;left:-10px;right:-10px;top:-7px;bottom:-6px}
#track{width:100%;height:4px;border-radius:4px;background:rgba(255,255,255,.24);overflow:hidden;transition:height .15s}
#fill{height:100%;width:100%;background:#fff;border-radius:4px;transform-origin:left;transform:scaleX(0)}
#knob{position:absolute;left:0;top:50%;width:11px;height:11px;margin:-5.5px 0 0 -5.5px;border-radius:50%;
  background:#fff;box-shadow:0 1px 6px rgba(0,0,0,.4);transition:transform .15s}
#bar.drag #track{height:7px}
#bar.drag #knob{transform:scale(1.5)}
#card.noseek #knob{display:none}
#times{display:flex;justify-content:space-between;font-size:10.5px;line-height:12px;opacity:.68;
  margin-top:-2px;font-variant-numeric:tabular-nums}
#card.live #seek{visibility:hidden}
#controls{grid-area:controls;display:flex;align-items:center;justify-content:center;gap:18px;margin-top:2px}
button{position:relative;border:0;padding:0;margin:0;background:transparent;color:inherit;border-radius:50%;
  display:grid;place-items:center;outline:none;transition:transform .16s cubic-bezier(.3,1.6,.5,1),background .2s,opacity .2s}
button svg{width:24px;height:24px;fill:currentColor}
.skip{width:36px;height:36px}
.skip:active{transform:scale(.82);background:rgba(255,255,255,.16)}
#play{width:44px;height:44px;background:#fff;color:#14141a;box-shadow:0 4px 14px rgba(0,0,0,.28)}
#play:active{transform:scale(.88)}
#play svg{position:absolute;transition:opacity .18s,transform .28s cubic-bezier(.3,1.5,.5,1)}
#play .pause{opacity:0;transform:scale(.4) rotate(-60deg)}
#card.playing #play .pause{opacity:1;transform:none}
#card.playing #play .go{opacity:0;transform:scale(.4) rotate(60deg)}
button.off{opacity:.34;pointer-events:none}

/* Slim bar: one row, progress along the bottom edge. */
@container (max-height:119px){
  #card{grid-template-columns:auto minmax(0,1fr) auto;grid-template-rows:1fr;grid-template-areas:"cover meta controls";
    padding:10px 12px 12px 10px;gap:0 12px;border-radius:24px}
  #shade{border-radius:24px}
  #cover{width:min(calc(100cqh - 22px),72px);border-radius:14px}
  #seek{position:absolute;left:16px;right:16px;bottom:3px;pointer-events:none}
  #bar{height:7px}
  #track{height:2.5px}
  #knob,#times{display:none}
  #controls{margin:0;gap:4px;align-self:center}
  #prev{display:none}
}
/* Tall: big cover on top. */
@container (min-height:230px) and (min-width:231px){
  #card{grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(0,1fr) auto auto auto;
    grid-template-areas:"cover" "meta" "seek" "controls";padding:18px 22px 16px;gap:8px 0}
  #cover{justify-self:center;align-self:center;height:100%;width:auto;max-width:100%;border-radius:22px}
  #meta{text-align:center}
  #title{font-size:18px;line-height:24px}
  #sub{justify-content:center}
  #controls{gap:30px;margin-top:0}
  #play{width:54px;height:54px}
}
/* Half-width tile: the cover is the whole card. */
@container (max-width:230px){
  #card{grid-template-columns:minmax(0,1fr);grid-template-rows:1fr auto auto;
    grid-template-areas:"." "meta" "controls";padding:12px 12px 12px;gap:4px 0;border-radius:24px}
  #card.art #bg{filter:none;transform:none}
  #shade{border-radius:24px;background:linear-gradient(180deg,rgba(10,10,16,.05) 20%,rgba(10,10,16,.82) 82%)}
  #cover{display:none}
  #meta{text-align:center}
  #title{font-size:14px;line-height:19px}
  #artist{font-size:12px}
  #sub{justify-content:center}
  #seek{position:absolute;left:18px;right:18px;bottom:3px;pointer-events:none}
  #bar{height:6px}
  #track{height:2.5px}
  #knob,#times{display:none}
  #controls{gap:10px;margin:2px 0 2px}
  .skip{width:32px;height:32px}
  #play{width:40px;height:40px}
}
@container (max-width:230px) and (max-height:125px){
  #sub{display:none}
}
`;

const BODY = `
<div id="w"><div id="card">
  <div id="bg"></div><div id="shade"></div>
  <div id="cover" data-open>
    <svg id="note" viewBox="0 0 24 24"><path d="M12 3v10.6A4 4 0 1 0 14 17V7h4V3h-6z"/></svg>
    <img id="art" alt="">
  </div>
  <div id="meta" data-open>
    <div id="titleBox"><span id="title">Nothing playing</span></div>
    <div id="sub"><span id="eq"><i></i><i></i><i></i></span><span id="artist">Play something and it shows up here</span></div>
  </div>
  <div id="seek">
    <div id="bar"><div id="track"><div id="fill"></div></div><div id="knob"></div></div>
    <div id="times"><span id="elapsed">0:00</span><span id="total">0:00</span></div>
  </div>
  <div id="controls">
    <button id="prev" class="skip" aria-label="Previous"><svg viewBox="0 0 24 24"><path d="M6 6h2.2v12H6zM20 6v12l-9.5-6z"/></svg></button>
    <button id="play" aria-label="Play or pause">
      <svg class="go" viewBox="0 0 24 24"><path d="M8 5.2v13.6L19 12z"/></svg>
      <svg class="pause" viewBox="0 0 24 24"><path d="M6.5 5h4v14h-4zM13.5 5h4v14h-4z"/></svg>
    </button>
    <button id="next" class="skip" aria-label="Next"><svg viewBox="0 0 24 24"><path d="M15.8 6H18v12h-2.2zM4 6l9.5 6L4 18z"/></svg></button>
  </div>
</div></div>
`;

const JS = `
(function(){
  function $(id){ return document.getElementById(id); }
  var card = $('card'), titleBox = $('titleBox'), title = $('title'), artist = $('artist');
  var art = $('art'), bg = $('bg'), bar = $('bar'), fill = $('fill'), knob = $('knob');
  var media = null, track = '', artUrl = null, timer = null, dragAt = null, held = null;

  function time(ms){
    var s = Math.max(0, Math.round(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60;
    var ss = ('0' + (s % 60)).slice(-2);
    return h ? h + ':' + ('0' + m).slice(-2) + ':' + ss : m + ':' + ss;
  }
  function marquee(){
    titleBox.classList.remove('run');
    var over = title.offsetWidth - titleBox.clientWidth;
    if (over > 2) {
      title.style.setProperty('--shift', -(over + 14) + 'px');
      title.style.setProperty('--dur', Math.min(22, 6 + over / 22) + 's');
      titleBox.classList.add('run');
    }
  }
  function replay(el){ el.classList.remove('swap'); void el.offsetWidth; el.classList.add('swap'); }
  function progress(){
    if (!media || !(media.duration > 0)) { fill.style.transform = 'scaleX(0)'; knob.style.left = '0'; return; }
    var pos = dragAt;
    if (pos === null) {
      pos = lancher.media.position();
      if (held) {
        // Stay where it was dropped until the player gets there, so the knob never jumps back.
        var want = held.pos + (media.playing ? Date.now() - held.at : 0);
        if (Date.now() - held.at > 3000 || Math.abs(pos - want) < 2000) held = null;
        else pos = Math.min(want, media.duration);
      }
    }
    var f = Math.max(0, Math.min(1, pos / media.duration));
    fill.style.transform = 'scaleX(' + f + ')';
    knob.style.left = (f * 100) + '%';
    $('elapsed').textContent = time(pos);
    $('total').textContent = time(media.duration);
  }
  function render(state){
    media = state.media;
    var playing = !!(media && media.playing);
    card.classList.toggle('playing', playing);
    card.classList.toggle('live', !media || !(media.duration > 0));
    card.classList.toggle('noseek', !media || !media.canSeek);
    var key = media ? media.title + '|' + media.artist : '';
    if (key !== track) {
      var first = track === '';
      track = key;
      held = null;
      title.textContent = media ? media.title || media.app : 'Nothing playing';
      artist.textContent = media ? media.artist || media.app : 'Play something and it shows up here';
      if (!first) { replay($('meta')); replay($('cover')); }
      marquee();
    }
    var url = media && media.art ? media.art : '';
    if (url !== artUrl) {
      artUrl = url;
      card.classList.toggle('art', !!url);
      if (url) { art.src = url; bg.style.backgroundImage = 'url("' + url.replace(/"/g, '%22') + '")'; }
      else { art.removeAttribute('src'); bg.style.backgroundImage = ''; }
    }
    $('prev').classList.toggle('off', !media || !media.canPrevious);
    $('next').classList.toggle('off', !media || !media.canNext);
    $('play').classList.toggle('off', !media);
    clearInterval(timer);
    if (playing) timer = setInterval(progress, 250);
    progress();
  }
  art.addEventListener('error', function(){ card.classList.remove('art'); bg.style.backgroundImage = ''; });
  window.addEventListener('resize', marquee);

  $('prev').addEventListener('click', function(){ lancher.media.previous(); });
  $('next').addEventListener('click', function(){ lancher.media.next(); });
  $('play').addEventListener('click', function(){
    // Flip the icon at once; the player's answer follows.
    card.classList.toggle('playing');
    lancher.media.playPause();
  });

  function at(e){
    var r = bar.getBoundingClientRect();
    return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * media.duration;
  }
  bar.addEventListener('pointerdown', function(e){
    if (!media || !media.canSeek || !(media.duration > 0)) return;
    e.stopPropagation();
    bar.setPointerCapture(e.pointerId);
    bar.classList.add('drag');
    dragAt = at(e);
    progress();
  });
  bar.addEventListener('pointermove', function(e){ if (dragAt !== null) { dragAt = at(e); progress(); } });
  function release(){
    if (dragAt === null) return;
    held = {pos: dragAt, at: Date.now()};
    lancher.media.seek(dragAt);
    lancher.haptic();
    drop();
  }
  function drop(){
    dragAt = null;
    bar.classList.remove('drag');
    progress();
  }
  bar.addEventListener('pointerup', release);
  // The touch was taken away (the panel scrolled): leave the song where it is.
  bar.addEventListener('pointercancel', drop);

  // Tap the cover or the title to open the player; swipe the card sideways to put it away.
  var down = null;
  card.addEventListener('pointerdown', function(e){
    if (e.target.closest('button') || e.target.closest('#bar')) return;
    down = {x: e.clientX, y: e.clientY, open: !!e.target.closest('[data-open]'), moved: false};
  });
  card.addEventListener('pointermove', function(e){
    if (!down || !media || lancher.state.place === 'panel') return;
    var dx = e.clientX - down.x, dy = e.clientY - down.y;
    if (!down.moved && Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy)) {
      down.moved = true;
      card.setPointerCapture(e.pointerId);
      card.classList.add('dragging');
    }
    if (down.moved) {
      card.style.transform = 'translateX(' + dx + 'px)';
      card.style.opacity = String(Math.max(0.15, 1 - Math.abs(dx) / card.clientWidth));
    }
  });
  function up(e){
    if (!down) return;
    var d = down, dx = e.clientX - d.x, dy = e.clientY - d.y;
    down = null;
    card.classList.remove('dragging');
    if (d.moved && e.type === 'pointerup' && Math.abs(dx) > card.clientWidth * 0.35) {
      card.style.transform = 'translateX(' + (dx > 0 ? 110 : -110) + '%)';
      card.style.opacity = '0';
      lancher.haptic();
      setTimeout(function(){ lancher.hide(); }, 200);
      return;
    }
    card.style.transform = '';
    card.style.opacity = '';
    if (e.type === 'pointerup' && d.open && media && Math.abs(dx) < 8 && Math.abs(dy) < 8) lancher.media.open();
  }
  card.addEventListener('pointerup', up);
  card.addEventListener('pointercancel', up);

  lancher.on(render);
})();
`;

export const NOW_PLAYING_HTML = `<style>${CSS}</style>${BODY}<script>${JS}</script>`;

/** Fingerprints of the players shipped before: a saved copy nobody edited is brought up to date. */
const OLD_VERSIONS = ['662300cf'];

export function fingerprint(text: string): string {
  let h = 5381;
  for (let i = 0; i < text.length; i++) {
    h = ((h * 33) ^ text.charCodeAt(i)) >>> 0;
  }
  return h.toString(16);
}

export function refreshNowPlaying(w: CustomWidget): CustomWidget {
  return w.id === 'cw_nowplaying' && OLD_VERSIONS.includes(fingerprint(w.html)) ? {...w, html: NOW_PLAYING_HTML} : w;
}

export function nowPlayingWidget(): CustomWidget {
  return {
    id: 'cw_nowplaying',
    name: NOW_PLAYING_NAME,
    html: NOW_PLAYING_HTML,
    height: 156,
    position: 'bottom',
    width: 'full',
    showWhen: 'media',
    enabled: true,
  };
}
