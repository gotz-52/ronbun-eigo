// Importers for web articles, subtitles and plain text
import { textToParas } from './text.js';

export const CATS = { paper: '論文', news: 'ニュース', article: '記事・ブログ', movie: '映画・ドラマ', other: 'その他' };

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
