// A continued quote has one ordinary PDF target per drag. Never infer a range
// from the outer endpoints: the gap can be a column, a figure or whole pages.
function pbJoinedParts(record, pages, fingerprint) {
  const parts=[];
  for (const target of record.target || []) {
    const found=Sh({...record,nativePdf:undefined,target:[target]},pages,fingerprint);
    if (!Array.isArray(found) || !found.length) return '未定位，续选的部分文字已变化。';
    parts.push(...found);
  }
  return parts.length ? parts : '未定位，续选缺少原文。';
}

async function pbJoinedRecord(host, selection, text, id) {
  const targets=[];
  let result;
  for (const item of selection.pdfSelections) {
    if (St(item.file)!==selection.file || item.nativeOwner!==selection.nativeOwner ||
        item.revision!==selection.revision || item.pdfSelections) {
      throw new Error('原文已变化，请重新续选。');
    }
    // Use the existing PDF verifier and quote anchors for every piece.
    const record=await host.payload({...item,file:host.view.file.path},text,id);
    result ||= record;
    targets.push(record.target[0]);
  }
  if (!result) throw new Error('请先选择 PDF 文字。');
  if (targets.length===1) return result;
  result.target=targets;
  result.nativePdf.continued=true;
  // Markdown displays the first target's suffix immediately after the excerpt.
  targets[0].selector.find(s=>s.type==='TextQuoteSelector').suffix='';
  return result;
}

function pbPartRanges(root,parts) {
  const indexes=new Map(), ranges=[];
  for (const part of parts) {
    let index=indexes.get(part.page);
    if (!index) {
      const layer=root.querySelector('.page[data-page-number="'+part.page+'"] .textLayer');
      if (!layer || layer.hidden) continue;
      indexes.set(part.page,index=cr(layer));
    }
    const range=Rn(index,part.start,part.end);
    if (range) ranges.push(range);
  }
  return ranges;
}

function pbContinueButton(actions,host) {
  const {document:doc,menu}=actions;
  function button(label,title,click) {
    const el=doc.createElement('button');
    el.className='pb-part-action';
    el.type='button';
    el.textContent=label;
    el.title=title;
    el.onpointerdown=e=>e.preventDefault();
    el.onclick=click;
    menu.appendChild(el);
    return el;
  }
  const start=button('＋ 续选','保留这段文字，继续选择同一篇 PDF 中的其他段落',()=>{
    const first=actions.capture, items=[];
    const root=host.view.contentEl, win=doc.defaultView;
    const status=doc.createElement('span');
    const session={
      host,add,paint,
      cancel:()=>actions.hide(),
      close(){
        host.continuation=null;
        actions.continuation=null;
        win.CSS.highlights?.delete('pb-continued');
      }
    };
    function paint() {
      if (!root.isConnected || !host.isCurrent({...first,file:St(first.file)})) return actions.hide();
      const pane=root.getBoundingClientRect();
      menu.style.setProperty('--pb-center',(pane.left+pane.width/2)+'px');
      menu.style.setProperty('--pb-width',Math.max(200,pane.width-16)+'px');
      menu.style.setProperty('--pb-bottom',Math.max(12,win.innerHeight-pane.bottom+12)+'px');
      if (win.CSS.highlights && win.Highlight) {
        win.CSS.highlights.set('pb-continued',new win.Highlight(...pbPartRanges(root,actions.capture.pdfParts)));
      }
    }
    function refresh() {
      const pdfParts=items.flatMap(x=>x.parts);
      const exact=pdfParts.map(p=>{
        const page=host.pages[p.page-1];
        return host.asRead(p.page,page.text,p.start,p.end).trim();
      }).join(' ');
      actions.capture={...first,exact,pdfParts,pdfSelections:items.map(x=>x.selection)};
      status.textContent='已选 '+items.length+' 段 · 继续划选';
      paint();
    }
    function add(selection) {
      if (selection.file!==first.file || selection.nativeOwner!==first.nativeOwner ||
          selection.revision!==first.revision || !host.isCurrent({...selection,file:St(selection.file)})) {
        actions.hide();
        return;
      }
      const page=host.pages[selection.page-1];
      if (!page) return new L.Notice('PDF 文字正在加载，请稍后再续选。');
      const parts=Ra(host.pages,{...selection,exact:selection.pdfSourceText||selection.exact},
        {start:page.offset+selection.start,end:page.offset+selection.end});
      if (!Array.isArray(parts) || !parts.length) return new L.Notice('无法定位这段文字，请重新选择。');
      doc.getSelection()?.removeAllRanges();
      if (items.some(x=>x.parts.some(a=>parts.some(b=>a.page===b.page && a.start<b.end && b.start<a.end)))) {
        return new L.Notice('这段文字与已选内容重叠，请只选新增部分。');
      }
      if (items.reduce((n,x)=>n+x.selection.exact.length,selection.exact.length)>20000) {
        return new L.Notice('批注过长，请分成多条批注。');
      }
      items.push({selection,parts});
      refresh();
    }
    add(first);
    if (!items.length || !actions.menu) return;
    actions.continuation=host.continuation=session;
    start.remove();
    menu.classList.add('pb-continuing');
    status.className='pb-part-count';
    status.setAttribute('role','status');
    menu.appendChild(status);
    button('撤销','撤销上一段',()=>{items.pop();items.length?refresh():actions.hide()});
    button('完成','用当前颜色和标记样式保存为一条批注',()=>actions.run('highlight')).classList.add('pb-part-done');
    button('取消','取消全部续选（Esc）',session.cancel);
  });
}
