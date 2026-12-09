// Importers for web articles, subtitles and plain text
import { textToParas } from './text.js';

export const CATS = { paper: '論文', news: 'ニュース', article: '記事・ブログ', movie: '映画・ドラマ', listen: '音声・ポッドキャスト', other: 'その他' };

const words = (t) => (t.match(/[A-Za-z]+/g) || []).length;

function htmlToDoc(html, url) {
  const d = new DOMParser().parseFromString(html, 'text/html');
  d.querySelectorAll('script,style,noscript,nav,header,footer,aside,form,figure,iframe').forEach((n) => n.remove());
  const title = d.querySelector('meta[property="og:title"]')?.content || d.querySelector('h1')?.textContent || d.title || url;
  const root = d.querySelector('article') || d.querySelector('main') || d.body;
  const paras = [...root.querySelectorAll('p, h2, h3, li')].map((p) => p.textContent.replace(/\s+/g, ' ').trim()).filter((t) => words(t) >= 8);
  return { title: title.trim(), paras: paras.map((text) => ({ sec: '本文', text })) };
}
function mdToDoc(md, url) {
  let title = (md.match(/^Title:\s*(.+)$/m) || [])[1] || url;
  const body = md.includes('Markdown Content:') ? md.slice(md.indexOf('Markdown Content:') + 17) : md;
  const clean = body.replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[*_`>#]+/g, ' ');
  const paras = clean.split(/\n\s*\n/).map((b) => b.replace(/\s+/g, ' ').trim()).filter((t) => words(t) >= 8 && !/^(share|sign up|subscribe|advertisement)/i.test(t));
  return { title: title.trim(), paras: paras.map((text) => ({ sec: '本文', text })) };
}
// try the page directly (works only if the site allows it), then the reader service if allowed
export async function fetchArticle(url, { useReader }) {
  if (!/^https?:\/\//i.test(url)) throw new Error('http(s)で始まるURLを入れてください');
  try {
    const r = await fetch(url, { mode: 'cors' });
    if (r.ok) { const doc = htmlToDoc(await r.text(), url); if (doc.paras.length >= 2) return doc; }
  } catch { /* blocked by CORS: fall through */ }
  if (!useReader) throw new Error('このサイトはアプリから直接読み込めませんでした。「読み取りサービスを使う」をオンにするか、本文をコピーして貼り付けてください');
  const r = await fetch('https://r.jina.ai/' + url, { headers: { Accept: 'text/plain' } });
  if (!r.ok) throw new Error(`読み取りサービスで取得できませんでした（${r.status}）`);
  const doc = mdToDoc(await r.text(), url);
  if (doc.paras.length < 1) throw new Error('本文を取り出せませんでした。本文をコピーして貼り付けてください');
  return doc;
}

// .srt / .vtt subtitles -> paragraphs of ~6 cues
export function parseSubtitles(text) {
  const cues = text.replace(/\r/g, '').replace(/^﻿/, '').split(/\n\s*\n/).map((block) => block.split('\n')
    .filter((l) => l.trim() && !/^\d+$/.test(l.trim()) && !l.includes('-->') && !/^(WEBVTT|NOTE|STYLE|Kind:|Language:)/.test(l.trim()))
    .map((l) => l.replace(/<[^>]+>/g, '').replace(/\{[^}]*\}/g, '').replace(/^[-–]\s*/, '').trim()).join(' ').trim()).filter(Boolean);
  const paras = [];
  for (let i = 0; i < cues.length; i += 6) paras.push({ sec: '字幕', text: cues.slice(i, i + 6).map((c) => (/[.!?…"]$/.test(c) ? c : c + ' /')).join(' ').replace(/ \/$/, '') });
  return paras;
}
export function fileToDoc(name, text) {
  if (/\.(srt|vtt)$/i.test(name)) return { title: name.replace(/\.(srt|vtt)$/i, ''), paras: parseSubtitles(text), cat: 'movie', source: '字幕ファイル' };
  return { title: name.replace(/\.txt$/i, ''), paras: textToParas(text), cat: 'other', source: 'テキストファイル' };
}

// timed cues for synced transcripts: [{start, end, text}] (seconds)
const tsec = (t) => { const m = t.trim().replace(',', '.').split(':').map(Number); return m.length === 3 ? m[0] * 3600 + m[1] * 60 + m[2] : m[0] * 60 + m[1]; };
export function parseCuesTimed(text) {
  const out = [];
  for (const block of text.replace(/\r/g, '').replace(/^﻿/, '').split(/\n\s*\n/)) {
    const lines = block.split('\n'); const i = lines.findIndex((l) => l.includes('-->')); if (i < 0) continue;
    const [a, b] = lines[i].split('-->'); const t = lines.slice(i + 1).join(' ').replace(/<[^>]+>/g, '').replace(/\{[^}]*\}/g, '').replace(/\s+/g, ' ').trim();
    if (t) out.push({ start: tsec(a), end: tsec(b.trim().split(/\s/)[0]), text: t });
  }
  return out;
}
// podcast RSS -> {title, image, episodes:[{id,title,date,url,dur,tr,trType}]}
export function parseFeed(xml) {
  const d = new DOMParser().parseFromString(xml, 'text/xml');
  if (d.querySelector('parsererror') && !d.querySelector('item')) throw new Error('RSSとして読めませんでした');
  const q = (el, sel) => el.getElementsByTagName(sel)[0];
  const ch = q(d, 'channel') || d;
  const eps = [...d.getElementsByTagName('item')].slice(0, 40).map((it) => {
    const enc = q(it, 'enclosure'); const trs = [...it.getElementsByTagName('podcast:transcript')];
    const tr = trs.find((x) => /vtt|srt/i.test(x.getAttribute('type') || '')) || null;
    return { id: (q(it, 'guid')?.textContent || enc?.getAttribute('url') || '').trim(), title: q(it, 'title')?.textContent?.trim() || '', date: Date.parse(q(it, 'pubDate')?.textContent || '') || 0,
      url: enc?.getAttribute('url') || '', dur: q(it, 'itunes:duration')?.textContent || '', tr: tr?.getAttribute('url') || '', trType: tr?.getAttribute('type') || '' };
  }).filter((e) => e.url);
  return { title: q(ch, 'title')?.textContent?.trim() || 'ポッドキャスト', image: q(ch, 'itunes:image')?.getAttribute('href') || q(ch, 'url')?.textContent || '', episodes: eps };
}
export async function fetchText(url, { useReader }) {
  try { const r = await fetch(url, { mode: 'cors' }); if (r.ok) return await r.text(); } catch { /* CORS */ }
  if (!useReader) throw new Error('アプリから直接読み込めませんでした（配信元が許可していない可能性）。「読み取りサービスを使う」をオンにして再試行できます');
  const r = await fetch('https://r.jina.ai/' + url, { headers: { 'X-Return-Format': 'html', Accept: 'text/plain' } });
  if (!r.ok) throw new Error(`読み取りサービスで取得できませんでした（${r.status}）`);
  return r.text();
}
