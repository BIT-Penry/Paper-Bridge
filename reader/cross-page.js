// Keep PDF.js offsets intact. Only the visible spans crossing a page edge are clipped.
function pdfPageEdges(items, view, number) {
  if (!view || !(view[3] > view[1])) return;
  const lines=[];
  let offset=0;
  for (const item of items) {
    const text=item.str || '', start=offset;
    offset+=text.length;
    if (!text.trim() || !item.transform || !item.height) continue;
    const [a,b,,,x,y]=item.transform;
    if (Math.abs(b)>Math.abs(a)) continue;
    let line=lines.at(-1);
    if (!line || Math.abs(line.y-y)>.35*item.height) {
      line={start,x,y,size:item.height,text:''};
      lines.push(line);
    }
    line.text+=text;
    line.end=offset;
  }
  if (lines.length<2) return;
  const margin=.08*(view[3]-view[1]);
  function folio(row, next, edge) {
    if (!row || !next || Math.abs(row.y-edge)>margin || Math.abs(row.y-next.y)<1.65*row.size) return false;
    const match=/^(?:[-–—]|page|第)?\s*(\d{1,4})(?:\s*(?:\/|of)\s*\d+)?\s*(?:[-–—]|页)?$/i.exec(row.text.trim());
    return match && (+match[1]===number || Math.abs(row.x-(view[0]+view[2])/2)<.08*(view[2]-view[0]));
  }
  let first=0, last=offset;
  if (folio(lines[0],lines[1],view[3])) {
    lines.shift();
    first=lines[0].start;
  }
  if (folio(lines.at(-1),lines.at(-2),view[1])) {
    lines.pop();
    last=lines.at(-1).end;
  }
  let head=first, foot=last;

  // Require a caption, a block gap and a return to prose. A number or a short
  // line on its own is not enough to identify figure or table text.
  const label=/^(?:fig(?:ure)?\.?|table|图|表)\s*[A-Z]?\d+/i;
  if (lines.some(l=>label.test(l.text.trim()))) {
    const prose=lines.filter(l=>/\p{L}/u.test(l.text) && l.text.trim().length>=22);
    // A large, isolated section heading is not the running text size.
    const sizes=prose.map(l=>l.size).sort((a,b)=>a-b);
    const size=sizes[Math.floor(sizes.length*.75)];
    const body=prose.filter(l=>l.size>=.95*size);
    const caption=l=>label.test(l.text.trim()) && l.size<.95*size;
    const gap=i=>lines[i-1].y-lines[i].y>1.8*size;
    if (body.length) {
      let top=lines.indexOf(body[0]), bottom=lines.indexOf(body.at(-1));
      while (top>0 && !gap(top)) top--;
      while (bottom+1<lines.length && !gap(bottom+1)) bottom++;
      if (lines.slice(0,top).some(caption)) head=lines[top].start;
      if (lines.slice(bottom+1).some(caption)) foot=lines[bottom].end;
    }
  }
  return {first,last,head,foot};
}

function pdfPageRange(page, from, to) {
  const {offset,text,edge}=page;
  let start=Math.max(from-offset,0), end=Math.min(to-offset,text.length);
  if (start>=end) return [];
  // If the user starts or ends inside a figure, keep that endpoint.
  if (edge && from<offset && end>edge.first) start=end>edge.head ? edge.head : edge.first;
  if (edge && to>offset+text.length && start<edge.last) end=start<edge.foot ? edge.foot : edge.last;
  return [{page:page.number,start,end}];
}

function pdfCrossSelection(host, selection) {
  const page=host.pages.find(p=>p.number===selection.page);
  if (!page) return selection;
  const parts=Ra(host.pages,selection,{start:page.offset+selection.start,end:page.offset+selection.end});
  if (!Array.isArray(parts) || parts.length<2) return selection;
  const exact=parts.map(part=>{
    const text=host.pages.find(p=>p.number===part.page).text;
    return host.asRead(part.page,text,part.start,part.end);
  }).join(' ');
  return {...selection,exact,pdfSourceText:selection.exact,pdfParts:parts};
}

function pdfDraftRects(range, style, selection) {
  if (!selection?.pdfParts) return pdfLineRects(range,style);
  const root=range.commonAncestorContainer;
  const rects=[];
  for (const part of selection.pdfParts) {
    const layer=root.querySelector('.page[data-page-number="'+part.page+'"] .textLayer');
    if (!layer) continue;
    const slice=Rn(cr(layer),part.start,part.end);
    if (slice) rects.push(...pdfLineRects(slice,style));
  }
  return rects;
}
