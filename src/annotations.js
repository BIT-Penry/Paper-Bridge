// The paper owns only the preview block. Annotator owns every quote and comment.
function withAnnotationPreview(text) {
  if (/^```paper-annotations\s*$/m.test(text)) return text;
  return text.trimEnd() + '\n\n## 精读批注\n\n```paper-annotations\n```\n';
}

const inkNames = {yellow:'核心观点',orange:'仿真实验',pink:'真机实验',purple:'局限性',blue:'技术细节',green:'研究启发'};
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
  function leave() {
    if (!popup) return close();
    if (!leaveTimer) leaveTimer=setTimeout(close,180);
  }
  function close() {
    clearTimeout(timer);
    clearTimeout(leaveTimer);
    leaveTimer=null;
    target?.classList.remove('pb-ann-previewing');
    target=null; // Removing a focused popover fires focusout synchronously.
    popup?.remove();
    if (owner) plugin.removeChild(owner);
    popup=owner=null;
  }
  function preview(mark) {
    if (target!==mark || !mark.isConnected) return close();
    const box=mark.getBoundingClientRect();
    const el=doc.body.createDiv({cls:'pb-ann-popover',attr:{role:'group','aria-label':'批注预览'}});
    popup=el;
    el.dataset.annotatorInk=mark.dataset.annotatorInk || 'yellow';
    const page=mark.closest('.page')?.dataset.pageNumber;
    el.createDiv({cls:'pb-ann-kind',text:inkName(el.dataset.annotatorInk)+(page?' · 第 '+page+' 页':'')});
    const body=el.createDiv({cls:'pb-ann-text'});
    const more=el.createEl('button',{cls:'pb-ann-more',text:'查看完整笔记',attr:{type:'button'}});
    more.hidden=true;
    const place=()=>{
      const viewport=doc.documentElement.clientHeight;
      const above=box.top-18, below=viewport-box.bottom-18;
      // Keep the popover on the roomier side through Markdown rendering and expansion.
      const up=above>=below;
      const room=Math.max(80,up?above:below);
      const full=el.classList.contains('pb-ann-full');
      el.style.maxHeight=Math.min(room,viewport*(full ? .65 : .38))+'px';
      if (!full) more.hidden=body.scrollHeight<=body.clientHeight+1;
      el.style.left=Math.max(8,Math.min((anchorX??box.left)-32,doc.documentElement.clientWidth-el.offsetWidth-12))+'px';
      el.style.top=Math.max(8,Math.min(up?box.top-el.offsetHeight-10:box.bottom+10,viewport-el.offsetHeight-8))+'px';
    };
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
    if (event.pointerType==='touch' || event.buttons) return;
    const node=event.composedPath()[0];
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
    if (!target) return;
    if (!e.relatedTarget) return close();
    if (popup?.contains(e.relatedTarget)) return;
    if (!target.closest('.page')?.contains(e.relatedTarget)) leave();
  },true);
  plugin.registerDomEvent(win,'focusin',e=>{
    if (e.target.matches?.('.page[data-page-number] '+selector)) { anchorX=null; schedule(e.target); }
  },true);
  plugin.registerDomEvent(win,'focusout',e=>{
    if (!target || (e.target!==target && !popup?.contains(e.target))) return;
    if (e.relatedTarget!==target && !popup?.contains(e.relatedTarget)) close();
  },true);
  plugin.registerDomEvent(win,'blur',close);
  plugin.registerDomEvent(doc,'scroll',e=>{
    if (target && e.target.contains?.(target)) close();
  },true);
  plugin.registerDomEvent(doc,'pointerdown',e=>{if(!popup?.contains(e.target)) close();},true);
  plugin.registerDomEvent(doc,'keydown',e=>{if(e.key==='Escape')close();});
  plugin.register(close);
}
