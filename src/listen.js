// Listening: podcasts (RSS) and local audio files, with speed control and synced transcripts.
import { all, get, put, del, uid, getMeta, setMeta } from './db.js';
import { countWords } from './text.js';
import { coverage } from './words.js';
import { parseFeed, fetchText, parseCuesTimed, parseSubtitles } from './importers.js';
import { $, $$, esc, setTitle, toast, confirmBox, fmtDate, fmtClock, modal, closeModal } from './ui.js';

const back = (h = '#learn', l = '学ぶ') => `<a class="btn sm ghost topb" href="${h}">‹ ${l}</a>`;
let P = null; // current player state
let podCat = 'all';
document.addEventListener('visibilitychange', () => { if (document.hidden && P) P.flush(); });
export function leaveListen() {
  if (!P) return; const p = P; P = null;
  clearInterval(p.h); try { p.audio.pause(); } catch {}
  p.flush();
}

// ---------- podcast list / search ----------
function itunesSearch(term) {
  // Apple's Search API via JSONP (works without CORS). Sends only the search words to Apple.
  return new Promise((res, rej) => {
    const cb = 'itcb' + Date.now(); const s = document.createElement('script');
    const t = setTimeout(() => { cleanup(); rej(new Error('検索できませんでした（オフライン？）')); }, 10000);
    const cleanup = () => { clearTimeout(t); delete window[cb]; s.remove(); };
    window[cb] = (j) => { cleanup(); res(j.results || []); };
    s.onerror = () => { cleanup(); rej(new Error('検索できませんでした')); };
    s.src = `https://itunes.apple.com/search?media=podcast&limit=15&term=${encodeURIComponent(term)}&callback=${cb}`;
    document.head.appendChild(s);
  });
}
async function subscribe(feed, hint = {}) {
  const useReader = await getMeta('useReader', false);
  const f = parseFeed(await fetchText(feed, { useReader }));
  const pods = (await all('notes')).filter((n) => n.type === 'pod');
  const old = pods.find((p) => p.feed === feed);
  const rec = { ...(old || { id: uid(), type: 'pod', pos: {}, done: {} }), feed, title: f.title || hint.title, image: f.image || hint.image || '', episodes: f.episodes, fetchedAt: Date.now() };
  await put('notes', rec); return rec;
}
export async function renderListen(view) {
  setTitle('リスニング', back());
  const pods = (await all('notes')).filter((n) => n.type === 'pod').sort((a, b) => (b.lastAt || b.fetchedAt) - (a.lastAt || a.fetchedAt));
  const cats = [...new Set(pods.map((p) => p.cat).filter(Boolean))].sort();
  const shown = podCat === 'all' ? pods : pods.filter((p) => (p.cat || '') === (podCat === 'none' ? '' : podCat));
  const hist = pods.flatMap((p) => Object.entries(p.hist || {}).map(([id, h]) => ({ ...h, id, pod: p }))).sort((a, b) => (b.last || 0) - (a.last || 0)).slice(0, 30);
  const useReader = await getMeta('useReader', false);
  view.innerHTML = `<section class="pad">
    <h2>ポッドキャスト</h2>
    <form id="psf" class="row"><input id="pst" placeholder="番組を検索（例：emergency medicine, NEJM, 6 Minute English）"><button class="btn">検索</button></form>
    <p class="muted small">検索語はAppleの検索サービスに送られます。</p>
    <div id="psr"></div>
    <details><summary>RSSのURLで登録する</summary><form id="pff" class="row"><input id="pfu" type="url" placeholder="https://…/feed.xml" required><button class="btn">登録</button></form></details>
    <label class="chk small"><input type="checkbox" id="rdr2" ${useReader ? 'checked' : ''}> 直接読めないRSSは読み取りサービス（r.jina.ai）を使う（URLが外部に送られます）</label>
    <p id="pmsg" class="muted small" role="status"></p>
    <h3>登録した番組</h3>
    ${pods.length ? `<div class="chips" id="pcats"><button class="chip ${podCat === 'all' ? 'on' : ''}" data-c="all">すべて ${pods.length}</button>${cats.map((c) => `<button class="chip ${podCat === c ? 'on' : ''}" data-c="${esc(c)}">${esc(c)} ${pods.filter((p) => p.cat === c).length}</button>`).join('')}${pods.some((p) => !p.cat) && cats.length ? `<button class="chip ${podCat === 'none' ? 'on' : ''}" data-c="none">未分類</button>` : ''}</div>` : ''}
    <ul class="list">${shown.map((p) => `<li><a class="grow" href="#pod-${p.id}"><div class="dt">${esc(p.title)}</div><div class="muted small">${p.cat ? `<span class="ktag">${esc(p.cat)}</span> ` : ''}${p.episodes.length}話 · 最新 ${p.episodes[0]?.date ? fmtDate(p.episodes[0].date) : '–'} · 聞いた ${Object.keys(p.hist || {}).length}話</div></a><button class="btn sm ghost" data-cat="${p.id}">分類</button><button class="x" data-del="${p.id}" aria-label="登録解除">×</button></li>`).join('') || '<li class="muted">登録した番組はまだありません</li>'}</ul>
    <datalist id="catlist">${['医学・救急', '医学ニュース', '英語学習', 'ニュース', '雑談・カルチャー', ...cats].filter((v, i, a) => a.indexOf(v) === i).map((c) => `<option value="${esc(c)}">`).join('')}</datalist>
    ${hist.length ? `<h3>視聴履歴</h3><ul class="list">${hist.map((h) => `<li><a class="grow" href="#pod-${h.pod.id}"><div>${h.done ? '✓ ' : ''}${esc(h.title)}</div><div class="muted small">${esc(h.pod.title)} · ${fmtDate(h.last)}に聞いた · 合計 ${fmtClock((h.sec || 0) * 1000)}${!h.done && h.pod.pos?.[h.id] ? ` · 続き ${fmtClock(h.pod.pos[h.id] * 1000)}` : ''}</div></a></li>`).join('')}</ul>` : ''}
  </section>
  <section class="pad"><h2>手元の音声ファイル</h2>
    <p class="muted small">mp3などの音声と、あれば字幕（.vtt / .srt）を選ぶと、字幕を見ながら聞けます。字幕は読み物としても保存できます。</p>
    <label class="btn ghost file">音声ファイルを選ぶ<input type="file" id="lfa" accept="audio/*,video/mp4" hidden></label>
    <label class="btn ghost file">字幕ファイル（任意）<input type="file" id="lfs" accept=".vtt,.srt,text/vtt" hidden></label>
    <div id="lfp"></div></section>`;
  const msg = (t) => ($('#pmsg').textContent = t);
  $('#rdr2').onchange = (e) => setMeta('useReader', e.target.checked);
  $('#psf').onsubmit = async (e) => {
    e.preventDefault(); const t = $('#pst').value.trim(); if (!t) return;
    $('#psr').innerHTML = '<p class="muted">検索中…</p>';
    try {
      const rs = (await itunesSearch(t)).filter((r) => r.feedUrl);
      $('#psr').innerHTML = `<ul class="list">${rs.map((r, i) => `<li><div class="grow"><div class="dt">${esc(r.collectionName)}</div><div class="muted small">${esc(r.artistName || '')} · ${esc(r.primaryGenreName || '')}</div></div><button class="btn sm" data-i="${i}">登録</button></li>`).join('') || '<li class="muted">見つかりませんでした</li>'}</ul>`;
      $('#psr').onclick = async (ev) => {
        const b = ev.target.closest('[data-i]'); if (!b) return; const r = rs[+b.dataset.i];
        b.disabled = true; msg('番組を読み込み中…');
        try { const p = await subscribe(r.feedUrl, { title: r.collectionName, image: r.artworkUrl100 }); location.hash = '#pod-' + p.id; }
        catch (err) { msg(err.message); b.disabled = false; }
      };
    } catch (err) { $('#psr').innerHTML = `<p class="ngc">${esc(err.message)}</p>`; }
  };
  $('#pff').onsubmit = async (e) => { e.preventDefault(); msg('読み込み中…'); try { const p = await subscribe($('#pfu').value.trim()); location.hash = '#pod-' + p.id; } catch (err) { msg(err.message); } };
  $('#pcats') && ($('#pcats').onclick = (e) => { const b = e.target.closest('[data-c]'); if (b) { podCat = b.dataset.c; renderListen(view); } });
  $$('[data-cat]').forEach((b) => (b.onclick = async () => {
    const p = pods.find((x) => x.id === b.dataset.cat);
    const box = modal(`<h3>分類</h3><p class="muted small">${esc(p.title)}</p><input id="pcat" list="catlist2" value="${esc(p.cat || '')}" placeholder="例：医学・救急"><datalist id="catlist2">${$('#catlist').innerHTML}</datalist><div class="row end" style="margin-top:10px"><button class="btn ghost" data-a="n">やめる</button><button class="btn" data-a="y">保存</button></div>`);
    box.onclick = async (e) => { const a = e.target.dataset.a; if (!a) return; if (a === 'y') { p.cat = $('#pcat', box).value.trim(); await put('notes', p); } closeModal(); renderListen(view); };
  }));
  $$('[data-del]').forEach((b) => (b.onclick = async () => { if (await confirmBox('この番組の登録を解除しますか', '解除')) { await del('notes', b.dataset.del); renderListen(view); } }));
  let audioFile = null, subText = '';
  const local = async () => {
    if (!audioFile) return;
    const cues = subText ? parseCuesTimed(subText) : [];
    player($('#lfp'), { src: URL.createObjectURL(audioFile), title: audioFile.name, cues, subText, save: null });
  };
  $('#lfa').onchange = (e) => { audioFile = e.target.files[0]; local(); };
  $('#lfs').onchange = async (e) => { const f = e.target.files[0]; if (!f) return; subText = await f.text(); local(); };
}

// ---------- one podcast ----------
export async function renderPod(view, id) {
  let p = await get('notes', id); if (!p) { view.innerHTML = '<p class="pad">見つかりません</p>'; return; }
  setTitle(p.title, back('#listen', '番組一覧'));
  const draw = () => {
    view.innerHTML = `<div id="pp"></div><section class="pad"><div class="row wrap"><button class="btn sm ghost" id="prf">更新</button><span class="muted small">${fmtDate(p.fetchedAt)}に取得</span></div>
      <ul class="list" id="eps">${p.episodes.map((e, i) => `<li><button class="grow linkrow" data-i="${i}"><div class="dt">${p.done?.[e.id] ? '✓ ' : ''}${esc(e.title)}</div><div class="muted small">${e.date ? fmtDate(e.date) : ''}${e.dur ? ' · ' + esc(fmtDur(e.dur)) : ''}${p.pos?.[e.id] ? ` · 続き ${fmtClock(p.pos[e.id] * 1000)}` : ''}${e.tr ? ' · 字幕あり' : ''}</div></button></li>`).join('') || '<li class="muted">エピソードがありません</li>'}</ul></section>`;
    $('#prf').onclick = async () => { try { p = await subscribe(p.feed); draw(); toast('更新しました'); } catch (err) { toast(err.message, 4000); } };
    $('#eps').onclick = (e) => { const b = e.target.closest('[data-i]'); if (b) play(p.episodes[+b.dataset.i]); };
  };
  const play = async (ep) => {
    leaveListen();
    p.lastAt = Date.now(); await put('notes', p);
    player($('#pp'), { src: ep.url, title: ep.title, dur: ep.dur ? fmtDur(ep.dur) : '', offs: p.offs?.[ep.id] || null,
      saveOffs: async (anchors) => { const cur = (await get('notes', p.id)) || p; cur.offs = { ...(cur.offs || {}), [ep.id]: anchors }; p = cur; await put('notes', cur); }, start: p.pos?.[ep.id] || 0, show: p.title, tr: ep.tr,
      save: async (sec, ended, heard = 0) => {
        const cur = (await get('notes', p.id)) || p;
        cur.pos = { ...(cur.pos || {}), [ep.id]: ended ? 0 : Math.floor(sec) }; if (ended) cur.done = { ...(cur.done || {}), [ep.id]: 1 };
        const h = (cur.hist || {})[ep.id] || { title: ep.title, date: ep.date, first: Date.now(), sec: 0 };
        cur.hist = { ...(cur.hist || {}), [ep.id]: { ...h, title: ep.title, last: Date.now(), sec: (h.sec || 0) + heard, done: !!(ended || h.done) } };
        p = cur; await put('notes', cur);
      } });
    window.scrollTo(0, 0);
  };
  draw();
}
const fmtDur = (d) => (/^\d+$/.test(d) ? fmtClock(+d * 1000) : d);

// ---------- player ----------
function player(box, o) {
  leaveListen();
  const rates = [0.75, 0.9, 1, 1.25, 1.5];
  box.innerHTML = `<section class="pad player"><div class="dt">${esc(o.title)}</div>${o.show ? `<div class="muted small">${esc(o.show)}</div>` : ''}
    <audio id="au" src="${esc(o.src)}" preload="metadata" controls></audio>
    <div class="muted small" id="aufile">音声ファイル：${esc(decodeURIComponent((o.src.split('?')[0].split('/').pop() || '')).slice(0, 60))}${o.dur ? ` · RSS上の長さ ${esc(o.dur)}` : ''}</div>
    <div class="row wrap"><button class="btn sm ghost" data-s="-10">−10秒</button><button class="btn sm ghost" data-s="10">+10秒</button>
      <span class="chips" style="margin:0">${rates.map((r) => `<button class="chip ${r === 1 ? 'on' : ''}" data-r="${r}">${r}x</button>`).join('')}</span></div>
    ${o.tr ? '<button class="btn sm ghost" id="trl">字幕を読み込む</button>' : ''}
    <div id="cues" class="cues"></div><div id="cuea"></div></section>`;
  const au = $('#au', box);
  let listened = 0, saveTick = 0, unsaved = 0; const t0 = Date.now();
  const flush = async (ended = false) => {
    const n = listened; listened = 0; const hs = unsaved; unsaved = 0;
    if (o.save) o.save(au.currentTime || 0, ended, hs);
    if (n >= 30) { const ms = n * 1000; await put('sessions', { id: uid(), kind: 'listen', title: '🎧 ' + o.title, start: t0, end: Date.now(), ms, words: 0, wpm: null, comp: null, unknown: 0 }); }
  };
  P = { audio: au, flush, h: setInterval(() => { if (!au.paused) { listened++; unsaved++; if (++saveTick % 15 === 0 && o.save) { const hs = unsaved; unsaved = 0; o.save(au.currentTime, false, hs); } } }, 1000) };
  au.addEventListener('playing', () => { if (o.save) o.save(au.currentTime || 0, false, 0); }, { once: true });
  getMeta('listenRate', 1).then((r) => { au.playbackRate = r; $$('[data-r]', box).forEach((x) => x.classList.toggle('on', +x.dataset.r === r)); });
  au.addEventListener('loadedmetadata', () => { if (o.start && o.start < au.duration - 5) au.currentTime = o.start; }, { once: true });
  au.addEventListener('pause', () => flush());
  au.addEventListener('ended', () => flush(true));
  au.play().catch(() => {});
  box.onclick = async (e) => {
    const s = e.target.closest('[data-s]'); if (s) au.currentTime = Math.max(0, au.currentTime + +s.dataset.s);
    const r = e.target.closest('[data-r]'); if (r) { au.playbackRate = +r.dataset.r; $$('[data-r]', box).forEach((x) => x.classList.toggle('on', x === r)); setMeta('listenRate', +r.dataset.r); }
    const c = e.target.closest('[data-t]');
    if (c && aligning) { const st = +c.dataset.t; const v = au.currentTime - st; anchors = [...anchors.filter((a) => a.s !== st), { s: st, off: v }].sort((a, b) => a.s - b.s); aligning = false; offChanged(); toast(`この行から後を${v >= 0 ? '+' : ''}${v.toFixed(1)}秒ずらしました`); }
    else if (c) { const st = +c.dataset.t; au.currentTime = Math.max(0, st + offAt(st)); au.play().catch(() => {}); }
    const so = e.target.closest('[data-off]');
    if (so) { const cs = curStart(); const a = [...anchors].reverse().find((x) => x.s <= cs); if (a) a.off += +so.dataset.off; else anchors.unshift({ s: 0, off: +so.dataset.off }); offChanged(); }
    if (e.target.id === 'offreset') { anchors = []; offChanged(); }
    if (e.target.id === 'align') { aligning = !aligning; offUi(); }
    if (e.target.id === 'trl') {
      e.target.disabled = true;
      try { const t = await fetchText(o.tr, { useReader: await getMeta('useReader', false) }); showCues(parseCuesTimed(t), t); e.target.remove(); }
      catch (err) { toast(err.message, 4000); e.target.disabled = false; }
    }
    if (e.target.id === 'cuesave') {
      const paras = parseSubtitles(o.subRaw || ''); if (countWords(paras) < 10) return toast('字幕から英文を取り出せませんでした');
      const doc = { id: uid(), createdAt: Date.now(), title: o.title, source: o.show || '音声の字幕', paras, kind: 'file', cat: 'listen', wordCount: countWords(paras) };
      doc.coverage = (await coverage(paras)).known; await put('docs', doc); toast('読み物に保存しました（読む → 音声）', 3500);
    }
  };
  // subtitle offsets: anchors [{s: cue start, off: seconds}] apply from that cue onward (ads can be inserted mid-episode)
  let anchors = (o.offs || []).map((a) => ({ ...a })), aligning = false, curIdx = -1, cuesRef = [];
  const offAt = (st) => { let v = 0; for (const a of anchors) if (a.s <= st) v = a.off; return v; };
  const curStart = () => cuesRef[curIdx]?.start ?? 0;
  const offChanged = () => { offUi(); if (o.saveOffs) o.saveOffs(anchors); };
  const offUi = () => { const el = $('#offv', box); const off = offAt(curStart()); if (el) el.textContent = `字幕のずれ ${off >= 0 ? '+' : ''}${off.toFixed(1)}秒${anchors.length > 1 ? `（${anchors.length}か所で調整）` : ''}`; const a = $('#align', box); if (a) { a.classList.toggle('on', aligning); a.textContent = aligning ? '今聞こえている行をタップ' : '行をタップして合わせる'; } };
  const showCues = (cues, raw) => {
    o.subRaw = raw;
    if (!cues.length) { $('#cues', box).innerHTML = '<p class="muted small">字幕を読み取れませんでした</p>'; return; }
    $('#cues', box).innerHTML = cues.map((c) => `<p class="tcue" data-t="${c.start}">${esc(c.text)}</p>`).join('');
    cuesRef = cues;
    $('#cues', box).insertAdjacentHTML('beforebegin', `<div class="row wrap small" id="offbar"><span id="offv"></span><button class="chip" data-off="-2">−2秒</button><button class="chip" data-off="2">+2秒</button><button class="chip" id="align">行をタップして合わせる</button><button class="chip" id="offreset">リセット</button><button class="chip" id="osmode">1回聞きチェック</button></div><p class="muted small" id="dainote" hidden></p><div id="ospanel"></div>`);
    offUi();
    // 1回聞きチェック: hide the transcript, stop every 30 s, rate how much was understood on one listen, then reveal that part
    let osOn = false, segStart = 0, segEnd = 0, replayTo = 0, osRec = null;
    const SEG = 30;
    const els0 = () => $$('#cues .tcue', box);
    const hideAll = (on) => els0().forEach((x) => x.classList.toggle('oshide', on));
    $('#osmode', box).onclick = (e) => {
      osOn = !osOn; e.target.classList.toggle('on', osOn); hideAll(osOn); $('#ospanel', box).innerHTML = '';
      segStart = au.currentTime; replayTo = 0;
      if (osOn) toast('字幕を隠しました。30秒ごとに止まるので、1回でどのくらい分かったかを答えてください', 4000);
    };
    au.addEventListener('seeked', () => { if (osOn && !replayTo) segStart = au.currentTime; });
    au.addEventListener('timeupdate', () => {
      if (!osOn || au.paused) return;
      if (replayTo) { if (au.currentTime >= replayTo) { replayTo = 0; au.pause(); } return; }
      if (au.currentTime - segStart < SEG) return;
      au.pause(); segEnd = au.currentTime;
      const pn = $('#ospanel', box);
      pn.innerHTML = `<div class="note"><p><b>今の30秒、1回でどのくらい分かりましたか？</b></p><div class="grid3"><button class="btn r1" data-os="0">ほとんど</button><button class="btn r2" data-os="50">一部</button><button class="btn r4" data-os="100">ほぼ分かった</button></div></div>`;
      pn.onclick = async (ev) => {
        const b = ev.target.closest('[data-os]');
        if (b) {
          const v = +b.dataset.os;
          if (!osRec) osRec = { id: uid(), type: 'oneshot', src: 'pod', title: o.title, show: o.show || '', at: Date.now(), n: 0, sum: 0 };
          osRec.n++; osRec.sum += v; osRec.first = Math.round(osRec.sum / osRec.n); osRec.at = Date.now();
          await put('notes', osRec);
          cuesRef.forEach((c, i) => { const t = c.start + offAt(c.start); if (t >= segStart - 1 && t < segEnd + 0.5) els0()[i]?.classList.remove('oshide'); });
          pn.innerHTML = `<div class="note small">字幕を出しました（1回目 ${v}%・この回の平均 ${osRec.first}%）。<div class="row wrap" style="margin-top:6px"><button class="btn sm ghost" id="osrep">もう一度聞く（30秒戻る）</button><button class="btn sm" id="osnext">続きを聞く</button></div></div>`;
        }
        if (ev.target.id === 'osrep') { replayTo = segEnd; au.currentTime = segStart; au.play().catch(() => {}); }
        if (ev.target.id === 'osnext') { pn.innerHTML = ''; replayTo = 0; if (au.currentTime < segEnd) au.currentTime = segEnd; segStart = segEnd; au.play().catch(() => {}); }
      };
    });
    const chk = () => {
      const last = cues[cues.length - 1].end; const extra = au.duration - last;
      if (!(au.duration && extra > 25)) return;
      const n = $('#dainote', box); n.hidden = false;
      if (!anchors.length) {
        anchors = [{ s: 0, off: Math.round(extra) }]; offChanged();
        n.textContent = `音声が字幕より${Math.round(extra)}秒長いため、冒頭に広告が入っていると見なして字幕を自動で+${Math.round(extra)}秒ずらしました。途中や最後に広告が入る番組ではずれが残るので、ずれた所で「行をタップして合わせる」を使ってください（その行から後だけ直ります）。`;
      } else n.textContent = '前回のずれ（自動で決めたものか、自分で合わせたもの）を使っています。合わないときは「行をタップして合わせる」か「リセット」を使ってください。';
    };
    if (au.readyState >= 1) chk(); else au.addEventListener('loadedmetadata', chk, { once: true });
    $('#cuea', box).innerHTML = '<button class="btn sm ghost" id="cuesave">字幕を読み物として保存（単語を調べて復習に入れる）</button>';
    const els = $$('#cues .tcue', box); let cur = -1;
    au.addEventListener('timeupdate', () => {
      const t = au.currentTime; const i = cues.findIndex((c) => { const v = t - offAt(c.start); return v >= c.start && v < c.end; });
      if (i !== cur && i >= 0) { els[cur]?.classList.remove('on'); els[i].classList.add('on'); cur = i; curIdx = i; offUi(); const list = $('#cues', box); list.scrollTop = els[i].offsetTop - list.offsetTop - 60; }
    });
  };
  if (o.cues && o.cues.length) showCues(o.cues, o.subText);
}
