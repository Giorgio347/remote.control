'use strict';
const $ = s => document.querySelector(s);
const a = $('#audio'), root = document.documentElement;
const KEY = 'np-state';
const S = Object.assign({ title: 'Traccia demo', sub: 'In ascolto su iPhone', cover: '', src: 'demo', dur: 0 },
  JSON.parse(localStorage.getItem(KEY) || '{}'));
if (S.src.startsWith('blob:')) S.src = 'demo'; // i file locali non sopravvivono al riavvio
const timer = { t: 0, playing: false };
let demoUrl;

/* ---------- utilità ---------- */
const isTimer = () => !S.src;
const cur = () => isTimer() ? timer.t : a.currentTime || 0;
const dur = () => isTimer() ? S.dur : (isFinite(a.duration) ? a.duration : S.dur);
const playing = () => isTimer() ? timer.playing : !a.paused;
const fmt = s => { s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60);
  return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s % 60).padStart(2, '0'); };
const parseDur = v => v.split(':').reverse().reduce((t, x, i) => t + (parseInt(x) || 0) * 60 ** i, 0);
const save = () => localStorage.setItem(KEY, JSON.stringify(S));

function demoWav() { // traccia demo: arpeggio sinusoidale, 24 s
  const sr = 16000, n = sr * 24, b = new DataView(new ArrayBuffer(44 + n * 2));
  const w = (o, s) => [...s].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); b.setUint32(4, 36 + n * 2, true); w(8, 'WAVEfmt '); b.setUint32(16, 16, true);
  b.setUint16(20, 1, true); b.setUint16(22, 1, true); b.setUint32(24, sr, true); b.setUint32(28, sr * 2, true);
  b.setUint16(32, 2, true); b.setUint16(34, 16, true); w(36, 'data'); b.setUint32(40, n * 2, true);
  const f = [261.6, 329.6, 392, 523.3, 392, 329.6];
  for (let i = 0; i < n; i++) { const t = i / sr, k = Math.floor(t / .5) % 6, e = Math.exp(-(t % .5) * 5);
    b.setInt16(44 + i * 2, Math.sin(2 * Math.PI * f[k] * t) * e * 9000, true); }
  return URL.createObjectURL(new Blob([b], { type: 'audio/wav' }));
}
function defaultCover() {
  const c = document.createElement('canvas'); c.width = c.height = 600; const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 600, 600); g.addColorStop(0, '#ff7a59'); g.addColorStop(1, '#5b3cc4');
  x.fillStyle = g; x.fillRect(0, 0, 600, 600);
  x.fillStyle = 'rgba(255,255,255,.9)'; x.beginPath(); x.arc(260, 400, 60, 0, 7); x.fill();
  x.fillRect(308, 140, 18, 262); x.beginPath(); x.moveTo(326, 140); x.quadraticCurveTo(420, 170, 410, 260); x.lineTo(326, 220); x.fill();
  return c.toDataURL('image/jpeg', .85);
}
function loadCover(file) {
  return new Promise(r => { const i = new Image(); i.onload = () => { const c = document.createElement('canvas'), s = Math.min(i.width, i.height);
    c.width = c.height = 600; c.getContext('2d').drawImage(i, (i.width - s) / 2, (i.height - s) / 2, s, s, 0, 0, 600, 600);
    r(c.toDataURL('image/jpeg', .85)); }; i.src = URL.createObjectURL(file); });
}
function tint(src) { // colori dominanti -> sfondo sfocato adattivo
  const i = new Image(); i.onload = () => { const c = document.createElement('canvas'); c.width = c.height = 2;
    const x = c.getContext('2d'); x.drawImage(i, 0, 0, 2, 2); const d = x.getImageData(0, 0, 2, 2).data;
    root.style.setProperty('--c1', `rgb(${d[0]},${d[1]},${d[2]})`); root.style.setProperty('--c2', `rgb(${d[12]},${d[13]},${d[14]})`); };
  i.src = src;
}

/* ---------- barre (scrubber e volume) ---------- */
function bar(el, cb) {
  const o = { drag: false, p: 0, draw: p => el.querySelector('i').style.width = p * 100 + '%' };
  const v = e => { const r = el.getBoundingClientRect(); return o.p = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)); };
  el.onpointerdown = e => { o.drag = true; el.setPointerCapture(e.pointerId); el.classList.add('on'); o.draw(v(e)); cb(o.p, false); };
  el.onpointermove = e => { if (o.drag) { o.draw(v(e)); cb(o.p, false); } };
  el.onpointerup = el.onpointercancel = e => { if (!o.drag) return; o.drag = false; el.classList.remove('on'); cb(v(e), true); };
  return o;
}
const sb = bar($('#scrub'), (p, end) => { if (end) seek(p * dur()); });
const vb = bar($('#vol'), p => { a.volume = p; localStorage.setItem('np-vol', p); }); // iOS Safari ignora audio.volume
const vol0 = parseFloat(localStorage.getItem('np-vol') ?? .6); a.volume = vol0; vb.draw(vol0);

/* ---------- riproduzione ---------- */
function seek(t) {
  t = Math.min(Math.max(0, t), dur() || 0);
  if (isTimer()) timer.t = t; else a.currentTime = t;
  posState();
}
function toggle() {
  if (isTimer()) { if (!S.dur) return openSheet(); if (timer.t >= S.dur) timer.t = 0; timer.playing = !timer.playing; }
  else a.paused ? a.play().catch(() => {}) : a.pause();
  posState();
}
function setSource() {
  timer.t = 0; timer.playing = false;
  if (S.src === 'demo') a.src = demoUrl ||= demoWav();
  else if (S.src) a.src = S.src;
  else { a.pause(); a.removeAttribute('src'); a.load(); }
}
['play', 'pause', 'ended', 'loadedmetadata', 'seeked'].forEach(ev => a.addEventListener(ev, posState));

/* ---------- Media Session (schermata di blocco) ---------- */
function posState() {
  if (!('mediaSession' in navigator)) return;
  const ms = navigator.mediaSession; ms.playbackState = playing() ? 'playing' : 'paused';
  try { if (dur() > 0) ms.setPositionState({ duration: dur(), position: Math.min(cur(), dur()), playbackRate: 1 }); } catch {}
}
function meta() {
  if (!('mediaSession' in navigator)) return;
  navigator.mediaSession.metadata = new MediaMetadata({ title: S.title, artist: S.sub, artwork: [{ src: $('#cover').src, sizes: '600x600' }] });
}
if ('mediaSession' in navigator) {
  const h = (n, f) => { try { navigator.mediaSession.setActionHandler(n, f); } catch {} };
  h('play', toggle); h('pause', toggle);
  h('seekbackward', () => seek(cur() - 15)); h('seekforward', () => seek(cur() + 15));
  h('seekto', d => seek(d.seekTime));
}

/* ---------- interfaccia ---------- */
function paintMeta() {
  const empty = !S.src && !S.dur;
  $('#title').textContent = empty ? 'Non in riproduzione' : S.title;
  $('#sub').textContent = empty ? '' : S.sub;
  const cv = S.cover || (S.cover = defaultCover());
  $('#cover').src = cv; tint(cv); meta();
}
function render() {
  const d = dur(), t = sb.drag ? sb.p * d : cur();
  $('#card').classList.toggle('playing', playing());
  $('#tl').textContent = d ? fmt(t) : '--:--';
  $('#tr').textContent = d ? '-' + fmt(d - t) : '--:--';
  if (!sb.drag) sb.draw(d ? Math.min(1, t / d) : 0);
}
let last = performance.now();
(function tick(now) {
  const dt = (now - last) / 1000; last = now;
  if (isTimer() && timer.playing) { timer.t += dt; if (timer.t >= S.dur) { timer.t = S.dur; timer.playing = false; posState(); } }
  render(); requestAnimationFrame(tick);
})(last);

$('#play').onclick = toggle;
$('#back').onclick = () => seek(cur() - 15);
$('#fwd').onclick = () => seek(cur() + 15);

/* ---------- sheet ---------- */
const scrim = $('#scrim');
const close = () => { document.querySelectorAll('.sheet').forEach(s => s.classList.remove('open')); scrim.classList.remove('on'); };
const open = id => { $(id).classList.add('open'); scrim.classList.add('on'); };
scrim.onclick = close;
function openSheet() {
  $('#fTitle').value = S.title; $('#fSub').value = S.sub; $('#fDur').value = S.dur ? fmt(S.dur) : '';
  $('#fUrl').value = /^https?:/.test(S.src) ? S.src : ''; $('#fTimer').checked = !S.src; open('#sheet');
}
$('#more').onclick = openSheet;
$('#save').onclick = async () => {
  const file = $('#fAudio').files[0], url = $('#fUrl').value.trim(), cov = $('#fCover').files[0];
  S.title = $('#fTitle').value.trim() || 'Senza titolo'; S.sub = $('#fSub').value.trim();
  S.dur = parseDur($('#fDur').value.trim());
  const old = S.src;
  if ($('#fTimer').checked) S.src = '';
  else if (file) { S.src = URL.createObjectURL(file); if (S.title === 'Traccia demo') S.title = file.name.replace(/\.[^.]+$/, ''); }
  else if (url) S.src = url;
  else if (!S.src) S.src = 'demo';
  if (cov) S.cover = await loadCover(cov);
  if (S.src !== old) setSource();
  if (!S.src && !S.dur) S.dur = 180; // il timer ha bisogno di una durata
  save(); paintMeta(); posState(); close();
};

/* ---------- AirPlay ---------- */
$('#airBtn').onclick = () => { $('#dev').value = S.sub.replace(/^In ascolto su /, ''); open('#airSheet'); };
$('#chips').onclick = e => { if (e.target.tagName === 'BUTTON') $('#dev').value = e.target.textContent; };
$('#sysPick').onclick = () => a.webkitShowPlaybackTargetPicker ? a.webkitShowPlaybackTargetPicker() : alert('Selettore di sistema non disponibile qui: usa il Centro di Controllo.');
$('#airOk').onclick = () => { const d = $('#dev').value.trim(); if (d) { S.sub = 'In ascolto su ' + d; save(); paintMeta(); } close(); };

/* ---------- avvio ---------- */
setSource(); paintMeta();
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js');
