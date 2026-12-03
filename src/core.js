'use strict';
const compact = value => String(value || '').replace(/\s+/g, ' ').trim();
const matchText = text => String(text || '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
const AFFILIATION_PLACEHOLDER_RE = /^(?:none|n\/a|na|unknown|not specified|null|无|未知|暂无|未注明)$/i;
function normalizeAffiliations(list) {
  const rawList = Array.isArray(list) ? list : (typeof list === 'string' ? [list] : []);
  const seen = new Set();
  const result = [];
  for (const raw of rawList) {
    if (typeof raw !== 'string') continue;
    let item = raw
      .replace(/\S+@\S+/g, ' ')
      .replace(/https?:\/\/\S+/gi, ' ');
    item = compact(item)
      .replace(/^(?:[*†‡§¶]+\s*|\d+[.):]\s+|\d+\s+(?=[A-Za-z\u4e00-\u9fff]))/, '')
      .replace(/[,;.:]+$/, '');
    item = compact(item);
    if (!item || item.length < 2 || item.length > 160) continue;
    if (/^[\d\s\p{P}\p{S}]+$/u.test(item)) continue;
    if (AFFILIATION_PLACEHOLDER_RE.test(item)) continue;
    const key = matchText(item);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    result.push(item);
    if (result.length >= 12) break;
  }
  return result;
}
function paperFolder(value) {
  const folder=String(value||'').trim().replace(/\/+$/,'');
  if(!folder||/^[\/\\]|[\\:\x00-\x1f]/.test(folder)||folder.split('/').some(part=>!part||part==='.'||part==='..'||part.startsWith('.')))throw new Error('请填写仓库内的相对目录。');
  return folder;
}
function translationEndpoint(value) {
  let url;
  try{url=new URL(String(value||'').trim());}catch{throw new Error('请填写有效的翻译服务 Base URL。');}
  if(url.username||url.password||url.search||url.hash)throw new Error('Base URL 不能包含凭据、查询参数或片段。');
  const local=['localhost','127.0.0.1','[::1]'].includes(url.hostname);
  if(url.protocol!=='https:'&&!(local&&url.protocol==='http:'))throw new Error('翻译服务需使用 HTTPS；仅本机接口允许 HTTP。');
  return url.href.replace(/\/+$/,'')+'/chat/completions';
}
function parseInput(input) {
  let value = String(input || '').trim();
  const arxivPattern = /^(?:\d{4}\.\d{4,5}|[a-z-]+(?:\.[A-Z]{2})?\/\d{7})(?:v\d+)?$/i;
  const doi = value.replace(/^doi:\s*/i, '').replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '');
  if (/^10\.\d{4,9}\/\S+$/i.test(doi)) {
    const normalized = decodeURIComponent(doi);
    const arxivDoi = /^10\.48550\/arxiv\.(.+)$/i.exec(normalized);
    if (arxivDoi) return parseInput(arxivDoi[1]);
    return { kind: 'doi', id: normalized, url: 'https://doi.org/' + normalized };
  }
  if (arxivPattern.test(value.replace(/^arxiv:\s*/i, ''))) {
    const id = value.replace(/^arxiv:\s*/i, '');
    return { kind: 'arxiv', id, url: 'https://arxiv.org/abs/' + id };
  }
  let url;
  try { url = new URL(value); } catch { throw new Error('请输入 arXiv 链接、IEEE Xplore 论文链接或 DOI。'); }
  if (!['https:', 'http:'].includes(url.protocol)) throw new Error('只支持 HTTP／HTTPS 论文链接。');
  if (/^(?:export\.)?arxiv\.org$/i.test(url.hostname)) {
    const id = decodeURIComponent(url.pathname.replace(/^\/(?:abs|pdf|html)\//, '').replace(/\.pdf$/, '').replace(/\/$/, ''));
    if (arxivPattern.test(id)) return parseInput(id);
  }
  if (url.hostname === 'ieeexplore.ieee.org') {
    const id = /\/(?:document|abstract\/document)\/(\d+)/.exec(url.pathname)?.[1] || url.searchParams.get('arnumber');
    if (id && /^\d+$/.test(id)) return { kind: 'ieee', id, url: 'https://ieeexplore.ieee.org/document/' + id };
  }
  throw new Error('当前支持 arXiv、IEEE Xplore 和 DOI；其他出版社请粘贴 DOI。');
}
const canonicalArxiv = id => String(id || '').replace(/v\d+$/i, '').toLowerCase();
const canonicalDoi = doi => String(doi || '').replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '').trim().toLowerCase();
function samePaper(frontmatter, source, metadata = {}) {
  return !!((source.kind === 'arxiv' && (canonicalArxiv(frontmatter['arXiv']) === canonicalArxiv(source.id) || canonicalDoi(frontmatter.DOI) === '10.48550/arxiv.' + canonicalArxiv(source.id))) ||
    (canonicalDoi(metadata.doi || (source.kind === 'doi' ? source.id : '')) && canonicalDoi(frontmatter.DOI) === canonicalDoi(metadata.doi || source.id)) ||
    (frontmatter['原文链接'] === source.url) ||
    (metadata.arxiv && canonicalArxiv(frontmatter['arXiv']) === canonicalArxiv(metadata.arxiv)));
}
function safeName(text, max = 90) {
  const name = compact(text).replace(/[<>:"/\\|?*\x00-\x1f\[\]#^]/g, '-').replace(/[. ]+$/g, '').slice(0, max).trim();
  return name && name !== '.' && name !== '..' ? name : 'Paper';
}
function htmlText(html, parseDocument) {
  const doc = parseDocument(String(html || ''), 'text/html');
  return compact(doc.body?.textContent || doc.documentElement?.textContent || '');
}
function metaValues(doc, name) {
  return Array.from(doc.querySelectorAll('meta')).filter(el => (el.getAttribute('name') || el.getAttribute('property') || '').toLowerCase() === name.toLowerCase()).map(el => el.getAttribute('content')).filter(Boolean);
}
function parseArxivHtml(html, id, parseDocument) {
  const doc = parseDocument(html, 'text/html');
  const get = name => metaValues(doc, name)[0] || '';
  const title = compact(get('citation_title'));
  if (!title) throw new Error('arXiv 页面没有返回论文信息，可能正在限流，请稍后重试。');
  const meta = { title, authors: metaValues(doc, 'citation_author').map(compact), affiliations: [], published: get('citation_date').replace(/\//g, '-'),
    abstract: compact(doc.querySelector('blockquote.abstract')?.textContent?.replace(/^\s*Abstract:\s*/i, '') || get('description')),
    doi: get('citation_doi'), arxiv: id, venue: 'arXiv', url: 'https://arxiv.org/abs/' + id,
    candidates: [{ url: 'https://arxiv.org/pdf/' + id, version: 'arXiv 预印本' }] };
  const fullText = doc.querySelector?.('.full-text');
  if (fullText?.querySelectorAll) {
    let htmlUrl = '';
    for (const link of Array.from(fullText.querySelectorAll('a[href]'))) {
      const href = link.getAttribute?.('href') || '';
      if (link.getAttribute?.('id') === 'latexml-download-link' || /\/html\//i.test(href)) {
        try { htmlUrl = new URL(href, 'https://arxiv.org').href; break; } catch {}
      }
    }
    meta.htmlAvailable = !!htmlUrl;
    meta.htmlUrl = htmlUrl;
  }
  return meta;
}
function parseArxivAtom(xml, id, parseDocument) {
  const doc = parseDocument(xml, 'application/xml');
  const entry = doc.getElementsByTagName('entry')[0];
  if (!entry || doc.getElementsByTagName('parsererror').length) throw new Error('arXiv API 暂未返回有效论文信息。');
  return fromArxivEntry(entry, id);
}
function fromArxivEntry(entry, id) {
  const get = name => compact(entry.getElementsByTagName(name)[0]?.textContent);
  const title = get('title');
  if (!title || /^Error$/i.test(title)) throw new Error('未找到该 arXiv 论文。');
  const rawAffiliations = typeof entry.getElementsByTagNameNS === 'function'
    ? Array.from(entry.getElementsByTagNameNS('http://arxiv.org/schemas/atom', 'affiliation')).map(a => compact(a?.textContent))
    : [];
  const affiliations = normalizeAffiliations(rawAffiliations);
  return { title, authors: Array.from(entry.getElementsByTagName('author')).map(a => compact(a.getElementsByTagName('name')[0]?.textContent)),
    affiliations, _affiliationsSource: affiliations.length ? 'arxiv-atom' : '',
    published: get('published').slice(0, 10), abstract: get('summary'), doi: compact(entry.getElementsByTagNameNS('http://arxiv.org/schemas/atom', 'doi')[0]?.textContent),
    arxiv: id, venue: 'arXiv', url: 'https://arxiv.org/abs/' + id,
    candidates: [{ url: 'https://arxiv.org/pdf/' + id, version: 'arXiv 预印本' }] };
}
function fromCrossref(work, parseDocument) {
  if (!work || !work.title?.[0]) throw new Error('DOI 未返回有效的标题信息。');
  const parts = (work['published-online'] || work['published-print'] || work.published || work.issued)?.['date-parts']?.[0] || [];
  const published = parts.map((n, i) => i ? String(n).padStart(2, '0') : String(n)).join('-');
  const candidates = (work.link || []).filter(l => l['content-type'] === 'application/pdf').map(l => ({ url: l.URL, version: l['content-version'] || '出版来源 PDF' }));
  const url = work.URL || 'https://doi.org/' + work.DOI;
  const ieee = /ieeexplore\.ieee\.org\/(?:document|abstract\/document)\/(\d+)/.exec((work.resource?.primary?.URL || '') + ' ' + url);
  if (ieee) candidates.push({ url: 'https://ieeexplore.ieee.org/stampPDF/getPDF.jsp?tp=&arnumber=' + ieee[1], version: '出版社正式版' });
  const affiliations = normalizeAffiliations(
    (work.author || []).flatMap(a => (Array.isArray(a?.affiliation) ? a.affiliation : []).map(x => htmlText(x?.name || '', parseDocument)))
  );
  return { title: htmlText(work.title[0], parseDocument), authors: (work.author || []).map(a => compact([a.given, a.family].filter(Boolean).join(' ') || a.name)),
    affiliations, _affiliationsSource: affiliations.length ? 'crossref' : '',
    published, doi: work.DOI, venue: work['container-title']?.[0] || '', abstract: htmlText(work.abstract || '', parseDocument), url, candidates };
}
function reconstructOpenAlexAbstract(invertedIndex) {
  if (!invertedIndex || typeof invertedIndex !== 'object') return '';
  const words = [];
  for (const [token, positions] of Object.entries(invertedIndex)) {
    if (!Array.isArray(positions)) continue;
    for (const pos of positions) {
      const idx = Number(pos);
      if (Number.isInteger(idx) && idx >= 0 && idx <= 5000) words[idx] = token;
    }
  }
  return compact(words.filter(Boolean).join(' '));
}
async function enrichFromOpenAlex(meta, request) {
  const doi = canonicalDoi(meta?.doi) || (meta?.arxiv ? '10.48550/arxiv.' + canonicalArxiv(meta.arxiv) : '');
  if (!doi || meta._openAlexEnriched) return;
  try {
    const response = await request('https://api.openalex.org/works/' + encodeURIComponent('https://doi.org/' + doi), 15000);
    const work = response?.json;
    if (!work || typeof work !== 'object') return;
    if (!meta.abstract && work.abstract_inverted_index) {
      const recovered = reconstructOpenAlexAbstract(work.abstract_inverted_index);
      if (recovered) {
        meta.abstract = recovered;
        meta.abstractSource = work.id || ('https://doi.org/' + doi);
      }
    }
    const authorships = Array.isArray(work.authorships) ? work.authorships : [];
    const insts = normalizeAffiliations(
      authorships.flatMap(a => (Array.isArray(a?.institutions) ? a.institutions : []).map(i => i?.display_name))
    );
    if (insts.length) {
      meta.affiliations = insts;
      meta._affiliationsSource = 'openalex-institutions';
    } else if (!normalizeAffiliations(meta.affiliations).length) {
      const raws = normalizeAffiliations(
        authorships.flatMap(a => Array.isArray(a?.raw_affiliation_strings) ? a.raw_affiliation_strings : [])
      );
      if (raws.length) {
        meta.affiliations = raws;
        meta._affiliationsSource = 'openalex-raw';
      }
    }
    if (!Array.isArray(meta.candidates)) meta.candidates = [];
    const pdfUrls = [];
    if (work.best_oa_location?.pdf_url) pdfUrls.push(work.best_oa_location.pdf_url);
    if (work.open_access?.oa_url && (!work.best_oa_location || /\.pdf(?:$|\?)/i.test(work.open_access.oa_url))) {
      pdfUrls.push(work.open_access.oa_url);
    }
    for (const loc of Array.isArray(work.locations) ? work.locations : []) {
      if (loc?.pdf_url) pdfUrls.push(loc.pdf_url);
    }
    for (const rawUrl of pdfUrls) {
      try {
        const parsed = new URL(rawUrl);
        if (['https:', 'http:'].includes(parsed.protocol)) {
          meta.candidates.push({ url: parsed.href, version: '公开全文（OpenAlex）' });
        }
      } catch {}
    }
  } catch { /* OpenAlex 暂不可用时，继续沿用已有元数据。 */ }
  finally { meta._openAlexEnriched = true; }
}
async function fetchMetadata(source, request, parseDocument, fallbackDoi = '') {
  if (source.kind === 'arxiv') {
    try { return parseArxivHtml((await request(source.url)).text, source.id, parseDocument); }
    catch { return parseArxivAtom((await request('https://export.arxiv.org/api/query?id_list=' + encodeURIComponent(source.id))).text, source.id, parseDocument); }
  }
  let doi = source.kind === 'doi' ? source.id : fallbackDoi;
  if (!doi) {
    try {
      const html = (await request(source.url)).text;
      const doc = parseDocument(html, 'text/html');
      doi = metaValues(doc, 'citation_doi')[0] || /["']doi["']\s*:\s*["'](10\.[^"']+)["']/i.exec(html)?.[1];
    } catch { /* IEEE 页面受限时，用户可提供页面上显示的 DOI。 */ }
  }
  if (!doi) throw new Error('IEEE 页面暂时无法读取 DOI。请把论文 DOI 填入“补充 DOI”后重试；无需重新输入标签。');
  const parsed = parseInput(doi);
  if (parsed.kind !== 'doi') return fetchMetadata(parsed, request, parseDocument);
  const data = (await request('https://api.crossref.org/works/' + encodeURIComponent(parsed.id))).json;
  const meta = fromCrossref(data.message, parseDocument);
  meta.url = source.url;
  if (source.kind === 'ieee') meta.candidates.unshift({url:'https://ieeexplore.ieee.org/stampPDF/getPDF.jsp?tp=&arnumber=' + source.id,version:'出版社正式版'});
  if (!meta.abstract) await enrichFromOpenAlex(meta, request);
  return meta;
}
function matchArxivEntry(xml, meta, parseDocument) {
  const doc = parseDocument(xml, 'application/xml');
  for (const entry of Array.from(doc.getElementsByTagName('entry'))) {
    const url = compact(entry.getElementsByTagName('id')[0]?.textContent);
    let source;try { source = parseInput(url); } catch { continue; }
    if (source.kind !== 'arxiv') continue;
    const candidate = fromArxivEntry(entry, source.id);
    const titleMatches = matchText(candidate.title) === matchText(meta.title);
    const authorMatches = meta.authors?.some(a => candidate.authors.some(b => matchText(a) === matchText(b)));
    const doiMatches = meta.doi && candidate.doi && canonicalDoi(meta.doi) === canonicalDoi(candidate.doi);
    // 相同标题和至少一位完整作者都一致，或 DOI 一致，才采用预印本。
    if (doiMatches || (titleMatches && authorMatches)) return candidate;
  }
  return null;
}
async function enrichFromArxiv(meta, request, parseDocument) {
  if (meta.arxiv || meta._arxivEnriched || !parseDocument) return;
  const title = compact(meta.title).replace(/["\\]/g, ' ');
  try {
    const response = await request('https://export.arxiv.org/api/query?search_query=' + encodeURIComponent('ti:"' + title + '"') + '&max_results=5');
    const candidate = matchArxivEntry(response.text, meta, parseDocument);
    if (!candidate) return;
    meta.arxiv = candidate.arxiv;
    meta.candidates.push(...candidate.candidates);
    if (!meta.abstract && candidate.abstract) { meta.abstract = candidate.abstract;meta.abstractSource = candidate.url; }
  } catch { /* arXiv 暂不可用时，仍继续尝试已知的出版来源。 */ }
  finally { meta._arxivEnriched = true; }
}
async function openPdfCandidates(meta, request, parseDocument) {
  await Promise.all([
    enrichFromArxiv(meta, request, parseDocument),
    enrichFromOpenAlex(meta, request)
  ]);
  const candidates = [...meta.candidates];
  if (meta.doi && !meta.arxiv) {
    try {
      const data = (await request('https://api.semanticscholar.org/graph/v1/paper/DOI:' + encodeURIComponent(meta.doi) + '?fields=openAccessPdf')).json;
      if (data.openAccessPdf?.url) candidates.push({url:data.openAccessPdf.url,version:'公开全文（版本待核对）'});
    } catch { /* 开放全文检索不可用时，仍尝试已知的 PDF 地址。 */ }
  }
  return candidates.filter((c, i, arr) => c.url && arr.findIndex(x => x.url === c.url) === i);
}
function figureScore(caption, url, paperTitle = '') {
  const normalizedUrl = String(url || '').replace(/[_-]+/g, ' ');
  const text = (caption + ' ' + url + ' ' + normalizedUrl).toLowerCase();
  let score = 0;
  for (const [pattern, weight] of [[/\bframework\b/,3],[/\boverview\b/,4],[/\barchitecture\b/,4],[/\bpipeline\b/,3],[/\bproposed\b/,1],[/network (?:structure|design)/,2],[/system[_-]overview/,3]]) if(pattern.test(text))score+=weight;
  if (/^(?:fig(?:ure)?\.?\s*\d+\s*[:.\u2013-]?\s*)?(?:system overview|system architecture)\s*[.:]/i.test(caption.trim())) score += 4;
  if(/\bschematic overview\b/.test(caption.toLowerCase()))score+=3;
  if (/\b(?:ablation|comparison|benchmark|performance|trajectories|results)\b/.test(caption.toLowerCase()))score-=3;
  // A named overview is stronger evidence than incidental words later in its caption.
  const method = /^([^:：]{2,60})[:：]/.exec(paperTitle)?.[1].trim().toLowerCase();
  const subject = /^(?:(?:fig(?:ure)?\.?\s*[\d.]+\s*[:.\u2013-]?\s*))?(?:an?\s+)?(?:schematic\s+)?overview of\s+([^.!?]+)/i.exec(caption.trim())?.[1].trim().toLowerCase();
  if (method && subject === method) score += 6;
  return score;
}
function parseFigureCandidates(html, pageUrl, parseDocument, paperTitle = '') {
  const doc = parseDocument(html, 'text/html');
  const candidates=[];
  for(const figure of Array.from(doc.querySelectorAll('figure'))){
    const captionEl=figure.querySelector('figcaption');
    if(!captionEl)continue;
    // arXiv MathML stores the displayed symbols and their TeX annotation together.
    for(const math of captionEl.querySelectorAll('math')){
      const tex=compact(math.getAttribute('alttext')) || compact(math.querySelector('annotation[encoding="application/x-tex" i]')?.textContent);
      if(tex)math.replaceWith('$'+tex+'$');
      else for(const annotation of math.querySelectorAll('annotation, annotation-xml'))annotation.remove();
    }
    const caption=compact(captionEl.textContent);
    if(!caption)continue;
    const images=Array.from(figure.querySelectorAll('img')).map(image=>{
      const src=image.getAttribute('src')||image.getAttribute('data-src');
      if(!src)return null;
      try{const url=new URL(src,pageUrl);return ['https:','http:'].includes(url.protocol)?url.href:null;}catch{return null;}
    }).filter(Boolean);
    if(images.length!==1)continue;
    const number=/^(?:Fig\.?|Figure)\s*([\d.]+)/i.exec(caption)?.[1]||'';
    candidates.push({url:images[0],caption,number,pageUrl,anchor:figure.getAttribute('id')||'',score:figureScore(caption,images[0],paperTitle)});
  }
  return candidates.sort((a,b)=>b.score-a.score);
}
function automaticFigure(candidates) {
  const first=candidates[0];
  return first&&first.score>=5&&(!candidates[1]||first.score-candidates[1].score>=2)?first:null;
}
const MAX_ARCHIVE_BYTES = 80 * 1024 * 1024;
const MAX_UNPACKED_BYTES = 200 * 1024 * 1024;
const MAX_TAR_ENTRIES = 5000;
const MAX_FIGURE_BYTES = 20 * 1024 * 1024;

async function gunzipBytes(buffer, maxBytes = MAX_UNPACKED_BYTES) {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer || 0);
  if (bytes.length < 2 || bytes[0] !== 0x1f || bytes[1] !== 0x8b) return bytes;
  if (typeof DecompressionStream !== 'function') throw new Error('当前环境不支持 gzip 解压。');
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
  const chunks = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => {});
      throw new Error('源码压缩包解压体积超过限制。');
    }
    chunks.push(value);
  }
  const output = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    output.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return output;
}

function normalizeArchivePath(rawPath) {
  let cleaned = String(rawPath || '').replace(/\\/g, '/').trim();
  while (cleaned.startsWith('./')) cleaned = cleaned.slice(2);
  cleaned = cleaned.replace(/^\/+/, '').replace(/\/{2,}/g, '/');
  if (!cleaned || /[\x00-\x1f]/.test(cleaned)) return '';
  const parts = cleaned.split('/').filter(part => part && part !== '.');
  if (!parts.length || parts.some(part => part === '..')) return '';
  return parts.join('/');
}

function readTarString(bytes, start, end) {
  let stop = start;
  while (stop < end && bytes[stop] !== 0) stop++;
  return new TextDecoder('utf-8').decode(bytes.subarray(start, stop));
}

function parseTarSize(bytes, offset) {
  if (bytes[offset + 124] & 0x80) {
    let size = 0;
    for (let i = 125; i < 136; i++) size = size * 256 + bytes[i];
    return size;
  }
  const raw = readTarString(bytes, offset + 124, offset + 136).trim();
  if (!raw) return 0;
  const parsed = parseInt(raw, 8);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : -1;
}

function validTarHeader(bytes, offset) {
  if (offset + 512 > bytes.length) return false;
  const magic = readTarString(bytes, offset + 257, offset + 263);
  if (magic.startsWith('ustar')) return true;
  const stored = parseInt(readTarString(bytes, offset + 148, offset + 156).trim(), 8);
  if (!Number.isFinite(stored)) return false;
  let sum = 0;
  for (let i = 0; i < 512; i++) sum += i >= 148 && i < 156 ? 32 : bytes[offset + i];
  return sum === stored;
}

function parsePaxPath(bytes) {
  const text = new TextDecoder('utf-8').decode(bytes);
  let pos = 0;
  let found = '';
  while (pos < text.length) {
    const space = text.indexOf(' ', pos);
    if (space < 0) break;
    const len = Number(text.slice(pos, space));
    if (!Number.isFinite(len) || len <= 0) break;
    const record = text.slice(space + 1, pos + len).replace(/\n$/, '');
    if (record.startsWith('path=')) found = record.slice(5);
    pos += len;
  }
  return found;
}

function parseTar(bytes) {
  const files = new Map();
  if (!(bytes instanceof Uint8Array) || bytes.length < 512 || isPdf(bytes)) return files;
  if (!validTarHeader(bytes, 0)) return files;
  let offset = 0;
  let entries = 0;
  let longName = '';
  let paxName = '';
  while (offset + 512 <= bytes.length && entries < MAX_TAR_ENTRIES) {
    let zero = true;
    for (let i = 0; i < 512; i++) {
      if (bytes[offset + i] !== 0) { zero = false; break; }
    }
    if (zero) break;
    entries++;
    const size = parseTarSize(bytes, offset);
    if (size < 0) break;
    const typeByte = bytes[offset + 156];
    const typeflag = typeByte === 0 ? '0' : String.fromCharCode(typeByte);
    const dataStart = offset + 512;
    const dataEnd = Math.min(dataStart + size, bytes.length);
    const padded = Math.ceil(size / 512) * 512;
    if (typeflag === 'L') {
      longName = new TextDecoder('utf-8').decode(bytes.subarray(dataStart, dataEnd)).replace(/\0+$/, '');
      offset = dataStart + padded;
      continue;
    }
    if (typeflag === 'x') {
      const candidate = parsePaxPath(bytes.subarray(dataStart, dataEnd));
      if (candidate) paxName = candidate;
      offset = dataStart + padded;
      continue;
    }
    const name = readTarString(bytes, offset, offset + 100);
    const prefix = readTarString(bytes, offset + 345, offset + 500);
    const rawPath = paxName || longName || (prefix ? prefix + '/' + name : name);
    longName = '';
    paxName = '';
    if ((typeflag === '0' || typeflag === '7') && size <= MAX_FIGURE_BYTES && dataStart + size <= bytes.length) {
      const normPath = normalizeArchivePath(rawPath);
      if (normPath && (/\.(?:tex|png|jpe?g|gif|webp|pdf)$/i.test(normPath) || normPath.toLowerCase() === '00readme.json')) {
        files.set(normPath, bytes.subarray(dataStart, dataStart + size));
      }
    }
    offset = dataStart + padded;
  }
  return files;
}

function stripTexComments(tex) {
  let out = '';
  let i = 0;
  while (i < tex.length) {
    const ch = tex[i];
    if (ch === '\\') {
      out += tex[i] + (tex[i + 1] || '');
      i += 2;
      continue;
    }
    if (ch === '%') {
      while (i < tex.length && tex[i] !== '\n' && tex[i] !== '\r') i++;
      continue;
    }
    out += ch;
    i++;
  }
  return out;
}

function skipWhitespace(text, index) {
  let i = index;
  while (i < text.length && /\s/.test(text[i])) i++;
  return i;
}

function skipBracketArg(text, index) {
  let i = skipWhitespace(text, index);
  if (text[i] !== '[') return { value: '', end: index, found: false };
  const start = i + 1;
  let depth = 1;
  i++;
  while (i < text.length && depth > 0) {
    if (text[i] === '\\') { i += 2; continue; }
    if (text[i] === '[') depth++;
    else if (text[i] === ']') depth--;
    i++;
  }
  if (depth !== 0) return { value: '', end: index, found: false };
  return { value: text.slice(start, i - 1), end: i, found: true };
}

function extractBraceArg(text, index) {
  let i = skipWhitespace(text, index);
  if (text[i] !== '{') return { value: '', end: index, found: false };
  const start = i + 1;
  let depth = 1;
  i++;
  while (i < text.length && depth > 0) {
    if (text[i] === '\\') { i += 2; continue; }
    if (text[i] === '{') depth++;
    else if (text[i] === '}') depth--;
    i++;
  }
  if (depth !== 0) return { value: '', end: index, found: false };
  return { value: text.slice(start, i - 1), end: i, found: true };
}

function stripCommandWithArgs(text, cmd, argCount) {
  let out = '';
  let i = 0;
  const re = new RegExp('\\\\' + cmd + '\\b\\*?', 'g');
  while (i < text.length) {
    re.lastIndex = i;
    const match = re.exec(text);
    if (!match) { out += text.slice(i); break; }
    out += text.slice(i, match.index);
    let pos = re.lastIndex;
    const opt = skipBracketArg(text, pos);
    if (opt.found) pos = opt.end;
    let ok = true;
    for (let a = 0; a < argCount; a++) {
      const arg = extractBraceArg(text, pos);
      if (!arg.found) { ok = false; break; }
      pos = arg.end;
    }
    if (!ok) {
      out += match[0];
      i = re.lastIndex;
    } else {
      i = pos;
    }
  }
  return out;
}

function unwrapCommandKeepLastArg(text, cmd, skipFirstBraceArgs = 0) {
  let out = '';
  let i = 0;
  const re = new RegExp('\\\\' + cmd + '(?![a-zA-Z])', 'g');
  while (i < text.length) {
    re.lastIndex = i;
    const match = re.exec(text);
    if (!match) { out += text.slice(i); break; }
    out += text.slice(i, match.index);
    let pos = re.lastIndex;
    const opt = skipBracketArg(text, pos);
    if (opt.found) pos = opt.end;
    let ok = true;
    for (let a = 0; a < skipFirstBraceArgs; a++) {
      const skipArg = extractBraceArg(text, pos);
      if (!skipArg.found) { ok = false; break; }
      pos = skipArg.end;
    }
    const target = ok ? extractBraceArg(text, pos) : { found: false };
    if (!target.found) {
      out += match[0];
      i = re.lastIndex;
    } else {
      out += target.value;
      i = target.end;
    }
  }
  return out;
}

function cleanTexCaption(raw) {
  const mathTokens = [];
  let text = String(raw || '');
  // Protect inline math ($...$ and \(...\)) so inner LaTeX commands stay intact.
  let protectedText = '';
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '\\' && text[i + 1] === '(') {
      let j = i + 2;
      while (j < text.length && !(text[j] === '\\' && text[j + 1] === ')')) j += text[j] === '\\' ? 2 : 1;
      if (j < text.length) {
        const idx = mathTokens.length;
        mathTokens.push('$' + text.slice(i + 2, j).trim() + '$');
        protectedText += '\uE000PBMATH' + idx + '\uE001';
        i = j + 1;
        continue;
      }
    }
    if (text[i] === '\\') {
      protectedText += text[i] + (text[i + 1] || '');
      i++;
      continue;
    }
    if (text[i] === '$' && text[i + 1] !== '$') {
      let j = i + 1;
      while (j < text.length && text[j] !== '$') j += text[j] === '\\' ? 2 : 1;
      if (j < text.length) {
        const idx = mathTokens.length;
        mathTokens.push('$' + text.slice(i + 1, j).trim() + '$');
        protectedText += '\uE000PBMATH' + idx + '\uE001';
        i = j;
        continue;
      }
    }
    protectedText += text[i];
  }
  text = protectedText;
  text = stripCommandWithArgs(text, 'label', 1);
  text = stripCommandWithArgs(text, 'vspace', 1);
  text = stripCommandWithArgs(text, 'hspace', 1);
  for (let pass = 0; pass < 4; pass++) {
    const before = text;
    for (const cmd of ['textbf', 'textit', 'emph', 'text', 'textrm', 'textsf', 'texttt', 'textsc', 'underline', 'textnormal', 'mbox', 'hbox', 'textup', 'textsl', 'url']) {
      text = unwrapCommandKeepLastArg(text, cmd, 0);
    }
    text = unwrapCommandKeepLastArg(text, 'textcolor', 1);
    text = unwrapCommandKeepLastArg(text, 'href', 1);
    if (text === before) break;
  }
  text = text
    .replace(/\\(?:centering|small|footnotesize|scriptsize|normalsize|noindent|protect)\b/g, ' ')
    .replace(/\\\\(?:\[[^\]]*\])?/g, ' ')
    .replace(/~/g, ' ')
    .replace(/\\&/g, '&')
    .replace(/\\%/g, '%')
    .replace(/\\_/g, '_')
    .replace(/\\#/g, '#')
    .replace(/\\\$/g, '$')
    .replace(/---/g, '—')
    .replace(/--/g, '–')
    .replace(/``|''/g, '"')
    .replace(/[{}]/g, '')
    .replace(/\uE000PBMATH(\d+)\uE001/g, (_, idx) => mathTokens[Number(idx)] || '');
  return compact(text);
}

function findEntryKey(files, rawPath) {
  const norm = normalizeArchivePath(rawPath);
  if (!norm) return '';
  if (files.has(norm)) return norm;
  const lower = norm.toLowerCase();
  for (const key of files.keys()) {
    if (key.toLowerCase() === lower) return key;
  }
  return '';
}

function resolveTexFileKey(files, refPath, currentDir) {
  const cleanRef = String(refPath || '').trim().replace(/^["']|["']$/g, '');
  if (!cleanRef) return '';
  const bases = [];
  if (currentDir) bases.push(currentDir + '/' + cleanRef);
  bases.push(cleanRef);
  for (const base of bases) {
    const candidates = /\.tex$/i.test(base) ? [base] : [base + '.tex', base];
    for (const cand of candidates) {
      const hit = findEntryKey(files, cand);
      if (hit && /\.tex$/i.test(hit)) return hit;
    }
  }
  return '';
}

function expandTexIncludes(files, entryKey, depth = 0, visited = new Set()) {
  if (!entryKey || depth > 10 || visited.has(entryKey)) return '';
  visited.add(entryKey);
  const raw = new TextDecoder('utf-8').decode(files.get(entryKey));
  const clean = stripTexComments(raw);
  const currentDir = entryKey.includes('/') ? entryKey.slice(0, entryKey.lastIndexOf('/')) : '';
  const re = /\\(?:input|include|subfile)\b/g;
  let out = '';
  let i = 0;
  while (i < clean.length) {
    re.lastIndex = i;
    const match = re.exec(clean);
    if (!match) { out += clean.slice(i); break; }
    out += clean.slice(i, match.index);
    const arg = extractBraceArg(clean, re.lastIndex);
    if (!arg.found) {
      out += match[0];
      i = re.lastIndex;
      continue;
    }
    const targetKey = resolveTexFileKey(files, arg.value, currentDir);
    if (targetKey) out += '\n' + expandTexIncludes(files, targetKey, depth + 1, visited) + '\n';
    i = arg.end;
  }
  return out;
}

function selectTopLevelTexKey(files) {
  const readmeKey = findEntryKey(files, '00README.json');
  if (readmeKey) {
    try {
      const json = JSON.parse(new TextDecoder('utf-8').decode(files.get(readmeKey)));
      const top = Array.isArray(json?.sources) ? json.sources.find(s => s?.usage === 'toplevel')?.filename : '';
      const hit = resolveTexFileKey(files, top, '');
      if (hit) return hit;
    } catch {}
  }
  const texKeys = [...files.keys()].filter(k => /\.tex$/i.test(k));
  const candidates = [];
  for (const key of texKeys) {
    const text = new TextDecoder('utf-8').decode(files.get(key));
    if (/\\documentclass\b/.test(text) && /\\begin\{document\}/.test(text)) {
      const isRoot = !key.includes('/');
      const baseName = key.split('/').pop().toLowerCase();
      const preferred = ['main.tex', 'paper.tex', 'ms.tex'].includes(baseName) ? 1 : 0;
      candidates.push({ key, rank: (isRoot ? 10 : 0) + preferred * 5, len: text.length });
    }
  }
  candidates.sort((a, b) => b.rank - a.rank || b.len - a.len);
  return candidates[0]?.key || '';
}

function extractGraphicsPaths(tex) {
  const dirs = [];
  const re = /\\graphicspath\b/g;
  let match;
  while ((match = re.exec(tex))) {
    const outer = extractBraceArg(tex, re.lastIndex);
    if (!outer.found) continue;
    let pos = 0;
    while (pos < outer.value.length) {
      const inner = extractBraceArg(outer.value, pos);
      if (!inner.found) break;
      const dir = normalizeArchivePath(inner.value);
      if (dir) dirs.push(dir);
      pos = inner.end;
    }
  }
  return dirs;
}

function resolveGraphicFile(files, rawPath, graphicsPaths) {
  const cleanRef = String(rawPath || '').trim().replace(/^["']|["']$/g, '');
  if (!cleanRef) return '';
  const prefixes = ['', ...graphicsPaths];
  const exts = /\.[a-z0-9]+$/i.test(cleanRef) ? [''] : ['', '.png', '.jpg', '.jpeg', '.webp', '.gif', '.pdf'];
  for (const prefix of prefixes) {
    const joined = prefix ? prefix + '/' + cleanRef : cleanRef;
    for (const ext of exts) {
      const hit = findEntryKey(files, joined + ext);
      if (hit) return hit;
    }
  }
  return '';
}

function extractFigureGraphics(block) {
  const graphics = [];
  const re = /\\includegraphics\*?(?![a-zA-Z])/g;
  let i = 0;
  while (i < block.length) {
    re.lastIndex = i;
    const match = re.exec(block);
    if (!match) break;
    let pos = re.lastIndex;
    const opt = skipBracketArg(block, pos);
    if (opt.found) pos = opt.end;
    const arg = extractBraceArg(block, pos);
    if (!arg.found) { i = re.lastIndex; continue; }
    const pageMatch = opt.found ? /\bpage\s*=\s*(\d+)/i.exec(opt.value) : null;
    graphics.push({ path: arg.value, page: pageMatch ? Number(pageMatch[1]) : 1 });
    i = arg.end;
  }
  return graphics;
}

function extractFigureCaption(block) {
  const re = /\\caption\*?(?![a-zA-Z])/g;
  let lastCaption = '';
  let i = 0;
  while (i < block.length) {
    re.lastIndex = i;
    const match = re.exec(block);
    if (!match) break;
    let pos = re.lastIndex;
    const opt = skipBracketArg(block, pos);
    if (opt.found) pos = opt.end;
    const arg = extractBraceArg(block, pos);
    if (!arg.found) { i = re.lastIndex; continue; }
    lastCaption = arg.value;
    i = arg.end;
  }
  return lastCaption;
}

function parseTexFigureCandidates(files, pageUrl, paperTitle = '') {
  if (!(files instanceof Map) || !files.size) return [];
  const topKey = selectTopLevelTexKey(files);
  let expanded = '';
  if (topKey) {
    expanded = expandTexIncludes(files, topKey);
  } else {
    const texKeys = [...files.keys()].filter(k => /\.tex$/i.test(k)).sort();
    expanded = texKeys.map(k => stripTexComments(new TextDecoder('utf-8').decode(files.get(k)))).join('\n');
  }
  if (!expanded) return [];
  const graphicsPaths = extractGraphicsPaths(expanded);
  const docStart = expanded.indexOf('\\begin{document}');
  const docEnd = expanded.lastIndexOf('\\end{document}');
  const body = docStart >= 0
    ? expanded.slice(docStart + '\\begin{document}'.length, docEnd > docStart ? docEnd : expanded.length)
    : expanded;
  const tokenRe = /\\appendix\b|\\maketitlesupplementary\b|\\begin\{(figure\*?|wrapfigure|SCfigure)\}/g;
  let inAppendix = false;
  let mainCount = 0;
  let suppCount = 0;
  const candidates = [];
  let cursor = 0;
  while (cursor < body.length) {
    tokenRe.lastIndex = cursor;
    const match = tokenRe.exec(body);
    if (!match) break;
    if (match[0] === '\\appendix' || match[0] === '\\maketitlesupplementary') {
      inAppendix = true;
      cursor = tokenRe.lastIndex;
      continue;
    }
    const env = match[1];
    const endTag = '\\end{' + env + '}';
    const endIdx = body.indexOf(endTag, tokenRe.lastIndex);
    if (endIdx < 0) break;
    const block = body.slice(tokenRe.lastIndex, endIdx);
    cursor = endIdx + endTag.length;
    const rawCaption = extractFigureCaption(block);
    const captionBody = cleanTexCaption(rawCaption);
    if (!captionBody) continue;
    if (inAppendix) suppCount++;
    else mainCount++;
    const number = inAppendix ? 'S' + suppCount : String(mainCount);
    const graphics = extractFigureGraphics(block);
    if (graphics.length !== 1) continue;
    const resolvedPath = resolveGraphicFile(files, graphics[0].path, graphicsPaths);
    if (!resolvedPath) continue;
    const fileBytes = files.get(resolvedPath);
    if (!fileBytes || !fileBytes.byteLength) continue;
    const kind = imageExtension(fileBytes) ? 'image' : isPdf(fileBytes) ? 'pdf' : '';
    if (!kind) continue;
    const labelMatch = /\\label\{([^}]+)\}/.exec(block);
    const label = labelMatch ? labelMatch[1].trim() : '';
    const caption = /^(?:Fig\.?|Figure)\s*/i.test(captionBody)
      ? captionBody
      : 'Fig. ' + number + ': ' + captionBody;
    const score = figureScore(caption, resolvedPath + (label ? ' ' + label : ''), paperTitle);
    candidates.push({
      url: '',
      sourcePath: resolvedPath,
      data: fileBytes,
      kind,
      page: graphics[0].page || 1,
      caption,
      number,
      pageUrl,
      anchor: '',
      score
    });
  }
  return candidates.sort((a, b) => b.score - a.score);
}

function parseArxivHtmlAffiliations(html, parseDocument) {
  if (!html || typeof parseDocument !== 'function') return [];
  const doc = parseDocument(String(html), 'text/html');
  if (typeof doc?.querySelectorAll !== 'function') return [];
  const nodes = Array.from(doc.querySelectorAll('.ltx_authors .ltx_role_affiliation, .ltx_affiliation, .ltx_contact.ltx_role_affiliation') || []);
  const lines = nodes.flatMap(el => String(el?.textContent || '').split(/\r?\n/));
  return normalizeAffiliations(lines);
}

async function fetchFigures(meta, request, parseDocument) {
  await enrichFromArxiv(meta,request,parseDocument);
  const sources=meta.arxiv?(meta.htmlAvailable!==false?[meta.htmlUrl||('https://arxiv.org/html/'+meta.arxiv)]:[]):[meta.url];
  for(const source of sources){
    if(!source)continue;
    try{
      const response=await request(source);
      if(!normalizeAffiliations(meta.affiliations).length){
        const htmlAffs=parseArxivHtmlAffiliations(response.text,parseDocument);
        if(htmlAffs.length){meta.affiliations=htmlAffs;meta._affiliationsSource='arxiv-html';}
      }
      const candidates=parseFigureCandidates(response.text,source,parseDocument,meta.title);
      if(candidates.length)return candidates;
    }catch{}
  }
  if (meta.arxiv) {
    try {
      const response = await request('https://arxiv.org/src/' + meta.arxiv, 120000);
      if (response?.arrayBuffer && response.arrayBuffer.byteLength <= MAX_ARCHIVE_BYTES) {
        const raw = await gunzipBytes(response.arrayBuffer);
        const files = parseTar(raw);
        const pageUrl = 'https://arxiv.org/abs/' + meta.arxiv;
        const candidates = parseTexFigureCandidates(files, pageUrl, meta.title);
        if (candidates.length) return candidates;
      }
    } catch {}
  }
  return [];
}
function imageExtension(data) {
  const b=new Uint8Array(data),starts=values=>values.every((v,i)=>b[i]===v);
  if(starts([137,80,78,71,13,10,26,10]))return 'png';
  if(starts([255,216,255]))return 'jpg';
  if(starts([71,73,70,56]))return 'gif';
  if(starts([82,73,70,70])&&String.fromCharCode(...b.slice(8,12))==='WEBP')return 'webp';
  return null;
}
function orderPdfPageLines(page) {
  const width = Number(page?.width) || 612;
  const height = Number(page?.height) || 792;
  const rawItems = (Array.isArray(page?.items) ? page.items : [])
    .map(item => ({
      str: String(item?.str || ''),
      x: Number(item?.x) || 0,
      y: Number(item?.y) || 0,
      w: Math.max(0, Number(item?.w) || 0),
      h: Math.max(6, Number(item?.h) || 10)
    }))
    .filter(item => item.str.trim().length > 0);
  if (!rawItems.length) return { width, height, full: [], left: [], right: [], ordered: [] };

  // Reconstruct reading lines separately for wide/same-column items without mixing two columns on the same baseline.
  const clusterBand = items => {
    const sorted = [...items].sort((a, b) => b.y - a.y || a.x - b.x);
    const lines = [];
    for (const item of sorted) {
      const tol = Math.max(3, item.h * 0.45);
      let line = lines.find(l => Math.abs(l.y - item.y) <= tol && (
        l.col === 'full' || Math.abs((l.x1) - item.x) < width * 0.18 || (item.x >= l.x0 && item.x <= l.x1 + width * 0.18)
      ));
      if (!line) {
        line = { items: [], y: item.y, h: item.h, x0: item.x, x1: item.x + item.w, col: '' };
        lines.push(line);
      }
      line.items.push(item);
      line.x0 = Math.min(line.x0, item.x);
      line.x1 = Math.max(line.x1, item.x + item.w);
      line.h = Math.max(line.h, item.h);
    }
    return lines.map(line => {
      line.items.sort((a, b) => a.x - b.x);
      let text = '';
      let prevEnd = null;
      for (const it of line.items) {
        if (prevEnd !== null && it.x - prevEnd > Math.max(1.5, it.h * 0.22) && !text.endsWith(' ') && !it.str.startsWith(' ')) {
          text += ' ';
        }
        text += it.str;
        prevEnd = it.x + it.w;
      }
      const cleaned = compact(text);
      const col = line.x0 < width * 0.42 && line.x1 > width * 0.58 ? 'full' : line.x0 < width * 0.48 ? 'left' : 'right';
      return { text: cleaned, x0: line.x0, x1: line.x1, y: line.y, h: line.h, col };
    }).filter(l => l.text);
  };

  // Pre-split left vs right column items when far apart horizontally at the same y, keeping wide spans intact.
  const preSorted = [...rawItems].sort((a, b) => b.y - a.y || a.x - b.x);
  const rows = [];
  for (const it of preSorted) {
    const tol = Math.max(3, it.h * 0.45);
    const row = rows.find(r => Math.abs(r.y - it.y) <= tol);
    if (row) row.items.push(it);
    else rows.push({ y: it.y, items: [it] });
  }
  const allLines = [];
  for (const row of rows) {
    const items = [...row.items].sort((a, b) => a.x - b.x);
    let current = [];
    for (const it of items) {
      const prev = current[current.length - 1];
      if (prev && it.x - (prev.x + prev.w) > width * 0.06) {
        allLines.push(...clusterBand(current));
        current = [it];
      } else {
        current.push(it);
      }
    }
    if (current.length) allLines.push(...clusterBand(current));
  }

  const full = allLines.filter(l => l.col === 'full').sort((a, b) => b.y - a.y);
  const left = allLines.filter(l => l.col === 'left').sort((a, b) => b.y - a.y);
  const right = allLines.filter(l => l.col === 'right').sort((a, b) => b.y - a.y);
  if (right.length < 2) {
    // Single-column page: short lines (headings, references, short paragraph ends) must stay in strict top-to-bottom order.
    const single = [...allLines].sort((a, b) => b.y - a.y || a.x0 - b.x0);
    return { width, height, full, left, right, ordered: single };
  }
  // Two-column page: emit left then right column within each vertical band separated by full-width lines.
  const ordered = [];
  let upperY = Infinity;
  for (const div of full) {
    ordered.push(...left.filter(l => l.y < upperY && l.y > div.y));
    ordered.push(...right.filter(l => l.y < upperY && l.y > div.y));
    ordered.push(div);
    upperY = div.y;
  }
  ordered.push(...left.filter(l => l.y < upperY));
  ordered.push(...right.filter(l => l.y < upperY));
  return { width, height, full, left, right, ordered };
}

function extractAbstractFromPdfLines(pages) {
  const chunks = [];
  for (const page of Array.isArray(pages) ? pages.slice(0, 2) : []) {
    const { ordered } = orderPdfPageLines(page);
    if (ordered.length) chunks.push(ordered.map(l => l.text).join('\n'));
  }
  if (!chunks.length) return '';
  let joined = chunks.join('\n').replace(/([A-Za-z])-\n([a-z])/g, '$1$2');
  const startMatch = /(?:^|\n)\s*Abstract\s*(?:[—–:\-.]|\n)\s*/i.exec(joined);
  if (!startMatch) return '';
  let body = joined.slice(startMatch.index + startMatch[0].length);
  const stopRe = /(?:^|\n)\s*(?:Index\s+Terms|Keywords?|Key\s+words|I\.\s*INTRODUCTION|1\.?\s+Introduction|Manuscript\s+received|Digital\s+Object\s+Identifier|©\s*\d{4})\b/im;
  const stopMatch = stopRe.exec(body);
  if (stopMatch) body = body.slice(0, stopMatch.index);
  const cleaned = compact(body.replace(/-\s+/g, ''));
  return cleaned.length >= 60 && cleaned.length <= 4500 ? cleaned : '';
}

function findPdfFigureCaptions(pages, paperTitle = '') {
  const candidates = [];
  const capStartRe = /^(?:Fig(?:ure)?\.?)\s*(\d+(?:\.\d+)*)\s*[:.\u2013\u2014-]?\s*(.*)$/i;
  const stopLineRe = /^(?:Fig(?:ure)?\.?\s*[\d.]+|TABLE\s+[IVX\d]+|[IVX]+\.\s+[A-Z]|\d+\.\s+[A-Z]|Abstract\b|Index\s+Terms\b)/i;
  const list = (Array.isArray(pages) ? pages : []).slice(0, 8);

  for (let pIdx = 0; pIdx < list.length; pIdx++) {
    const pageNum = list[pIdx]?.page || pIdx + 1;
    const { width, height, full, left, right } = orderPdfPageLines(list[pIdx]);
    const groups = [full, left, right];

    for (const lines of groups) {
      for (let i = 0; i < lines.length; i++) {
        const start = lines[i];
        const m = capStartRe.exec(start.text);
        if (!m) continue;
        // Avoid false positives when a normal body sentence happens to wrap right onto "Fig. 1 ..."
        if (!m[2] && i + 1 >= lines.length) continue;

        let capText = start.text;
        let lastY = start.y;
        let minX0 = start.x0;
        let maxX1 = start.x1;
        let j = i + 1;
        while (j < lines.length && j - i <= 6) {
          const next = lines[j];
          const gap = lastY - next.y;
          if (gap < -2 || gap > Math.max(16, start.h * 2.2)) break;
          if (stopLineRe.test(next.text)) break;
          if (Math.abs(next.x0 - start.x0) > width * 0.14) break;
          capText += (capText.endsWith('-') ? '' : ' ') + next.text;
          lastY = next.y;
          minX0 = Math.min(minX0, next.x0);
          maxX1 = Math.max(maxX1, next.x1);
          j++;
        }

        const caption = compact(capText);
        if (caption.length < 12) continue;

        const isFull = minX0 < width * 0.42 && maxX1 > width * 0.56;
        const xNorm = isFull ? 0.04 : start.col === 'left' ? 0.04 : 0.50;
        const wNorm = isFull ? 0.92 : 0.46;
        const yBottom = Math.max(0.18, Math.min(0.95, 1 - (start.y + start.h) / height - 0.008));

        // Estimate figure top from nearest prose line above caption in same/full stream.
        const pool = isFull ? [...full, ...left, ...right] : [...full, ...lines];
        const aboveLines = pool
          .filter(l => l.y > start.y + start.h * 1.4 && (isFull || (l.x1 > (xNorm * width) && l.x0 < ((xNorm + wNorm) * width))))
          .sort((a, b) => a.y - b.y);
        // Find the closest non-tiny line above that creates a figure-sized gap (>= 14% of page height)
        let yTop = Math.max(0.04, yBottom - 0.36);
        for (const l of aboveLines) {
          const lineBottomNorm = 1 - l.y / height;
          if (yBottom - lineBottomNorm >= 0.14 && l.text.length >= 20) {
            yTop = Math.max(0.04, Math.min(yBottom - 0.14, lineBottomNorm + 0.01));
            break;
          }
        }
        const hNorm = Math.max(0.14, Math.min(0.75, yBottom - yTop));

        candidates.push({
          page: pageNum,
          number: m[1] || '',
          caption,
          score: figureScore(caption, '', paperTitle),
          defaultRect: {
            x: Number(xNorm.toFixed(4)),
            y: Number(yTop.toFixed(4)),
            w: Number(wNorm.toFixed(4)),
            h: Number(hNorm.toFixed(4))
          }
        });
        i = j - 1;
      }
    }
  }

  return candidates.sort((a, b) => b.score - a.score || a.page - b.page);
}

const PDF_WATERMARK_RE = /(?:Authorized licensed use limited to:|Downloaded on\b.*?\bfrom IEEE Xplore|Personal use is permitted,\s*but republication|All rights reserved,\s*including rights for text and data mining|See https?:\/\/www\.ieee\.org\/publications\/rights)/i;

function stripPdfWatermarks(text) {
  return String(text || '')
    .split(/\r?\n/)
    .filter(line => !PDF_WATERMARK_RE.test(line))
    .join('\n');
}

function extractFirstPageHeaderText(pages, maxChars = 4200) {
  const list = Array.isArray(pages) ? pages : [];
  const page = list[0] || null;
  if (!page) return '';
  const { height, ordered } = orderPdfPageLines(page);
  if (!ordered.length) return '';
  const stopIdx = ordered.findIndex(l => /^(?:Abstract\b|I\.\s*INTRODUCTION\b|1\.?\s+Introduction\b)/i.test(l.text));
  const headerLines = (stopIdx > 0
    ? ordered.slice(0, stopIdx)
    : ordered.filter(l => l.y >= height * 0.52).slice(0, 35)
  ).filter(l => !PDF_WATERMARK_RE.test(l.text));
  const headerSet = new Set(headerLines);
  // IEEE/conference page-1 author footnotes can occupy up to the bottom ~44% of the left column.
  const footnoteLines = ordered.filter(l => l.y <= height * 0.44 && !headerSet.has(l) && !PDF_WATERMARK_RE.test(l.text));
  const formatChunk = lines => stripPdfWatermarks(
    lines.map(l => l.text).join('\n').replace(/([A-Za-z])-\n([a-z])/g, '$1$2')
  );
  const parts = [];
  const headText = formatChunk(headerLines).trim();
  if (headText) parts.push(headText);
  if (footnoteLines.length) {
    const footText = formatChunk(footnoteLines).trim();
    if (footText) parts.push(footText);
  }
  if (list.length > 1) {
    const tailChunks = [];
    for (const p of list.slice(1, 14)) {
      const { ordered: pLines } = orderPdfPageLines(p);
      if (pLines.length) tailChunks.push(formatChunk(pLines));
    }
    const tailText = tailChunks.join('\n\n');
    const ackMatch = /(?:^|\n)\s*(?:[IVX\d.]+\s+)?(?:ACKNOWLEDGMENTS?|Acknowledgments?|ACKNOWLEDGEMENTS?|Acknowledgements?|致谢)\b[^\n]*/.exec(tailText);
    if (ackMatch) {
      let ackBody = tailText.slice(ackMatch.index);
      const endMatch = /(?:^|\n)\s*(?:REFERENCES|References|BIBLIOGRAPHY|Bibliography|BIOGRAPH(?:Y|IES)|Biograph(?:y|ies)|APPENDIX|Appendix)\b/.exec(ackBody.slice(ackMatch[0].length));
      if (endMatch) ackBody = ackBody.slice(0, ackMatch[0].length + endMatch.index);
      ackBody = ackBody.trim().slice(0, 1000).trim();
      if (ackBody.length >= 20) parts.push(ackBody);
    }
  }
  const combined = parts.join('\n---\n').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, maxChars).trim();
  return combined.length >= 15 ? combined : '';
}

function parseAiAffiliations(reply) {
  const cleaned = String(reply || '')
    .trim()
    .replace(/^```(?:json)?\s*\r?\n?/i, '')
    .replace(/\r?\n?```\s*$/i, '')
    .trim();
  if (!cleaned) return [];
  const tryJson = text => {
    try {
      const parsed = JSON.parse(text);
      if (Array.isArray(parsed)) return normalizeAffiliations(parsed.map(x => typeof x === 'string' ? x : (x?.name || x?.institution || '')));
    } catch {}
    return null;
  };
  const direct = tryJson(cleaned);
  if (direct) return direct;
  const arrayMatch = /\[[\s\S]*\]/.exec(cleaned);
  if (arrayMatch) {
    const nested = tryJson(arrayMatch[0]);
    if (nested) return nested;
  }
  const lines = cleaned.split(/\r?\n/).map(line => line.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '').trim());
  return normalizeAffiliations(lines);
}

function extractPaperTextForOverview(pages, maxChars = 14000) {
  const chunks = [];
  for (const page of Array.isArray(pages) ? pages : []) {
    const { ordered } = orderPdfPageLines(page);
    if (ordered.length) chunks.push(ordered.map(l => l.text).join('\n'));
  }
  if (!chunks.length) return '';
  let text = chunks.join('\n\n').replace(/([A-Za-z])-\n([a-z])/g, '$1$2');
  const refMatch = /(?:^|\n)\s*(?:REFERENCES|References|BIBLIOGRAPHY|Bibliography|ACKNOWLEDGMENTS?|Acknowledgments?)\s*(?:\n|$)/.exec(text);
  if (refMatch) text = text.slice(0, refMatch.index);
  text = text.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  if (text.length < 300) return '';
  if (text.length <= maxChars) return text;
  const headLen = Math.floor(maxChars * 0.64);
  const tailLen = Math.max(0, Math.floor(maxChars * 0.34));
  return text.slice(0, headLen).trimEnd() + '\n\n[... 中间部分已省略 ...]\n\n' + text.slice(text.length - tailLen).trimStart();
}

function insertAiOverview(text, overview, model = '') {
  const start = '<!-- paper-ai-overview:start -->', end = '<!-- paper-ai-overview:end -->';
  if (text.includes(start)) return text;
  const sanitizedParagraphs = String(overview || '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .split(/\r?\n\s*\r?\n/)
    .map(p => compact(
      p.split(/\r?\n/)
        .map(line => line.replace(/^\s*#+\s*/, '').replace(/^\s*[-*_]{3,}\s*$/, '').trim())
        .filter(Boolean)
        .join(' ')
    ))
    .filter(Boolean);
  if (!sanitizedParagraphs.length) return text;
  const cleanModel = String(model || 'AI').replace(/[\r\n]/g, '');
  const block = start + '\n## AI 论文概述\n\n' + sanitizedParagraphs.join('\n\n') +
    '\n\n*AI 全文概述（' + cleanModel + '，基于 PDF 正文生成），关键数值与硬件配置请核对原文。*\n' + end + '\n\n';
  const figEnd = '<!-- paper-main-figure:end -->';
  const figIdx = text.indexOf(figEnd);
  if (figIdx >= 0) {
    const afterFig = figIdx + figEnd.length;
    return text.slice(0, afterFig).trimEnd() + '\n\n' + block + text.slice(afterFig).replace(/^\s*\n/, '');
  }
  const fm = /^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/.exec(text);
  const split = fm ? fm[0].length : 0, body = text.slice(split);
  const abstract = /^## 原文摘要[ \t]*\r?\n[\s\S]*?(?=^## |$(?![\s\S]))/m.exec(body);
  const heading = /^# [^\r\n]+(?:\r?\n|$)/m.exec(body);
  const at = abstract ? split + abstract.index + abstract[0].length : heading ? split + heading.index + heading[0].length : split;
  return text.slice(0, at) + '\n' + block + text.slice(at).replace(/^\r?\n/, '');
}

function fillMissingAbstract(text, abstract, sourceLine = '摘要来源：本地 PDF') {
  const clean = compact(abstract);
  if (!clean) return text;
  const placeholder = '## 原文摘要\n\n来源未提供摘要，待补充。';
  if (!text.includes(placeholder)) return text;
  return text.replace(placeholder, '## 原文摘要\n\n' + clean + (sourceLine ? '\n\n' + sourceLine : ''));
}

function insertMainFigure(text, imagePath, figure) {
  const start='<!-- paper-main-figure:start -->',end='<!-- paper-main-figure:end -->';
  if(text.includes(start))return text;
  const caption=compact(figure.caption);
  let sourceLink = '';
  if (figure.localSource) {
    const pageSuffix = figure.page ? '#page=' + figure.page : '';
    const label = figure.page ? '原文图示来源：本地 PDF 第 ' + figure.page + ' 页' : '原文图示来源：本地 PDF';
    sourceLink = '[' + label + '](<' + encodeURI(figure.localSource) + pageSuffix + '>)';
  } else if (figure.pageUrl) {
    const sourceHref=figure.anchor?figure.pageUrl+'#'+figure.anchor:figure.pageUrl;
    sourceLink = '[原文图示来源](<' + sourceHref + '>)';
  }
  const block=start+'\n![['+imagePath+']]'+(caption?'\n\n'+caption:'')+(sourceLink?'\n\n'+sourceLink:'')+'\n'+end+'\n\n';
  // 摘要优先展示，主图放在摘要之后、阅读笔记之前。
  const fm=/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/.exec(text);
  const split=fm?fm[0].length:0,body=text.slice(split);
  const heading=/^# [^\r\n]+(?:\r?\n|$)/m.exec(body);
  const abstract=/^## 原文摘要[ \t]*\r?\n[\s\S]*?(?=^## |<!-- paper-ai-overview:start -->|$(?![\s\S]))/m.exec(body);
  const ovIdx=text.indexOf('<!-- paper-ai-overview:start -->');
  const baseAt=abstract?split+abstract.index+abstract[0].length:heading?split+heading.index+heading[0].length:split;
  const at=ovIdx>=0?Math.min(baseAt,ovIdx):baseAt;
  return text.slice(0,at).trimEnd()+'\n\n'+block+text.slice(at).replace(/^\s*\n/,'');
}
function isPdf(data) {
  const bytes = new Uint8Array(data);
  return bytes.length > 5 && Array.from(bytes.slice(0, 1024)).map(c => String.fromCharCode(c)).join('').includes('%PDF-');
}
function paperBody(depth = '粗读') {
  if(depth==='精读')return '## 一分钟速览\n\n- 研究问题：\n- 核心想法：\n- 对我的研究的价值：\n\n## 问题与已有方法的不足\n\n## 方法拆解\n\n### 输入、输出与关键模块\n\n### 关键公式解读\n\n## 训练与部署\n\n- 数据与监督信号／奖励：\n- 观测与动作表示：\n- 仿真／实机、硬件与实时性：\n\n## 实验证据与局限\n\n| 结论 | 图表或章节 | 证据与适用边界 |\n| --- | --- | --- |\n| | | |\n\n## 我的理解与研究关联\n\n## 复现与下一步\n\n## 相关笔记\n\n';
  return '## 研究问题与贡献\n\n## 方法与关键假设\n\n## 实验证据与局限\n\n## 关键公式解读\n\n## 相关笔记\n\n';
}
function originalAbstract(text) {
  const match=/^## 原文摘要[ \t]*\r?\n([\s\S]*?)(?=^## |$(?![\s\S]))/m.exec(text);
  return match?match[1].replace(/\n摘要来源：[\s\S]*$/,'').trim():'';
}
function moveAbstractsToTop(text) {
  const sections=[];
  const body=text.replace(/^## (中文摘要|原文摘要)[ \t]*\r?\n[\s\S]*?(?=^## |$(?![\s\S]))/gm,(block,title)=>{sections.push({title,block});return '';});
  if(!sections.length)return text;
  const heading=/^# [^\r\n]+(?:\r?\n|$)/m.exec(body);
  if(!heading)return text;
  sections.sort((a,b)=>(a.title==='中文摘要'?0:1)-(b.title==='中文摘要'?0:1));
  const at=heading.index+heading[0].length;
  return body.slice(0,at)+'\n'+sections.map(s=>s.block.trimEnd()+'\n\n').join('')+body.slice(at).replace(/^\s*\n/,'');
}
function insertTranslation(text, translation, model) {
  const section=/^## 中文摘要\n([\s\S]*?)(?=^## |$(?![\s\S]))/m;
  const existing=section.exec(text);
  if(existing&&existing[1].trim()&&!existing[1].includes('中文翻译待补充。'))return text;
  // 模型输出仅作为引用文本，不能注入笔记标题、属性或模板标记。
  const quoted=translation.trim().split('\n').map(line=>'> '+line).join('\n');
  const block='## 中文摘要\n\n'+quoted+'\n\n*机器翻译（'+String(model).replace(/[\r\n]/g,'')+'），请结合原文核对。*\n\n';
  if(existing)return text.replace(section,()=>block);
  const at=text.search(/^## 原文摘要[ \t]*$/m);
  return at>=0?text.slice(0,at)+block+text.slice(at):text+'\n'+block;
}
function templateMarkdown(text) {
  const body=text.replace(/^\uFEFF/,'').replace(/^---[ \t]*\r?\n(?:[\s\S]*?\r?\n)?---[ \t]*(?:\r?\n|$)/,'').trimEnd().replace(/^(?:[ \t]*\r?\n)+/,'');
  if(!body.trim())throw new Error('模板正文为空，请先写入标题或内容。');
  // 摘要和主图按二级标题划分；让以列表或段落开头的模板也有明确边界。
  return (/^## /.test(body)?body:'## 阅读笔记\n\n'+body)+'\n';
}
function buildNote(meta, pdf, folder, imported, templateBody) {
  const q = value => JSON.stringify(value == null ? '' : value);
  const localPdf = pdf ? folder + '/paper.pdf' : '';
  const fm = { '类型': '论文笔记', '阅读状态': '待读', '阅读深度': templateBody?'自定义':meta.readingDepth==='精读'?'精读':'粗读', '标题': meta.title, '作者': meta.authors, '工作单位': normalizeAffiliations(meta.affiliations), '年份': Number(meta.published?.slice(0, 4)) || '',
    '发表日期': meta.published || '', 'DOI': meta.doi ? 'https://doi.org/' + canonicalDoi(meta.doi) : '', 'arXiv': meta.arxiv || '', '期刊或会议': meta.venue || '',
    '原文链接': meta.url, '摘要来源': meta.abstract ? (meta.abstractSource || meta.url) : '', '导入日期': imported, 'PDF状态': pdf ? '已下载' : '待补充', 'PDF版本': pdf?.version || '',
    'PDF来源': pdf?.url || '', '本地PDF': localPdf ? '[[' + localPdf + ']]' : '', tags: [], cover: '' };
  if(templateBody)fm['阅读模板']=meta.templatePath;
  return '---\n' + Object.entries(fm).map(([k,v]) => k + ': ' + q(v)).join('\n') + '\n---\n\n# ' + meta.title + '\n\n' +
    (localPdf ? '[打开本地 PDF](<' + encodeURI('paper.pdf') + '>)\n\n' : '> PDF 暂未下载，可使用“论文导入：为当前论文补入本地 PDF”。\n\n') +
    '## 中文摘要\n\n中文翻译待补充。\n\n## 原文摘要\n\n' + (meta.abstract || '来源未提供摘要，待补充。') + (meta.abstract?'\n\n摘要来源：['+(meta.abstractSource||meta.url)+']('+(meta.abstractSource||meta.url)+')':'')+'\n\n'+(templateBody??paperBody(meta.readingDepth));
}
module.exports = { paperFolder, translationEndpoint, parseInput, canonicalArxiv, canonicalDoi, samePaper, safeName, normalizeAffiliations, parseArxivHtml, parseArxivAtom, fromCrossref, reconstructOpenAlexAbstract, enrichFromOpenAlex, parseArxivHtmlAffiliations, fetchMetadata, matchArxivEntry, enrichFromArxiv, openPdfCandidates, figureScore, parseFigureCandidates, automaticFigure, gunzipBytes, parseTar, cleanTexCaption, parseTexFigureCandidates, fetchFigures, imageExtension, orderPdfPageLines, extractAbstractFromPdfLines, extractFirstPageHeaderText, parseAiAffiliations, findPdfFigureCaptions, extractPaperTextForOverview, insertAiOverview, fillMissingAbstract, insertMainFigure, isPdf, paperBody, originalAbstract, moveAbstractsToTop, insertTranslation, templateMarkdown, buildNote };
