// The paper owns only the preview block. Annotator owns every quote and comment.
function withAnnotationPreview(text) {
  if (/^```paper-annotations\s*$/m.test(text)) return text;
  return text.trimEnd() + '\n\n## 精读批注\n\n```paper-annotations\n```\n';
}

// Insertion order sets the toolbar, number keys and annotation groups.
const inkNames = {pink:'研究现状',yellow:'核心观点',blue:'技术细节',orange:'实验',purple:'局限性',green:'研究启发'};
const markNames = {underline:'下划线',squiggly:'波浪线','strike-out':'删除线'};
function annotationRows(parsed, source) {
  // Prefer the display quote. The PDF selector can join words across line breaks.
  const quotes = new Map();
  for (const block of source.split(/^>\s*```annotation-json[ \t]*\r?$/m).slice(1)) {
    const id = block.match(/^\^([\w-]+)\s*$/m)?.[1];
    const quote = block.match(/%%HIGHLIGHT%%\s*==([\s\S]*?)==\s*%%POSTFIX%%/);
    if (id && quote) quotes.set(id,quote[1]);
  }
  for (const [id, quote] of parsed.quotes || []) quotes.set(id,quote);
  const rows = parsed.records.map(record => {
    const selectors = (record.target || []).flatMap(t => t.selector || []);
    const find = type => selectors.find(s => s.type === type);
    const page = record.nativePdf?.page || Number(find('FragmentSelector')?.value?.match(/page=(\d+)/)?.[1]) || 0;
    const tags = record.tags || [];
    const style = tags.map(t => markNames[t.toLowerCase()]).find(Boolean);
    const quote = quotes.get(record.id) || find('TextQuoteSelector')?.exact || record.nativePdf?.words || '';
    return {id:record.id, page, pos:find('TextPositionSelector')?.start || 0,
      parent:record.references?.at(-1), color:Object.hasOwn(inkNames,record.color)?record.color:'yellow',
      label:style || (record.references?.length?'回复':quote?'高亮':find('FragmentSelector')?'区域':'批注'),
      tags:tags.filter(t => !Object.hasOwn(markNames,t.toLowerCase())), quote:quote.trim(), text:(record.text || '').trim()};
  });
  const byId = new Map(rows.map(r=>[r.id,r]));
  for (const row of rows) {
    const parent = byId.get(row.parent);
    if (parent) { row.page ||= parent.page; row.pos = parent.pos; }
  }
  return rows.sort((a,b)=>a.page-b.page || a.pos-b.pos);
}

// Local bibliography preview. Read the existing Annotator index, never rewrite PDF links.
function pbCiteDetails(entry, proposal) {
  const text = entry.text.trim();
  // Join only common word endings split at an actual line break.
  function joinWords(value) {
    const start = entry.text.indexOf(value);
    if (start < 0) return value;
    return value.replace(/-(?=(?:tion|tions|ment|ments|ing|ity|ities|ly|ness|ization|able|ance|ence|ation|ative)\b)/g,
      (dash, offset) => entry.breaks?.includes(start+offset+1) ? '' : dash);
  }
  let title = proposal.title?.trim() || '';
  if (!title || /(?:, et al|,\s*[A-Z])\.?$/i.test(title)) {
    // The author list sometimes spans several lines and gets mistaken for a title.
    const afterAuthors = text.match(/(?:\bet al|,\s+and\s+[^,]{2,48})\.\s+([^:]{2,35}:\s+.+?)\.\s+(?:In |arXiv|IEEE|Proc|Advances|Robotics:)/);
    title = afterAuthors?.[1] || '';
  }
  const arxiv = text.match(/\barxiv(?:\s*:\s*|\.org\/(?:abs|pdf)\/)(\d{4}\.\d{4,5}(?:v\d+)?)\b/i)?.[1];
  const doi = !proposal.doiCut && /^10\.\d{4,9}\/[^\s<>"]+$/i.test(proposal.doi||'') ? proposal.doi : '';
  const authors = (proposal.authors||[]).filter(Boolean);
  const by = authors.length>2 || /\bet al\./i.test(text) ? (authors[0] ? authors[0]+' et al.' : '') : authors.join(' & ');
  return {title:joinWords(title), by:title?by:'', year:proposal.year||entry.years?.[0]||'',
    id:arxiv||doi, label:arxiv?'arXiv:'+arxiv:doi?'DOI '+doi:'', raw:joinWords(entry.text).trim(),
    number:entry.label, page:entry.page, x:entry.x, top:entry.y+entry.h};
}

function pbCiteCard(doc, info, actions) {
  const card=doc.createElement('section');
  card.className='pb-cite';
  card.setAttribute('role','group');
  card.setAttribute('aria-label','文献预览');
  function child(parent,tag,cls,text) {
    const el=doc.createElement(tag);
    el.className=cls;
    if(text)el.textContent=text;
    parent.appendChild(el);
    return el;
  }
  const line=child(card,'div','pb-cite-line');
  child(line,'span','pb-cite-number',info.number?'['+info.number+']':'文献');
  if(info.by)child(line,'span','pb-cite-author',info.by);
  if(info.year)child(line,'span','pb-cite-year',(info.by?'·  ':'')+info.year);
  const page=child(line,'button','pb-cite-page','第 '+info.page+' 页');
  page.type='button';
  page.title='在这篇 PDF 中定位参考文献';
  page.onclick=actions.jump;
  const title=child(card,'div','pb-cite-title');
  const split=info.title?.match(/^([^:：]{2,26})[:：]\s*(.+)$/);
  if(split){
    child(title,'strong','pb-cite-name',split[1]);
    child(title,'span','pb-cite-sub',split[2]);
  }else title.textContent=info.title || info.raw;
  if(!info.title)title.classList.add('pb-cite-raw');
  if(!actions.url && !actions.primary)return card;
  const base=child(card,'div','pb-cite-foot');
  if(info.label)child(base,'span','pb-cite-id',info.label);
  const controls=child(base,'div','pb-cite-actions');
  if(actions.url) {
    const link=child(controls,'a','pb-cite-link','查看原文');
    link.href=actions.url;
    link.title=info.label;
    link.target='_blank';
    link.rel='noopener noreferrer';
  }
  if(actions.primary) {
    const primary=child(controls,'button','pb-cite-primary',actions.label);
    primary.type='button';
    primary.onclick=actions.primary;
  }
  return card;
}

// Match the actual PDF link to a single reference, including grouped markers such as [9, 10].
function pbCiteEntry(view, rect) {
  const [x0,y0,x1,y1]=rect;
  const hits=new Set();
  for(const row of view?.citations?.rows || []) {
    if(row.kind!=='work'||row.entries?.length!==1)continue;
    const entry=view.lists?.[row.list]?.read?.entries?.[row.entries[0]];
    if(!entry?.text)continue;
    const same=row.places?.some(p=>p.rects?.some(([l,b,r,t])=>{
      const x=(l+r)/2,y=(t+b)/2;
      return x>=x0-.5 && x<=x1+.5 && y>=y0-1 && y<=y1+1;
    }));
    if(same)hits.add(entry);
  }
  return hits.size===1?[...hits][0]:null;
}

// Match the native PDF.js link, not the last number of a destination such as
// "figure.caption.17" (which can actually point at Fig. 13).
function pbFigureLink(annotations, id, rect) {
  const exact=id && annotations.find(a=>a.id===id);
  if(exact)return exact.dest;
  const [x,y,r,b]=rect;
  const matches=annotations.filter(a=>a.dest && a.rect &&
    Math.abs(a.rect[0]+a.rect[2]-x-r)<4 && Math.abs(a.rect[1]+a.rect[3]-y-b)<4);
  return matches.length===1 ? matches[0].dest : null;
}

// Work in unrotated page coordinates; the viewer zoom and rotation only affect
// the source link. Keep adjacent columns on the same baseline separate.
function pbFigureLines(content, viewport) {
  const items=[];
  for(const item of content.items) {
    if(!item.str?.trim() || !item.transform || Math.abs(item.transform[1])>Math.abs(item.transform[0]))continue;
    const [x,y]=viewport.convertToViewportPoint(item.transform[4],item.transform[5]);
    const h=Math.abs(item.height)||Math.hypot(item.transform[2],item.transform[3])||10;
    items.push({x,y,h,right:x+item.width,text:item.str.trim()});
  }
  items.sort((a,b)=>a.y-b.y);
  const lines=[];
  for(let i=0;i<items.length;) {
    const start=i++;
    while(i<items.length && items[i].y-items[start].y<1.8)i++;
    let line;
    for(const part of items.slice(start,i).sort((a,b)=>a.x-b.x)) {
      const gap=line && part.x-line.right;
      const gutter=line && line.right<=viewport.width/2 && part.x>=viewport.width/2;
      if(!line || gap>(gutter?viewport.width*.014:Math.max(12,part.h*1.4))) {
        line={...part};
        lines.push(line);
      } else {
        line.text+=(gap>1?' ':'')+part.text;
        line.right=Math.max(line.right,part.right);
      }
    }
  }
  return lines;
}

function pbFigureArea(lines, width, height, anchor, number) {
  const mid=width/2, candidates=[];
  for(const line of lines) {
    const m=/^(?:fig(?:ure)?\.?|图)\s*([a-z]?\d+(?:[.-]\d+)*[a-z]?)\s*([:：.．–—-]|$)/i.exec(line.text);
    if(!m || (number && m[1].toLowerCase()!==number.toLowerCase()))continue;
    const left=line.x>=mid ? mid : 0, right=line.right<=mid ? mid : width;
    if(anchor.x>0 && (anchor.x<left-3 || anchor.x>right+3))continue;
    if(anchor.y!=null && line.y<anchor.y-line.h)continue;
    candidates.push({line,left,right,number:m[1]});
  }
  candidates.sort((a,b)=>a.line.y-b.line.y);
  const best=candidates[0];
  if(!best)return null;
  if(candidates.length>1 && (anchor.y==null || candidates[1].line.y-best.line.y<best.line.h))return null;
  const {line,left,right}=best;
  const bottom=Math.min(height,line.y-line.h);
  // Some publishers anchor the top of the graphic, others the caption below it.
  let top=anchor.y;
  if(top==null || bottom-top<25) {
    top=0;
    for(const row of lines) {
      if(row.y>=bottom || row.x>=right || row.right<=left)continue;
      if(row.h>=line.h*.87 && (row.text.length>=15 || row.y<height*.06))
        top=Math.max(top,row.y+row.h*.32);
    }
  }
  top=Math.max(0,top);
  if(!(bottom-top>=25 && right>left))return null;
  return {x:left,y:top,width:right-left,height:bottom-top,number:best.number};
}

// The suffix of table.caption.N is a destination ID, not the printed number.
// Limit the raster to the chosen column and stop at the next caption.
function pbTableArea(lines, width, height, anchor, number) {
  const mid=width/2, candidates=[];
  for(const line of lines) {
    const m=/^(?:tab(?:le)?\.?|表)\s*([a-z]?\d+(?:[.-]\d+)*|[ivxlcdm]+)(.*)$/i.exec(line.text);
    if(!m || !/^(?:\s*[:：.．–—-]|\s*$|\s+[A-Z]|\s*[\u4e00-\u9fff])/.test(m[2]))continue;
    const left=line.x>=mid ? mid : 0, right=line.right<=mid ? mid : width;
    if(anchor.x>0 && (anchor.x<left || anchor.x>right))continue;
    candidates.push({line,left,right,number:m[1]});
  }
  const matches=candidates.filter(c=>number ? c.number.toLowerCase()===number.toLowerCase() :
    anchor.y==null || (c.line.y>=anchor.y-c.line.h && c.line.y<=anchor.y+c.line.h*5));
  if(matches.length!==1)return null;
  const {line,left,right,number:label}=matches[0];
  let top=0,bottom=height;
  for(const other of candidates) {
    if(other.line===line || other.left>=right || other.right<=left)continue;
    if(other.line.y<line.y)top=Math.max(top,other.line.y);
    else bottom=Math.min(bottom,other.line.y-other.line.h);
  }
  if(bottom-top<20)return null;
  const subhead=lines.find(l=>l.y>line.y && l.y<bottom && l.x>=left && l.right<=right && /^\(a\)\s/i.test(l.text));
  return {x:left,y:top,width:right-left,height:bottom-top,number:label,caption:line,subhead};
}

// Use the printed rules instead of reconstructing cells from text. This also
// preserves nested headings, math, shaded rows and side-by-side subtables.
function pbTableBand(pixels, w, h, scale, area) {
  const baseline=(area.caption.y-area.y)*scale, em=area.caption.h*scale;
  const groups=[];
  let group,lastInk=-Infinity;
  for(let y=0,k=0;y<h;y++) {
    if(y>=baseline-em && y<=baseline)group=null;
    let run=0,longest=0,ink=false;
    for(let x=0;x<w;x++,k+=4) {
      const v=Math.min(pixels[k],pixels[k+1],pixels[k+2]);
      if(v<230)ink=true;
      if(v<200)longest=Math.max(longest,++run);
      else run=0;
    }
    if(!ink)continue;
    if(y-lastInk>12*scale)group=null;
    lastInk=y;
    if(longest<w*.21 || (y>=baseline-em && y<=baseline))continue;
    if(!group) {
      group={first:y,last:y};
      groups.push(group);
    }
    group.last=y;
  }
  const tables=groups.filter(g=>g.last-g.first>=18*scale);
  // Captions are normally above the table. Some appendices put them below.
  const band=tables.find(g=>g.first>baseline && g.first-baseline<=16*em) ||
    tables.find(g=>g.last<baseline && baseline-g.last<=4*em);
  if(!band)return null;
  // Include subtable (a) just above the first rule, as for (b), (c), ... inside.
  const label=area.subhead;
  if(label) {
    const gap=band.first/scale+area.y-label.y;
    if(gap>0 && gap<label.h)band.first=Math.max(0,Math.floor((label.y-label.h-area.y)*scale));
  }
  return band;
}

async function pbFigureTarget(pdf, source, dest, rect) {
  const named=typeof dest==='string';
  if(!named && !Array.isArray(dest))return null;
  let number,table=named && /^tab(?:le)?(?:[._:-]|\d|$)/i.test(dest);
  if(!table && (!named || !/^fig(?:ure)?(?:[._:-]|\d|$)/i.test(dest))) {
    if(named && /^(?:cite|bib|section|equation|page|footnote)[.:_-]/i.test(dest))return null;
    // Opaque destinations need a figure or table reference on the source line.
    const v=source.getViewport({scale:1,rotation:0});
    const [x,y]=v.convertToViewportPoint((rect[0]+rect[2])/2,(rect[1]+rect[3])/2);
    const row=pbFigureLines(await source.getTextContent(),v).find(l=>
      x>=l.x-3 && x<=l.right+3 && y>=l.y-l.h && y<=l.y+2);
    if(!row)return null;
    const unit=(row.right-row.x)/row.text.length;
    const refs=[...row.text.matchAll(/(?:\bfig(?:ure)?\.?|\btab(?:le)?\.?|图|表)\s*([a-z]?\d+(?:[.-]\d+)*|[ivxlcdm]+\b)/gi)];
    // A line may also have a bibliography or equation link far from the figure.
    const near=refs.filter(m=>x>=row.x+m.index*unit-row.h &&
      x<=row.x+(m.index+m[0].length)*unit+row.h);
    if(near.length!==1)return null;
    number=near[0][1];
    table=/^(?:tab|表)/i.test(near[0][0]);
  }
  const coords=named ? await pdf.getDestination(dest) : dest;
  if(!Array.isArray(coords))return null;
  const [ref,kind]=coords;
  const index=typeof ref==='number'?ref:await pdf.getPageIndex(ref);
  if(!Number.isInteger(index)||index<0||index>=pdf.numPages)return null;
  const x=kind?.name==='XYZ'||kind?.name==='FitR'?coords[2]:null;
  const y=kind?.name==='XYZ'?coords[3]:kind?.name==='FitR'?coords[5]:/^FitB?H$/.test(kind?.name)?coords[2]:null;
  return {page:index+1,x,y,number,table};
}

async function pbFigureCanvas(doc, pdf, target, live, rendering) {
  const page=await pdf.getPage(target.page);
  if(!live())return;
  const viewport=page.getViewport({scale:1,rotation:0});
  const [x,y]=viewport.convertToViewportPoint(target.x??0,target.y??0);
  const content=await page.getTextContent();
  if(!live())return;
  const lines=pbFigureLines(content,viewport);
  const locate=target.table?pbTableArea:pbFigureArea;
  const area=locate(lines,viewport.width,viewport.height,
    {x:Number.isFinite(target.x)?x:null,y:Number.isFinite(target.y)?y:null},target.number);
  if(!area)return;
  // Exclude vertical arXiv stamps in the outside margin on the first page.
  if(area.x===0 && target.page===1) {
    const stamp=content.items.find(i=>/^arxiv:/i.test(i.str?.trim()) && Math.abs(i.transform[1])>Math.abs(i.transform[0]));
    if(stamp) {
      const [edge]=viewport.convertToViewportPoint(stamp.transform[4],stamp.transform[5]);
      if(edge>0 && edge<viewport.width*.08) {
        area.x=edge+Math.abs(stamp.height)*.27;
        area.width-=area.x;
      }
    }
  }
  // Render just the crop. Vector artwork and composite figures stay intact.
  const scale=target.table ? Math.min(4.5,1700/area.width,Math.sqrt(5000000/(area.width*area.height)))
    : Math.min(5,1500/Math.max(area.width,area.height));
  const crop=page.getViewport({scale,rotation:0,offsetX:-area.x*scale,offsetY:-area.y*scale});
  const sheet=doc.createElement('canvas');
  const w=sheet.width=Math.ceil(area.width*scale),h=sheet.height=Math.ceil(area.height*scale);
  const ctx=sheet.getContext('2d',{willReadFrequently:true});
  const task=page.render({canvasContext:ctx,viewport:crop,annotationMode:0,background:'#fff'});
  rendering(task);
  try { await task.promise; }
  finally { if(live())rendering(null); }
  if(!live())return;
  // Trim only blank paper, leaving a constant visual inset for every aspect ratio.
  const pixels=ctx.getImageData(0,0,w,h).data;
  const band=target.table?pbTableBand(pixels,w,h,scale,area):{first:0,last:h-1};
  if(!band)return;
  let l=w,t=h,r=-1,b=-1;
  for(let row=band.first,k=row*w*4;row<=band.last;row++)for(let col=0;col<w;col++,k+=4) {
    if(pixels[k]>=241 && pixels[k+1]>=241 && pixels[k+2]>=241)continue;
    if(col<l)l=col;
    if(col>r)r=col;
    if(row<t)t=row;
    b=row;
  }
  if(r-l<25*scale || b-t<18*scale)return;
  const canvas=doc.createElement('canvas');
  canvas.width=r-l+1;canvas.height=b-t+1;
  canvas.getContext('2d').drawImage(sheet,-l,-t);
  canvas.className='pb-figure-peek';
  canvas.setAttribute('role','img');
  canvas.setAttribute('aria-label',(target.table?'表 ':'图 ')+area.number+'，第 '+target.page+' 页');
  return canvas;
}


function installCitationPreview(plugin, doc, getReader, dismissNote) {
  const win=doc.defaultView;
  const cache=new WeakMap();
  const imageCache=new WeakMap();
  let renderTask;
  let current=null,panel=null,showTimer,hideTimer,version=0;
  const on=(node,name,fn)=>plugin.registerDomEvent(node,name,fn,true);
  function close(){
    ++version;
    renderTask?.cancel();
    renderTask=null;
    clearTimeout(showTimer);clearTimeout(hideTimer);
    hideTimer=null;
    const old=panel;
    current?.classList.remove('pb-cite-current');
    current=panel=null;
    old?.remove();
  }
  function leave(){
    if(!panel)return close();
    if(!hideTimer)hideTimer=setTimeout(close,190);
  }
  function linkAt(node) {
    const link=node?.closest?.('.linkAnnotation, .annotationLayer a.internalLink');
    if(!link || !link.closest('.page[data-page-number]'))return null;
    const anchor=link.matches('a')?link:link.querySelector('a');
    if(!anchor)return null;
    const internal=link.hasAttribute('data-internal-link') || anchor.matches('.internalLink');
    if(!internal && /^(?:https?:|mailto:|tel:)/i.test(anchor.getAttribute('href')||''))return null;
    return link.closest('.linkAnnotation')||link;
  }
  async function coordinates(host,page,link,n) {
    // The link bounds and PDF coordinates have different origins, scale and rotation.
    let v=host.view.viewer?.child?.pdfViewer?.pdfViewer?.getPageView?.(n-1)?.viewport;
    if(!v?.convertToPdfPoint) v=(await host.document.getPage(n)).getViewport({scale:1});
    const l=link.getBoundingClientRect(), box=page.getBoundingClientRect();
    const w=page.clientWidth,h=page.clientHeight;
    if(!w||!h||!l.width||!l.height)return null;
    const convert=(x,y)=>v.convertToPdfPoint(
      (x-box.left-page.clientLeft)*v.width/w, (y-box.top-page.clientTop)*v.height/h);
    const [x,y]=convert(l.left,l.top),[a,b]=convert(l.right,l.bottom);
    return [Math.min(x,a),Math.min(y,b),Math.max(x,a),Math.max(y,b)];
  }
  function present(link,card) {
    const box=link.getBoundingClientRect();
    const w=doc.documentElement.clientWidth,h=doc.documentElement.clientHeight;
    if(!box.width||!box.height||box.bottom<0||box.top>h||box.right<0||box.left>w)return close();
    dismissNote();
    const above=box.top-18,below=h-box.bottom-18;
    if(card.classList.contains('pb-figure-peek')) {
      const available=Math.max(above,below)-20;
      if(available<50 || w<80)return;
      const scale=Math.min(1,Math.min(680,w-40)/card.width,Math.min(510,h*.54,available)/card.height);
      card.style.width=Math.floor(card.width*scale)+'px';
    }
    panel=card;
    link.classList.add('pb-cite-current');
    if(card.showPopover)card.setAttribute('popover','manual');
    doc.body.appendChild(card);
    if(card.showPopover)card.showPopover();
    const up=above>=card.offsetHeight || above>below;
    card.style.maxHeight=Math.max(60,Math.min(h-20,up?above:below))+'px';
    const left=(box.left+box.right-card.offsetWidth)/2;
    card.style.left=Math.max(10,Math.min(left,w-card.offsetWidth-10))+'px';
    card.style.top=Math.max(8,up?box.top-card.offsetHeight-9:box.bottom+9)+'px';
  }
  function show(link,host,info) {
    const jump=()=>{close();host.goTo(info.page,info.top,info.x)};
    const actions={jump};
    if(info.id) {
      let source;
      try { source=core.parseInput(info.id); } catch { /* Only known identifiers get external actions. */ }
      if(source) {
        const existing=plugin.findExisting(source);
        actions.url=source.url;
        actions.label=existing?'打开笔记':'导入论文';
        actions.primary=()=>{
          close();
          if(existing)return plugin.open(existing);
          const modal=new ImportModal(plugin);
          modal.open();
          modal.source.value=info.id;
          modal.source.oninput?.();
        };
      }
    }
    const card=pbCiteCard(doc,info,actions);
    present(link,card);
  }
  async function figure(link,pdf,n,rect,live) {
    if(!pdf.getPage)return false;
    const source=await pdf.getPage(n);
    if(!source.getAnnotations || !live())return false;
    const dest=pbFigureLink(await source.getAnnotations(),link.dataset.annotationId,rect);
    if(!dest || !live())return false;
    if(!imageCache.has(pdf))imageCache.set(pdf,new Map());
    const figures=imageCache.get(pdf);
    // Identical page-only destinations can refer to different figures.
    const key=/^(?:fig(?:ure)?|tab(?:le)?)[.:_-]/i.test(dest)?dest:JSON.stringify([dest,n,rect]);
    let canvas=figures.get(key);
    if(!canvas) {
      const target=await pbFigureTarget(pdf,source,dest,rect);
      if(!target || !live())return false;
      canvas=await pbFigureCanvas(doc,pdf,target,live,task=>{renderTask=task});
      if(!canvas || !live())return true;
      if(figures.size>=3)figures.delete(figures.keys().next().value);
      figures.set(key,canvas);
    }
    present(link,canvas);
    return true;
  }
  async function read(link,id) {
    const reader=getReader();
    const page=link.closest('.page[data-page-number]');
    const n=Number(page?.dataset.pageNumber);
    const binding=Array.from(reader?.bindings?.values()||[]).find(b=>b.host.view?.contentEl?.contains(link));
    const host=binding?.host;
    if(!n||!host?.document)return;
    const pdf=host.document;
    const live=()=>version===id && current===link && link.isConnected && !host.disposed
      && pdf===host.document && getReader()===reader;
    const rect=await coordinates(host,page,link,n);
    if(!rect||!live())return;
    try {
      if(await figure(link,pdf,n,rect,live))return;
    } catch(error) {
      if(!live())return;
      console.warn('Paper Bridge figure preview',error);
    }
    if(!live()||!host.textRead||!host.citations||!reader.citeLogic)return;
    const index=host.citations(reader.citeLogic);
    if(!index)return;
    const view=await index.page(n);
    if(!live())return;
    const entry=pbCiteEntry(view,rect);
    if(!entry)return;
    if(!cache.has(entry)){
      const proposal=await reader.logic.call('citeProposal',entry.text,entry.breaks);
      cache.set(entry,pbCiteDetails(entry,proposal));
    }
    if(live())show(link,host,cache.get(entry));
  }
  function visit(link){
    clearTimeout(hideTimer);hideTimer=null;
    if(link===current)return;
    const delay=panel?45:300;
    close();
    current=link;
    const id=version;
    showTimer=setTimeout(()=>read(link,id).catch(error=>{
      if(id===version){close();console.warn('Paper Bridge citation preview',error)}
    }),delay);
  }
  function over(e){
    if(e.pointerType==='touch'||e.buttons)return;
    if(panel?.contains(e.target)){clearTimeout(hideTimer);hideTimer=null;return}
    const link=linkAt(e.target);
    if(link)visit(link);
    else if(current)leave();
  }
  on(win,'pointerover',over);
  on(win,'focusin',e=>{if(panel?.contains(e.target)||e.target.matches?.(':focus-visible'))over(e)});
  on(win,'pointerout',e=>{
    if(!current)return;
    if(!e.relatedTarget)return close();
    if(!panel?.contains(e.relatedTarget)&&!current.contains(e.relatedTarget))leave();
  });
  on(win,'focusout',e=>{if(current&&!panel?.contains(e.relatedTarget)&&!current.contains(e.relatedTarget))leave()});
  on(doc,'keydown',e=>{
    if(!current)return;
    if(e.key==='Escape'){
      if(panel?.contains(e.target))current.querySelector('a')?.focus({preventScroll:true});
      close();
    }
    else if(e.key==='Tab'&&!e.shiftKey&&panel&&current.contains(e.target)){
      const button=panel.querySelector('button');
      if(button){e.preventDefault();button.focus()}
    }
  });
  on(doc,'pointerdown',e=>{if(current&&!panel?.contains(e.target))close()});
  on(doc,'scroll',e=>{
    if(!current||!e.target.contains?.(current))return;
    // The browser can finish scrolling the target into view after pointerover/focusin.
    if(!panel && current.matches(':hover,:focus-within'))return;
    close();
  });
  on(win,'resize',close);on(win,'blur',e=>{if(e.target===win)close()});
  plugin.register(close);
  return node=>panel && (panel.contains(node) || current.contains(node));
}

function installPaperAnnotations(plugin) {
  const { Component, MarkdownRenderer, MarkdownRenderChild } = require('obsidian');
  const { app } = plugin;
  const reader=plugin.pdfReader;
  const standardName=path=>/\.pdf\.annotations\.md$/i.test(path);
  // Use the reader's target resolution for renamed notes, wiki links and page ranges.
  function pdfPath(note) {
    if (!reader.sourcePropertyOf(note)) {
      return standardName(note.path) ? note.path.slice(0,-'.annotations.md'.length) : null;
    }
    const target=reader.targetKey(note);
    return target && /\.pdf$/i.test(target) ? target : null;
  }
  const renderComment = (text, el, path, owner) =>
    MarkdownRenderer.render(app,text,el,path,owner).catch(()=>el.setText(text));

  const inkName = key=>reader.inkLabels?.[key] || inkNames[key];
  function mount(el,ctx,center) {
    const main = app.vault.getAbstractFileByPath(ctx.sourcePath);
    if (!main || standardName(main.path) || reader.sourcePropertyOf(main)) return;
    const child = new MarkdownRenderChild(el);
    ctx.addChild(child);
    el.addClass('pb-annotations');
    if (center) el.addClass('pb-center');
    let version = 0, rendered, timer, grouped=center;
    const tagState={selected:new Set()};
    const filters = {page:'',color:'',tag:'',paper:'',query:''};
    function pdfFile() {
      return plugin.findLocalPdfFile(main,app.metadataCache.getFileCache(main)?.frontmatter);
    }
    // Only retain the parsed rows of this open preview. Invalidate on real file events.
    const cached=new Map();
    let currentPdf;
    const clear = () => {
      if (rendered) child.removeChild(rendered);
      rendered = null;
      el.empty();
    };
    function show(rows,problems) {
      clear();
      const bar = el.createDiv({cls:'pb-ann-bar'});
      if (center) {
        const view=el.closest?.('.markdown-preview-view');
        const fileTitle=view?.querySelector('.inline-title');
        const heading=view?.querySelector('.el-h1 h1');
        const duplicate=!!heading && heading.textContent.trim()===fileTitle?.textContent.trim();
        el.classList?.toggle('pb-duplicate-title',duplicate);
        const titled=[heading,fileTitle].some(h=>h?.getClientRects().length && h.textContent.trim());
        if (!titled) bar.createSpan({cls:'pb-center-title',text:'批注中心',attr:{role:'heading','aria-level':'1'}});
      }
      const count=center?bar.createSpan({cls:'pb-center-count',attr:{role:'status','aria-live':'polite','aria-atomic':'true'}}):bar.createEl('strong');
      if (!center && pdfFile()) {
        const open=bar.createEl('button',{text:'打开 PDF 批注',attr:{type:'button'}});
        open.onclick=()=>openPaperPdf(plugin,pdfFile()).catch(err=>plugin.pdfReader.fail(err));
      }
      const body=center?el.createDiv({cls:'pb-center-body'}):el;
      const index=center?body.createDiv({cls:'pb-center-index'}):null;
      const pane=center?body.createDiv({cls:'pb-center-pane'}):el;
      const tools=center?pane.createDiv({cls:'pb-center-tools'}):bar;
      const modes=center?tools.createDiv({cls:'pb-center-order',attr:{role:'group','aria-label':'批注排列'}}):bar;
      const mode=modes.createEl('button',{cls:'pb-ann-mode',attr:{type:'button'}});
      const order=center?modes.createEl('button',{text:'原文顺序',attr:{type:'button'}}):null;
      mode.onclick=()=>{grouped=center?true:!grouped;draw();};
      if (order) order.onclick=()=>{grouped=false;draw();};
      const fields=center?tools.createDiv({cls:'pb-center-fields'}):bar;
      const unique = values => [...new Set(values)];
      const select = (key,label,values,format) => {
        if (values.length<2 || !values.includes(filters[key])) filters[key]='';
        if (values.length<2) return;
        const wrap=center?fields.createDiv({cls:'pb-center-choice'}):fields;
        if (center && key==='color') wrap.addClass('pb-center-colors');
        const field = wrap.createEl('select',{attr:{'aria-label':label}});
        field.createEl('option',{text:label,attr:{value:''}});
        for (const value of values) field.createEl('option',{text:format(value),attr:{value}});
        field.value=filters[key];
        field.onchange=()=>{ filters[key]=field.value; draw(); };
        return field;
      };
      if (center) {
        const titles=new Map(rows.map(r=>[r.pdf,r.paper]));
        const searchBox=bar.createDiv({cls:'pb-center-search'});
        const search=searchBox.createEl('input',{attr:{type:'search',placeholder:'搜索论文、摘录、笔记或标签','aria-label':'搜索全部论文批注'}});
        search.value=filters.query;
        search.oninput=()=>{filters.query=search.value;draw();};
        select('paper','全部论文',[...titles.keys()],key=>titles.get(key));
      } else select('page','全部页码',unique(rows.map(r=>String(r.page))),v=>v==='0'?'无页码':'第 '+v+' 页');
      const colors=Object.keys(inkNames).filter(c=>rows.some(r=>r.color===c));
      const colorSelect=select('color','全部颜色',colors,inkName);
      // Both layouts use the same native filter. Counts include the other active filters.
      const entries=new Map();
      if (center && colorSelect) {
        const palette=index.createDiv({cls:'pb-center-palette',attr:{role:'group','aria-label':'按批注颜色筛选'}});
        for (const key of ['',...colors]) {
          const button=palette.createEl('button',{attr:{type:'button'}});
          if (key) button.dataset.annotatorInk=key;
          button.createSpan({text:key?inkName(key):'全部批注'});
          entries.set(key,{button,number:button.createSpan({cls:'pb-index-count'})});
          button.onclick=()=>{
            colorSelect.value=filters.color===key?'':key;
            colorSelect.onchange();
          };
        }
      }
      const tagBar=center?index.createDiv({cls:'pb-tags-filter'}):null;
      if (!center) select('tag','全部标签',unique(rows.flatMap(r=>r.tags)),v=>'#'+v);
      for (const name of problems) pane.createDiv({cls:'pb-ann-warning',text:'有批注未能读取，请检查 '+name});
      const list = pane.createDiv({cls:'pb-ann-list'});
      function draw() {
        if (rendered) child.removeChild(rendered);
        rendered = child.addChild(new Component());
        list.empty();
        if (order) {
          mode.setText('研究分类');
          mode.setAttribute('aria-pressed',String(grouped));
          order.setAttribute('aria-pressed',String(!grouped));
        } else mode.setText(grouped?'按原文顺序':'按研究分类');
        const q=filters.query.trim().toLowerCase();
        const matches=rows.filter(r=>(!filters.paper||r.pdf===filters.paper)&&
          (!filters.page||String(r.page)===filters.page)&&
          (!filters.tag||r.tags.includes(filters.tag))&&(!q||[r.paper,r.quote,r.text,inkName(r.color),...r.tags].join(' ').toLowerCase().includes(q)));
        const candidates=filters.color?matches.filter(r=>r.color===filters.color):matches;
        const visible=center?pbFilterTags(tagBar,tagState,rows,candidates,draw,rendered,true):candidates;
        if (entries.size) {
          const totals=new Map();
          const selected=[...tagState.selected];
          for (const row of matches) {
            if (!selected.every(t=>row.tags.includes(t))) continue;
            for (const key of ['',row.color]) totals.set(key,(totals.get(key)||0)+1);
          }
          for (const [key,{button,number}] of entries) {
            const n=totals.get(key)||0;
            number.setText(String(n));
            button.disabled=!!key && !n && filters.color!==key;
            button.setAttribute('aria-pressed',String(filters.color===key));
          }
        }
        const total=visible.length===rows.length?rows.length:visible.length+' / '+rows.length;
        const noted=visible.filter(r=>r.text).length;
        count.setText((center?unique(visible.map(r=>r.pdf)).length+' 篇论文 · ':'')+total+' 条批注'+
          (center && noted===visible.length?'':' · '+noted+' 条有笔记'));
        if (!visible.length) list.createDiv({cls:'pb-ann-empty',text:rows.length?'没有符合条件的批注。':'在 PDF 中添加批注后，这里会自动显示摘录和笔记。'});
        const singlePaper=center && visible.length && visible.every(r=>r.pdf===visible[0].pdf);
        if (singlePaper) list.createDiv({cls:'pb-ann-source',text:visible[0].paper});
        for (const color of grouped?Object.keys(inkNames):[null]) {
          const section=color?visible.filter(r=>r.color===color):visible;
          if (!section.length) continue;
          const compact=center && visible.length===1;
          if (color && !compact) {
            const heading=list.createEl('h4',{cls:'pb-ann-group',text:inkName(color)+(center?'':' · '+section.length)});
            if (center) heading.createSpan({cls:'pb-center-number',text:String(section.length)});
            heading.dataset.annotatorInk=color;
          }
          let previousPdf;
          for (const row of section) {
            if (center && !singlePaper && previousPdf!==row.pdf)
              list.createDiv({cls:'pb-ann-source',text:row.paper});
            previousPdf=row.pdf;
            const card=list.createDiv({cls:'pb-ann-card'});
            card.dataset.annotatorInk=row.color;
            const head=card.createDiv({cls:'pb-ann-head'});
            const meta=[row.page?'第 '+row.page+' 页':'全文',row.label];
            if (!center || !grouped || compact) meta.push(inkName(row.color));
            head.createSpan({text:meta.join(' · ')});
            for (const tag of row.tags) head.createSpan({cls:'pb-ann-tag',text:'#'+tag});
            const link=head.createEl('a',{text:'查看原文 ↗',cls:'internal-link',attr:{href:'#'}});
            if (center) link.setAttribute('aria-label','查看原文 · '+row.paper+' · '+meta[0]);
            link.onclick=event=>{
              event.preventDefault();
              event.stopPropagation();
              reader.openNoteTarget(row.note,row.id,'reuse').catch(err=>reader.fail(err));
            };
            if (row.quote) card.createDiv({cls:'pb-ann-quote',text:row.quote});
            if (row.text) renderComment(row.text,card.createDiv({cls:'pb-ann-text markdown-rendered'}),row.note.path,rendered);
          }
        }
      }
      draw();
    }
    async function refresh() {
      const current=++version;
      const target=center?null:pdfFile()?.path;
      currentPdf=target;
      const rows=[], problems=[], active=new Set();
      const files=center || target ? app.vault.getMarkdownFiles() : [];
      for (const note of files) {
        if (current!==version) return;
        if (note===main) continue;
        try {
          const pdf=pdfPath(note);
          if (!pdf || (!center && pdf!==target)) continue;
          active.add(note);
          let entry=cached.get(note);
          if (!entry) {
            const source=await app.vault.read(note);
            if (current!==version) return;
            const parsed=await reader.logic.call('readSome',source);
            if (current!==version) return;
            entry={rows:annotationRows(parsed,source),broken:!!parsed.problems?.length};
            cached.set(note,entry);
          }
          const name=pdf.split('/').pop();
          const paper=/^paper\.pdf$/i.test(name)?pdf.split('/').at(-2)||name:name.replace(/\.pdf$/i,'');
          for (const row of entry.rows) rows.push({...row,note,pdf,paper});
          if (entry.broken) problems.push(note.path);
        } catch (err) {
          problems.push(note.path);
          console.warn('Paper Bridge annotation preview',err);
        }
      }
      if (current!==version) return;
      for (const note of cached.keys()) if (!active.has(note)) cached.delete(note);
      rows.sort((a,b)=>a.pdf.localeCompare(b.pdf,'zh-CN')||a.page-b.page||a.pos-b.pos);
      show(rows,problems);
    }
    function scheduleRefresh() {
      version++;
      clearTimeout(timer);
      timer=setTimeout(refresh,120);
    }
    function relevant(file,old) {
      if (file===main) return !center && currentPdf!==pdfFile()?.path;
      if (cached.has(file) || file===main.parent) return true;
      if (file.children) return !!old;
      if (/\.pdf$/i.test(file.path) || /\.pdf$/i.test(old)) return true;
      if (file.extension!=='md' && !standardName(old)) return false;
      if (center) return standardName(file.path) || standardName(old) || !!reader.sourcePropertyOf(file);
      return !!currentPdf && (old===currentPdf+'.annotations.md' || pdfPath(file)===currentPdf);
    }
    for (const event of ['modify','create','delete','rename']) {
      child.registerEvent(app.vault.on(event,(file,old)=>{
        if (!relevant(file,old)) return;
        cached.delete(file);
        scheduleRefresh();
      }));
    }
    // Obsidian can publish a file change before its new frontmatter is indexed.
    child.registerEvent(app.metadataCache.on('changed',file=>{
      if (relevant(file)) scheduleRefresh();
    }));
    child.registerEvent(app.workspace.on('paper-bridge:annotation-settings',scheduleRefresh));
    child.register(()=>{version++;clearTimeout(timer);cached.clear();});
    refresh();
  }
  plugin.registerMarkdownCodeBlockProcessor('paper-annotations',(_,el,ctx)=>mount(el,ctx,false));
  plugin.registerMarkdownCodeBlockProcessor('paper-annotation-center',(_,el,ctx)=>mount(el,ctx,true));

  // Only the open PDF selection toolbar receives plain-letter shortcuts.
  const doc = app.workspace.containerEl.ownerDocument;
  plugin.registerDomEvent(doc.defaultView,'keydown',event=>{
    if (event.defaultPrevented || event.repeat || event.isComposing || event.keyCode===229 ||
        event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
        event.target?.isContentEditable || event.target?.closest?.('input, textarea, select')) return;
    const key=event.key.toLowerCase();
    const keys=reader.selectionKeys;
    if (keys.note===key || keys.style===key) return;
    const style=key===keys.mark?'highlight':({u:'underline',w:'squiggly'})[key];
    if (!style) return;
    const actions=reader.selectionActions;
    if (!actions?.menu?.isConnected || actions.offered || !actions.capture?.file || !reader.isPdfSource(actions.capture.file) ||
        typeof actions.run!=='function' || doc.getSelection()?.isCollapsed) return;
    event.preventDefault();
    event.stopPropagation();
    actions.style=style;
    actions.run('highlight');
  },true);

  const selector='.annotator-native-mark.has-note';
  let timer, popup, owner, target, leaveTimer, anchorX;
  // A pinned note belongs to the window, even if PDF.js recycles the highlighted page.
  let pinned=false, cancelDrag;
  function dismiss() { if (!pinned) close(); }
  function leave() {
    if (pinned) return;
    if (!popup) return close();
    if (!leaveTimer) leaveTimer=setTimeout(close,180);
  }
  function close() {
    cancelDrag?.();
    cancelDrag=null;
    pinned=false;
    clearTimeout(timer);
    clearTimeout(leaveTimer);
    leaveTimer=null;
    target?.classList.remove('pb-ann-previewing');
    target=null; // Removing a focused popover fires focusout synchronously.
    popup?.remove();
    if (owner) plugin.removeChild(owner);
    popup=owner=null;
  }
  const clamp=(v,min,max)=>Math.min(max,Math.max(min,v));
  function fit({left,top,width,height}) {
    const {clientWidth:w,clientHeight:h}=doc.documentElement;
    width=clamp(width,280,w-16);
    height=clamp(height,120,h-16);
    Object.assign(popup.style,{
      width:width+'px',height:height+'px',maxHeight:'none',
      left:clamp(left,8,w-width-8)+'px',top:clamp(top,8,h-height-8)+'px'
    });
  }
  function preview(mark) {
    if (target!==mark || !mark.isConnected) return close();

    const el=doc.body.createDiv({cls:'pb-ann-popover',attr:{role:'group','aria-label':'批注预览'}});
    popup=el;
    el.dataset.annotatorInk=mark.dataset.annotatorInk || 'yellow';
    const page=mark.closest('.page')?.dataset.pageNumber;
    const bar=el.createDiv({cls:'pb-ann-toolbar'});
    bar.createDiv({cls:'pb-ann-kind',text:inkName(el.dataset.annotatorInk)+(page?' · 第 '+page+' 页':'')});
    const pin=bar.createEl('button',{cls:'clickable-icon pb-ann-pin',attr:{type:'button'}});
    const exit=bar.createEl('button',{cls:'clickable-icon',attr:{type:'button','aria-label':'关闭预览',title:'关闭预览'}});
    setIcon(exit,'x');
    exit.onclick=close;
    const body=el.createDiv({cls:'pb-ann-text'});
    const more=el.createEl('button',{cls:'pb-ann-more',text:'查看完整笔记',attr:{type:'button'}});
    more.hidden=true;
    const place=()=>{
      if (pinned) return;
      const box=mark.getBoundingClientRect();
      const viewport=doc.documentElement.clientHeight;
      const above=box.top-18, below=viewport-box.bottom-18;
      const full=el.classList.contains('pb-ann-full');
      // Markdown tables can be much taller than the initial plain-text fallback.
      el.style.maxHeight=viewport*(full ? .65 : .38)+'px';
      if (!full) more.hidden=body.scrollHeight<=body.clientHeight+1;
      const up=above>=el.offsetHeight || above>below;
      const room=Math.max(80,up?above:below);
      el.style.maxHeight=Math.min(room,viewport*(full ? .65 : .38))+'px';
      if (!full) more.hidden=body.scrollHeight<=body.clientHeight+1;
      el.style.left=Math.max(8,Math.min((anchorX??box.left)-32,doc.documentElement.clientWidth-el.offsetWidth-12))+'px';
      el.style.top=Math.max(8,Math.min(up?box.top-el.offsetHeight-10:box.bottom+10,viewport-el.offsetHeight-8))+'px';
    };
    function updatePin() {
      el.classList.toggle('pb-ann-pinned',pinned);
      pin.title=pinned?'取消固定':'固定预览';
      pin.setAttribute('aria-label',pin.title);
      pin.setAttribute('aria-pressed',String(pinned));
      setIcon(pin,pinned?'pin-off':'pin');
      bar.title=pinned?'拖动移动预览':'拖动即可固定并移动预览';
    }
    function dock(rect,expand) {
      clearTimeout(leaveTimer);
      leaveTimer=null;
      pinned=true;
      updatePin();
      if (!expand) return fit(rect);
      // Give tables extra space. Keep short notes compact and scroll long ones.
      const width=Math.min(Math.max(rect.width,560),doc.documentElement.clientWidth-16);
      el.style.width=width+'px';
      const height=Math.min(doc.documentElement.clientHeight*.65,
        el.offsetHeight-body.clientHeight+body.scrollHeight+2);
      fit({left:rect.right-width,top:rect.top,width,height});
    }
    updatePin();
    pin.onclick=()=>{
      if (!pinned) return dock(el.getBoundingClientRect(),true);
      const box=mark.getBoundingClientRect();
      if (!mark.isConnected || !box.width || box.bottom<0 || box.top>win.innerHeight) return close();
      pinned=false;
      updatePin();
      el.style.width=el.style.height='';
      place();
      if (!el.matches(':hover') && !mark.matches(':hover')) leave();
    };

    // Capture only on the title strip and edges. The note remains selectable.
    function grip(handle,edge) {
      handle.onpointerdown=e=>{
        if (e.button!==0 || !e.isPrimary || e.target.closest('button')) return;
        e.preventDefault();
        const r=el.getBoundingClientRect();
        handle.setPointerCapture(e.pointerId);
        // Apply the release position even when the last pointermove was coalesced.
        cancelDrag?.();
        const control=new win.AbortController();
        const end=()=>{control.abort(); cancelDrag=null;};
        const move=m=>{
          if (m.pointerId!==e.pointerId || popup!==el) return;
          const dx=m.clientX-e.clientX,dy=m.clientY-e.clientY;
          if (!pinned) {
            if (Math.abs(dx)+Math.abs(dy)<3) return;
            dock(r,false);
          }
          if (!edge) return fit({left:r.left+dx,top:r.top+dy,width:r.width,height:r.height});
          const left=edge.includes('w')?clamp(r.left+dx,8,r.right-280):r.left;
          const top=edge.includes('n')?clamp(r.top+dy,8,r.bottom-120):r.top;
          const right=edge.includes('e')?clamp(r.right+dx,left+280,win.innerWidth-8):r.right;
          const bottom=edge.includes('s')?clamp(r.bottom+dy,top+120,win.innerHeight-8):r.bottom;
          fit({left,top,width:right-left,height:bottom-top});
        };
        const opts={capture:true,signal:control.signal};
        win.addEventListener('pointermove',move,opts);
        win.addEventListener('pointerup',m=>{
          if (m.pointerId!==e.pointerId) return;
          end();
          move(m);
        },opts);
        win.addEventListener('pointercancel',end,opts);
        win.addEventListener('blur',end,{signal:control.signal});
        handle.addEventListener('lostpointercapture',end,opts);
        cancelDrag=end;
      };
    }
    grip(bar,'');
    for (const edge of ['n','s','e','w','ne','nw','se','sw']) {
      const handle=el.createDiv({cls:'pb-ann-grip',attr:{'data-edge':edge,'aria-hidden':'true'}});
      handle.style.cursor=edge+'-resize';
      grip(handle,edge);
    }
    // Annotator puts the plain-text note on every line. Show it while Markdown loads.
    body.setText(mark.getAttribute('aria-label') || '');
    more.onclick=()=>{
      const full=el.classList.toggle('pb-ann-full');
      if (!full) body.scrollTop=0;
      more.setText(full?'收起':'查看完整笔记');
      more.setAttribute('aria-expanded',String(full));
      place();
    };
    if (el.showPopover) {
      el.setAttribute('popover','manual');
      el.showPopover();
    }
    place();
    mark.classList.add('pb-ann-previewing');
    const binding=Array.from(reader?.bindings?.values() || []).find(b=>b.host.view?.contentEl?.contains(mark));
    const file=binding?.file || app.workspace.getLeavesOfType('pdf').find(l=>l.view.contentEl?.contains(mark))?.view.file?.path;
    const record=reader?.notes?.get(file)?.records?.find(r=>r.id===mark.dataset.annotationId);
    if (!record?.text?.trim()) return;
    owner=plugin.addChild(new Component());
    const content=doc.createElement('div');
    content.className='markdown-rendered';
    renderComment(record.text,content,reader.noteHolding?.(file,record.id)?.path||file,owner).then(()=>{
      if (popup!==el || !content.hasChildNodes()) return;
      body.replaceChildren(content);
      place();
    });
  }
  function schedule(mark) {
    if (pinned) return;
    if (!mark) return target && leave();
    clearTimeout(leaveTimer);
    leaveTimer=null;
    if (mark===target || (popup && mark.dataset.annotationId===target.dataset.annotationId &&
        mark.closest('.page')===target.closest('.page'))) return;
    close();
    target=mark;
    timer=setTimeout(()=>preview(mark),240);
  }
  function hover(event) {
    if (pinned || event.pointerType==='touch' || event.buttons) return;
    const node=event.composedPath()[0];
    if (citationActive(node)) return schedule(null);
    if (popup?.contains(node)) return schedule(target);
    if (!popup) anchorX=event.clientX;
    const page=node.closest?.('.page[data-page-number]');
    if (!page) return schedule(null);
    // PDF.js may receive the mouse on its text or link layer above the painted note.
    const mark=node.closest(selector);
    if (mark) return schedule(mark);
    for (const line of page.querySelectorAll(selector)) {
      const r=line.getBoundingClientRect();
      if (event.clientX>=r.left && event.clientX<r.right && event.clientY>=r.top && event.clientY<r.bottom)
        return schedule(line);
    }
    schedule(null);
  }
  const win=doc.defaultView;
  plugin.registerDomEvent(win,'pointerover',hover,true);
  plugin.registerDomEvent(win,'mousemove',hover,true);
  plugin.registerDomEvent(win,'pointerout',e=>{
    if (pinned || !target) return;
    if (!e.relatedTarget) return close();
    if (popup?.contains(e.relatedTarget)) return;
    if (!target.closest('.page')?.contains(e.relatedTarget)) leave();
  },true);
  plugin.registerDomEvent(win,'focusin',e=>{
    if (e.target.matches?.('.page[data-page-number] '+selector)) { anchorX=null; schedule(e.target); }
  },true);
  plugin.registerDomEvent(win,'focusout',e=>{
    if (!target || (e.target!==target && !popup?.contains(e.target))) return;
    if (e.relatedTarget!==target && !popup?.contains(e.relatedTarget)) dismiss();
  },true);
  plugin.registerDomEvent(win,'blur',dismiss);
  plugin.registerDomEvent(win,'resize',()=>{
    if (pinned) fit(popup.getBoundingClientRect());
    else close();
  });
  plugin.registerDomEvent(doc,'scroll',e=>{
    if (target && e.target.contains?.(target)) dismiss();
  },true);
  plugin.registerDomEvent(doc,'pointerdown',e=>{if(!popup?.contains(e.target)) dismiss();},true);
  plugin.registerDomEvent(doc,'keydown',e=>{if(e.key==='Escape')close();});
  plugin.register(close);
  const citationActive=installCitationPreview(plugin,doc,()=>reader,dismiss);
}
