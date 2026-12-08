import { textToParas } from './text.js';
const EU = 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils/'; const TOOL = '&tool=eigo-pwa';
const LABEL = { BACKGROUND: '背景', INTRODUCTION: '背景', IMPORTANCE: '背景', OBJECTIVE: '目的', OBJECTIVES: '目的', AIMS: '目的', PURPOSE: '目的', METHODS: '方法', DESIGN: '方法', SETTING: '方法', PARTICIPANTS: '方法', INTERVENTIONS: '方法', MEASUREMENTS: '方法', RESULTS: '結果', FINDINGS: '結果', CONCLUSIONS: '結論', CONCLUSION: '結論', INTERPRETATION: '結論', DISCUSSION: '考察' };

export async function fetchAbstract(input) {
  let id = input.trim();
  if (!/^\d{5,9}$/.test(id)) {
    const doi = id.replace(/^https?:\/\/(dx\.)?doi\.org\//i, '');
    const r = await fetch(`${EU}esearch.fcgi?db=pubmed&retmode=json${TOOL}&term=${encodeURIComponent(doi + '[doi]')}`);
    const j = await r.json();
    id = j.esearchresult && j.esearchresult.idlist && j.esearchresult.idlist[0];
    if (!id) throw new Error('このDOIはPubMedで見つかりませんでした');
  }
  const r = await fetch(`${EU}efetch.fcgi?db=pubmed&retmode=xml${TOOL}&id=${id}`);
  const xml = new DOMParser().parseFromString(await r.text(), 'text/xml');
  const art = xml.querySelector('PubmedArticle');
  if (!art) throw new Error('PMIDが見つかりませんでした');
  const title = (art.querySelector('ArticleTitle')?.textContent || '').trim();
  const journal = art.querySelector('ISOAbbreviation')?.textContent || '';
  const year = art.querySelector('PubDate Year')?.textContent || art.querySelector('PubDate MedlineDate')?.textContent?.slice(0, 4) || '';
  const parts = [...art.querySelectorAll('Abstract AbstractText')];
  if (!parts.length) throw new Error('この論文には抄録がありません');
  const paras = parts.map((p) => {
    const lab = (p.getAttribute('NlmCategory') || p.getAttribute('Label') || '').toUpperCase();
    return { sec: LABEL[lab] || '抄録', label: p.getAttribute('Label') || '', text: p.textContent.replace(/\s+/g, ' ').trim() };
  });
  return { title, source: `PMID ${id}${journal ? ' · ' + journal : ''}${year ? ' ' + year : ''}`, pmid: id, paras };
}
export function pastedToDoc(title, text) {
  return { title: title || text.trim().slice(0, 60), source: '貼り付け', paras: textToParas(text) };
}
