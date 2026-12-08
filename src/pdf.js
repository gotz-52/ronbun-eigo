import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { sectionOf } from './text.js';
pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

export async function openPdf(blob) {
  const data = new Uint8Array(await blob.arrayBuffer());
  return pdfjs.getDocument({ data, isEvalSupported: false }).promise;
}

// Extract paragraphs with sections from a PDF
export async function extractPdf(blob, onProgress) {
  const pdf = await openPdf(blob);
  const pages = [];
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const tc = await page.getTextContent();
    const lines = [];
    let cur = null;
    for (const it of tc.items) {
      if (!('str' in it)) continue;
      const x = it.transform[4], y = it.transform[5], h = Math.abs(it.transform[3]) || it.height || 10;
      if (!cur || Math.abs(cur.y - y) > h * 0.5 || x < cur.x2 - h * 2) {
        if (cur && cur.text.trim()) lines.push(cur);
        cur = { x, y, h, x2: x + it.width, text: it.str };
      } else {
        const gap = x - cur.x2;
        cur.text += (gap > h * 0.15 && !cur.text.endsWith(' ') && !it.str.startsWith(' ') ? ' ' : '') + it.str;
        cur.x2 = x + it.width;
      }
      if (it.hasEOL && cur) { if (cur.text.trim()) lines.push(cur); cur = null; }
    }
    if (cur && cur.text.trim()) lines.push(cur);
    pages.push(lines);
    onProgress && onProgress(p, pdf.numPages);
  }
  // drop running headers/footers: lines repeating on many pages
  const norm = (t) => t.trim().toLowerCase().replace(/\d+/g, '#');
  const freq = new Map();
  for (const lines of pages) for (const k of new Set(lines.map((l) => norm(l.text)))) freq.set(k, (freq.get(k) || 0) + 1);
  const minRep = Math.max(3, Math.ceil(pages.length * 0.4));
  const paras = []; let sec = '本文'; let buf = ''; let title = '';
  const flush = () => { const t = buf.replace(/\s+/g, ' ').trim(); if (t.length > 1) paras.push({ sec, text: t }); buf = ''; };
  let inRefs = false;
  for (const lines of pages) {
    const hs = lines.map((l) => l.h).sort((a, b) => a - b);
    const bodyH = hs[Math.floor(hs.length / 2)] || 10;
    let prev = null;
    for (const l of lines) {
      const t = l.text.trim();
      if (pages.length >= 3 && (freq.get(norm(t)) || 0) >= minRep) continue;
      if (/^\d{1,4}$/.test(t)) continue;
      if (!title && l.h > bodyH * 1.3 && t.length > 15) title = t;
      const s = sectionOf(t);
      if (s) { flush(); sec = s; inRefs = s === '文献'; prev = l; continue; }
      if (inRefs) { prev = l; continue; }
      const gap = prev ? prev.y - l.y : 0;
      const newPara = prev && (gap > l.h * 1.9 || gap < -l.h * 3 || Math.abs(l.h - prev.h) > 1.5);
      if (newPara) flush();
      if (buf.endsWith('-') && /^[a-z]/.test(t)) buf = buf.slice(0, -1) + t;
      else buf += (buf ? ' ' : '') + t;
      prev = l;
    }
  }
  flush();
  if (title) { const i = paras.findIndex((x) => x.text.startsWith(title)); if (i >= 0 && i < 3) { paras[i].text = paras[i].text.slice(title.length).trim(); if (!paras[i].text) paras.splice(i, 1); } }
  return { paras: paras.filter((p) => p.sec !== '文献' && p.sec !== '謝辞'), numPages: pdf.numPages, title };
}

export async function renderPage(pdf, n, canvas, width) {
  const page = await pdf.getPage(n);
  const v1 = page.getViewport({ scale: 1 });
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const scale = (width / v1.width) * dpr;
  const vp = page.getViewport({ scale });
  canvas.width = vp.width; canvas.height = vp.height;
  canvas.style.width = width + 'px'; canvas.style.height = (vp.height / dpr) + 'px';
  await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
}
