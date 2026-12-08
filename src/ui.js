import { esc } from './text.js';
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export { esc };
export function toast(msg, ms = 2200) {
  const t = $('#toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(t._h); t._h = setTimeout(() => (t.hidden = true), ms);
}
export function sheet(html) {
  const s = $('#sheet'); s.innerHTML = `<div class="grab"></div>${html}`; s.hidden = false; s.scrollTop = 0;
  return s;
}
export function closeSheet() { const s = $('#sheet'); s.hidden = true; s.innerHTML = ''; }
export function modal(html) {
  const m = $('#modal'); m.innerHTML = `<div class="box">${html}</div>`; m.hidden = false;
  return m.firstElementChild;
}
export function closeModal() { const m = $('#modal'); m.hidden = true; m.innerHTML = ''; }
export function confirmBox(msg, ok = 'OK') {
  return new Promise((res) => {
    const b = modal(`<p>${esc(msg)}</p><div class="row end"><button class="btn ghost" data-a="n">やめる</button><button class="btn" data-a="y">${esc(ok)}</button></div>`);
    b.onclick = (e) => { const a = e.target.dataset.a; if (a) { closeModal(); res(a === 'y'); } };
  });
}
export function setTitle(t, extra = '') { $('#vtitle').textContent = t; $('#topx').innerHTML = extra; }
export function speak(text, rate) {
  if (!('speechSynthesis' in window)) return toast('この端末は読み上げに対応していません');
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text); u.lang = 'en-US'; u.rate = rate || 0.9;
  const v = speechSynthesis.getVoices().find((x) => /^en[-_]US/i.test(x.lang)) || speechSynthesis.getVoices().find((x) => /^en/i.test(x.lang));
  if (v) u.voice = v;
  speechSynthesis.speak(u);
}
export function download(name, data, type) {
  const blob = data instanceof Blob ? data : new Blob([data], { type });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
export const fmtMin = (ms) => { const m = Math.round(ms / 60000); return m < 60 ? `${m}分` : `${Math.floor(m / 60)}時間${m % 60}分`; };
export const fmtClock = (ms) => { const s = Math.floor(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
export const fmtDate = (t) => { const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()}`; };
