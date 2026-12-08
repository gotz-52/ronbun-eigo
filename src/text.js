// Section detection, tokenization, sentence extraction
const SEC_RE = /^(?:\d+\.?\s*)?(abstract|summary|background|introduction|methods?|materials and methods|patients and methods|study design|results|findings|discussion|conclusions?|interpretation|limitations|references|acknowledg(?:e)?ments?|funding|objectives?|design|setting|participants|interventions?|main outcomes? and measures?|measurements|importance|context|purpose|aims?)\s*[:.]?$/i;
const SEC_MAP = { abstract: '抄録', summary: '抄録', background: '背景', introduction: '序論', importance: '背景', context: '背景', objective: '目的', objectives: '目的', purpose: '目的', aim: '目的', aims: '目的', method: '方法', methods: '方法', 'materials and methods': '方法', 'patients and methods': '方法', 'study design': '方法', design: '方法', setting: '方法', participants: '方法', intervention: '方法', interventions: '方法', 'main outcomes and measures': '方法', 'main outcome and measures': '方法', measurements: '方法', results: '結果', findings: '結果', discussion: '考察', limitations: '考察', conclusion: '結論', conclusions: '結論', interpretation: '結論', references: '文献', acknowledgments: '謝辞', acknowledgements: '謝辞', acknowledgment: '謝辞', funding: '謝辞' };
export function sectionOf(line) {
  const t = line.trim();
  if (t.length > 45) return null;
  const m = t.match(SEC_RE);
  if (!m) return null;
  return SEC_MAP[m[1].toLowerCase()] || null;
}
export const SECTIONS = ['抄録', '背景', '序論', '目的', '方法', '結果', '考察', '結論', '本文'];

// Turn plain text (pasted) into paragraphs with sections
export function textToParas(text) {
  const blocks = text.replace(/\r/g, '').split(/\n\s*\n/).map((b) => b.replace(/-\n(?=[a-z])/g, '').replace(/\s*\n\s*/g, ' ').trim()).filter(Boolean);
  const paras = []; let sec = '本文';
  for (const b of blocks) {
    const s = sectionOf(b);
    if (s) { sec = s; continue; }
    const m = b.match(/^([A-Z][A-Za-z ]{2,40}):\s+(.*)$/);
    if (m && sectionOf(m[1])) { sec = sectionOf(m[1]); paras.push({ sec, text: m[2] }); continue; }
    paras.push({ sec, text: b });
  }
  return paras;
}

export const TOKEN_RE = /[A-Za-z](?:[A-Za-z'’-]*[A-Za-z])?/g;
export function countWords(paras) {
  let n = 0;
  for (const p of paras) n += (p.text.match(TOKEN_RE) || []).length;
  return n;
}

const ABBR = /(?:\b(?:et al|e\.g|i\.e|vs|Fig|Figs|No|Dr|approx|ca|cf|Ref|Eq|Tab|Suppl|min|max)\.)$/i;
// sentence ranges within a paragraph
export function sentences(text) {
  const out = []; let start = 0;
  const re = /[.!?](?=\s+[A-Z(\[“"0-9])/g; let m;
  while ((m = re.exec(text))) {
    const end = m.index + 1;
    const chunk = text.slice(start, end);
    if (ABBR.test(chunk) || /\b[A-Z]\.$/.test(chunk)) continue;
    out.push([start, end]);
    start = end; while (text[start] === ' ') start++;
  }
  if (start < text.length) out.push([start, text.length]);
  return out;
}
export function sentenceAt(text, pos) {
  for (const [a, b] of sentences(text)) if (pos >= a && pos < b) return text.slice(a, b).trim();
  return text.trim();
}
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Mechanical chunk boundaries for slash reading (a rough guide, not a parser).
// Returns a Set of token offsets (in `text`) before which a slash goes.
const BRK_PREP = new Set(['in', 'on', 'at', 'for', 'with', 'without', 'from', 'by', 'during', 'after', 'before', 'among', 'between', 'within', 'into', 'through', 'over', 'under', 'versus', 'vs', 'across', 'despite', 'regarding', 'according', 'compared', 'including', 'following', 'until', 'since', 'than', 'via']);
const BRK_CONJ = new Set(['which', 'who', 'whom', 'whose', 'where', 'when', 'that', 'whereas', 'while', 'although', 'though', 'because', 'if', 'whether', 'unless', 'but', 'so', 'as']);
export function chunkBreaks(text) {
  const out = new Set(); let since = 99, prevEnd = 0, prevTok = '';
  for (const m of text.matchAll(TOKEN_RE)) {
    const w = m[0].toLowerCase(); const gap = text.slice(prevEnd, m.index);
    const afterPunct = /[,;:(]/.test(gap) || /[)]\s*$/.test(gap);
    const sentStart = prevEnd === 0 || /[.!?]\s*$/.test(gap);
    let brk = false;
    if (!sentStart && since >= 2) {
      if (afterPunct) brk = true;
      else if (BRK_CONJ.has(w) && !(w === 'that' && /^(so|such|than|of|in|to|and|or)$/.test(prevTok))) brk = true;
      else if (BRK_PREP.has(w) && since >= 3 && !/^(as|than|to|up|out|off|of|compared|according|due|prior|along|together|associated|consistent|related|based|treated|combined)$/.test(prevTok)) brk = true;
      else if (w === 'to' && since >= 3 && /^(order|due|able|likely|unlikely|aimed|designed|used|needed|required)$/.test(prevTok)) brk = true;
      else if (/^(and|or)$/.test(w) && since >= 5) brk = true;
    }
    if (brk) { out.add(m.index); since = 0; }
    since++; prevEnd = m.index + m[0].length; prevTok = w;
  }
  return out;
}
