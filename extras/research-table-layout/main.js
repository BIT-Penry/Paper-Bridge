'use strict';
const {Plugin, Notice} = require('obsidian');
const TABLES='.cm-table-widget table.table-editor, .markdown-preview-view .el-table > table';
const H=['left','center','right'], V=['top','middle','bottom'];
const LABELS=['左上','上方居中','右上','左侧居中','正中','右侧居中','左下','下方居中','右下'];
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
const blank=()=>({widths:[],heights:{},cells:{}});
const count=t=>t.rows[0]?.cells.length||0;
const point=c=>[c.parentElement.rowIndex,c.cellIndex];
const trim=s=>s.trim().replace(/\s+/g,' ');
const labels=t=>Array.from(t.rows[0].cells,c=>trim((c.querySelector('.table-cell-wrapper')||c).textContent));
function research(names) {
  return names.length===4 && /^(类别|分类|类型)$/.test(names[0]) && /^(方法|模型|算法)$/.test(names[1])
    && /架构|观测|控制/.test(names[2]) && /对照|作用|实验/.test(names[3]);
}
// Store no cell text. Distinguish tables with the same header in one note.
function signature(text) {
  let h=2166136261;
  for(let i=0;i<text.length;i++)h=Math.imul(h^text.charCodeAt(i),16777619);
  return (h>>>0).toString(36);
}
function tableId(table,container,view) {
  const key=labels(table).join('\u001f');
  let occurrence=0;
  // Live Preview virtualizes long notes. Count identical header lines in
  // the document, not just the widgets currently mounted on screen.
  if(view) {
    let line, doc;
    if(table.closest('.cm-table-widget')) {
      const cm=view.editor?.cm;
      if(cm && cm.dom.contains(table)) {
        doc=cm.state.doc;
        line=doc.lineAt(cm.posAtDOM(table)).number-1;
      }
    } else line=view.previewMode?.renderer?.sections?.find(s=>s.el?.contains(table))?.start?.line;
    if(Number.isInteger(line)) {
      const lines=doc ? doc.sliceString(0,doc.line(line+1).to).split('\n') : view.data?.split('\n');
      if(lines?.[line]?.includes('|')) {
        const normalize=s=>trim(s).replace(/\s*\|\s*/g,'|').replace(/^\||\|$/g,'');
        const header=normalize(lines[line]);
        for(let i=0;i<line;i++)if(lines[i].includes('|') && normalize(lines[i])===header && /^\s*\|?\s*:?-{2,}/.test(lines[i+1]))occurrence++;
        return signature(header)+'-'+occurrence;
      }
    }
  }
  for(const t of container.querySelectorAll(TABLES)) {
    if(t===table)break;
    if(count(t)&&labels(t).join('\u001f')===key) occurrence++;
  }
  return signature(key)+'-'+occurrence;
}

function cleanLayout(data) {
  const out=blank();
  if(Array.isArray(data?.widths)&&data.widths.every(n=>Number.isFinite(n)&&n>=40&&n<=2400))out.widths=data.widths;
  for(const [k,n] of Object.entries(data?.heights||{}))
    if(/^\d+$/.test(k)&&Number.isFinite(n)&&n>=22&&n<=2000)out.heights[k]=n;
  for(const [k,n] of Object.entries(data?.cells||{}))
    if(/^\d+,\d+$/.test(k)&&Number.isInteger(n)&&n>=0&&n<9)out.cells[k]=n;
  return out;
}

function clearLayout(t) {
  t.removeAttribute('data-rbt');
  t.style.removeProperty('--rbt-width');
  for(const el of t.querySelectorAll('[data-rbt-align],[data-rbt-col],[data-rbt-height]')) {
    for(const attr of ['align','col','height'])el.removeAttribute('data-rbt-'+attr);
    for(const prop of ['x','y','col','height'])el.style.removeProperty('--rbt-'+prop);
  }
}
function colWidths(t,widths) {
  t.dataset.rbt='fixed';
  t.style.setProperty('--rbt-width',widths.reduce((a,b)=>a+b,0)+'px');
  widths.forEach((w,i)=>{
    const cell=t.rows[0].cells[i];
    cell.dataset.rbtCol='';
    cell.style.setProperty('--rbt-col',w+'px');
  });
}
function rowHeight(row,h) {
  row.dataset.rbtHeight='';
  row.style.setProperty('--rbt-height',h+'px');
}
function render(t,style) {
  if(t.hasAttribute('data-rbt'))clearLayout(t);
  if(!count(t))return;
  const preset=research(labels(t));
  if(!style&&!preset)return;
  const {widths,heights,cells}=style||blank();
  t.dataset.rbt=preset?'research':'custom';
  if(widths.length===count(t))colWidths(t,widths);
  for(const row of t.rows) {
    const r=row.rowIndex;
    if(heights[r])rowHeight(row,heights[r]);
    for(const cell of row.cells) {
      const c=cell.cellIndex;
      const n=cells[r+','+c];
      if(n==null&&!preset)continue;
      const x=n==null ? (cell.getAttribute('align')||t.rows[0].cells[c]?.getAttribute('align')||(c<2?'center':'left')) : H[n%3];
      cell.dataset.rbtAlign='';
      cell.style.setProperty('--rbt-x',H.includes(x)?x:'left');
      cell.style.setProperty('--rbt-y',n==null?'middle':V[Math.floor(n/3)]);
    }
  }
}
function natural(t,c) {
  const doc=t.ownerDocument,measure=doc.createElement('span');
  measure.className='rbt-measure';
  doc.body.append(measure);
  let width=56;
  try {
    for(const row of t.rows) {
      const cell=row.cells[c];if(!cell)continue;
      const text=cell.querySelector('.table-cell-wrapper')||cell;
      const css=doc.defaultView.getComputedStyle(text);
      measure.style.font=css.font;measure.style.letterSpacing=css.letterSpacing;
      measure.textContent=text.innerText||text.textContent;
      const pad=parseFloat(css.paddingLeft)+parseFloat(css.paddingRight);
      width=Math.max(width,measure.getBoundingClientRect().width+pad+5);
    }
  } finally {measure.remove();}
  return Math.min(Math.ceil(width),Math.max(220,Math.floor(doc.defaultView.innerWidth*.55)));
}
function edge(e) {
  if(e.target.closest?.('button,input,.table-row-drag-handle,.table-col-drag-handle,.table-add-button'))return;
  const cell=e.target.closest?.('td,th'), table=cell?.closest('table');
  if(!table?.matches(TABLES)||!count(table))return;
  const b=cell.getBoundingClientRect(),[r,c]=point(cell);
  const {clientX:x,clientY:y}=e;
  if(Math.abs(x-b.right)<=4)return {table,col:c};
  if(c>0&&Math.abs(x-b.left)<=4)return {table,col:c-1};
  if(Math.abs(y-b.bottom)<=4)return {table,row:r};
  if(r>0&&Math.abs(y-b.top)<=4)return {table,row:r-1};
}
function widthsOf(t) {
  return Array.from(t.rows[0].cells,c=>clamp(Math.round(c.getBoundingClientRect().width),40,2400));
}

function picker(cell,x,y,layout,apply) {
  const doc=cell.ownerDocument,win=doc.defaultView,t=cell.closest('table');
  const value=cleanLayout(layout);
  const panel=doc.body.createDiv({cls:'rbt-panel',attr:{role:'dialog','aria-label':'表格排版'}});
  const scopes=panel.createDiv({cls:'rbt-scopes'}),grid=panel.createDiv({cls:'rbt-grid'});
  const footer=panel.createDiv({cls:'rbt-tools'});
  const [row,col]=point(cell);
  const selected=Array.from(t.querySelectorAll('td.is-selected,th.is-selected'));
  const multiple=selected.length>1&&selected.includes(cell);
  let scope=0;
  function button(parent,text,label,action){
    const b=parent.createEl('button',{text,attr:{type:'button','aria-label':label,title:label}});
    b.addEventListener('click',action);return b;
  }
  function choose(i){
    scope=i;
    Array.from(scopes.children).forEach((el,j)=>el.setAttribute('aria-pressed',String(i===j)));
  }
  [multiple?'选区':'本格','整行','整列','全表'].forEach((s,i)=>button(scopes,s,s,()=>choose(i)));
  choose(0);
  function align(n){
    for(const r of t.rows)for(const c of r.cells){
      const [a,b]=point(c);
      if(scope===0&&!(multiple?selected.includes(c):c===cell))continue;
      if(scope===1&&row!==a||scope===2&&col!==b)continue;
      const k=a+','+b;
      if(n===null)delete value.cells[k];else value.cells[k]=n;
    }
    apply(value);
  }
  let active=value.cells[row+','+col];
  if(active==null){
    const css=win.getComputedStyle(cell);
    active=Math.max(0,V.indexOf(css.verticalAlign))*3+Math.max(0,H.indexOf(css.textAlign));
  }
  LABELS.forEach((name,i)=>{
    const b=button(grid,'',name,()=>align(i));
    b.setAttribute('aria-pressed',String(i===active));
    b.createEl('span');
  });
  button(footer,'默认对齐','清除所选范围的手动对齐',()=>align(null));
  button(footer,'还原表格','清除这张表的手动宽高和对齐',()=>apply(blank()));
  panel.createDiv({cls:'rbt-help',text:'Shift + 右键打开原菜单'});
  panel.addEventListener('keydown',e=>{
    const i=Array.from(grid.children).indexOf(e.target);
    const step={ArrowUp:-3,ArrowDown:3,ArrowLeft:-1,ArrowRight:1}[e.key];
    if(i>=0&&step){
      e.preventDefault();grid.children[clamp(i+step,0,8)].focus({preventScroll:true});
    }
  });
  const {width,height}=panel.getBoundingClientRect();
  panel.style.left=clamp(x+5,8,win.innerWidth-width-8)+'px';
  panel.style.top=clamp(y+4,8,win.innerHeight-height-8)+'px';
  grid.children[active].focus({preventScroll:true});
  return panel;
}

module.exports=class ResearchTableLayout extends Plugin {
  async onload() {
    this.layouts=new Map();
    this.drafts=new Map();
    this.docs=new Set();
    this.writes=Promise.resolve();
    const saved=await this.loadData();
    if(saved && saved.version!==1)throw Error('表格排版数据版本不兼容，已保留原文件');
    for(const [key,value] of Object.entries(saved?.tables||{})){
      const parts=JSON.parse(key);
      if(Array.isArray(parts)&&parts.length===4&&parts.every(v=>typeof v==='string'))this.layouts.set(key,cleanLayout(value));
    }
    const ws=this.app.workspace;
    this.registerEvent(this.app.vault.on('rename',(file,old)=>{
      const changed=this.rekey(([kind,path,id,k])=>path===old||path.startsWith(old+'/')?
        [kind,file.path+path.slice(old.length),id,k]:null);
      if(changed)this.persist();
    }));
    this.registerEvent(ws.on('window-open',(_,win)=>this.watch(win.document)));
    this.registerEvent(ws.on('layout-change',()=>this.refresh()));
    ws.onLayoutReady(()=>{
      this.watch(document);
      ws.iterateAllLeaves(l=>{const doc=l.view?.containerEl?.ownerDocument;if(doc)this.watch(doc);});
    });
  }
  persist() {
    const data=JSON.stringify({version:1,tables:Object.fromEntries(this.layouts)});
    this.writes=this.writes.then(()=>this.saveData(JSON.parse(data))).catch(error=>{
      console.error('表格排版保存失败',error);new Notice('表格排版未能保存，笔记正文不受影响。');
    });
  }
  rekey(fn) {
    let changed=false;
    for(const [key,value] of [...this.layouts]) {
      const next=fn(JSON.parse(key));if(!next)continue;
      this.layouts.delete(key);
      this.layouts.set(JSON.stringify(next),value);changed=true;
    }
    return changed;
  }
  // A new card gets its permanent annotation ID only after save succeeds.
  // Follow that transition without modifying either reader's save function.
  finishDrafts() {
    for(const [root,d] of this.drafts) {
      const reader=d.reader;
      if(root.isConnected) {
        if(reader.floating?.root===root)d.text=reader.comment;
        continue;
      }
      if(reader.busy && !reader.stopped && (d.retries=(d.retries||0)+1)<40){
        if(!d.timer)d.timer=setTimeout(()=>{d.timer=null;this.finishDrafts();},250);
        continue;
      }
      if(d.timer)clearTimeout(d.timer);
      this.drafts.delete(root);
      const created=(reader.notes?.get(d.file)?.records||[]).filter(r=>
        !d.before.has(r.id)&&r.text?.trim()===d.text?.trim());
      if(created.length!==1)continue;
      if(this.rekey(([kind,path,id,k])=>kind==='draft'&&path===d.file&&id===d.id?
          ['annotation',path,created[0].id,k]:null))this.persist();
    }
  }
  context(t) {
    if(!t?.isConnected||!count(t)||!t.matches(TABLES)||
       t.closest('.markdown-embed,.internal-embed,.block-language-dataview,.block-language-dataviewjs,.bases-view'))return;
    const card=t.closest('.annotator-floating-composer');
    if(card) {
      const plugins=this.app.plugins;
      const reader=[plugins.getPlugin('obsidian-annotator'),plugins.getPlugin('paper-bridge')?.pdfReader]
        .find(r=>r?.floating?.root===card);
      if(!reader?.currentFile)return;
      const file=reader.currentFile, saved=reader.editing?.annotation?.id;
      const id=saved||reader.activeDraftId;
      if(typeof file!=='string'||typeof id!=='string')return;
      if(!saved&&!this.drafts.has(card)){
        this.drafts.set(card,{file,id,reader,text:reader.comment,
          before:new Set((reader.notes?.get(file)?.records||[]).map(r=>r.id))});
      }
      return JSON.stringify([saved?'annotation':'draft',file,id,tableId(t,card)]);
    }
    const v=this.app.workspace.getLeavesOfType('markdown').find(l=>l.view.containerEl.contains(t))?.view;
    if(!v?.file||!t.closest('.markdown-source-view,.markdown-preview-view'))return;
    return JSON.stringify(['note',v.file.path,'',tableId(t,v.containerEl,v)]);
  }
  commit(key,value) {
    if(value.widths.length||Object.keys(value.heights).length||Object.keys(value.cells).length)this.layouts.set(key,value);
    else this.layouts.delete(key);
    this.persist();
    this.refresh();
  }
  refresh() {for(const doc of this.docs)doc.schedule();}
  watch(doc) {
    if(!doc?.body||[...this.docs].some(d=>d.doc===doc))return;
    const win=doc.defaultView;
    let frame=0,drag,hot,menu,previous,disposed=false;
    const cleanups=[];
    const listen=(on,type,fn,cap=true)=>{
      on.addEventListener(type,fn,cap);cleanups.push(()=>on.removeEventListener(type,fn,cap));
    };
    const schedule=()=>{
      if(frame||disposed)return;
      frame=win.requestAnimationFrame(()=>{
        frame=0;this.finishDrafts();
        for(const t of doc.querySelectorAll(TABLES)) {
          if(t===drag?.table)continue;
          const key=this.context(t);
          if(key)render(t,this.layouts.get(key));
        }
      });
    };
    const state={doc,schedule};this.docs.add(state);
    const snapshot=e=>{
      const root=e.target.closest?.('.annotator-floating-composer');
      const d=this.drafts.get(root);
      if(d&&d.reader.floating?.root===root)d.text=d.reader.comment;
    };
    listen(win,'keydown',snapshot);
    listen(win,'pointerdown',snapshot);
    const observer=new win.MutationObserver(records=>{
      if(records.some(m=>m.target.closest?.('table.table-editor')||
        [...m.addedNodes,...m.removedNodes].some(n=>n.nodeType===1&&
        (n.matches('.annotator-floating-composer,table')||n.querySelector('table,.annotator-floating-composer'))))) schedule();
      if(menu&&!menu.cell.isConnected)close();
      if(this.drafts.size)for(const [root,d] of this.drafts) {
        if(!root.isConnected){schedule();break;}
        if(d.reader.floating?.root===root)d.text=d.reader.comment;
      }
    });
    observer.observe(doc.body,{childList:true,subtree:true});
    const close=(restore=false)=>{
      if(!menu)return;
      menu.panel.remove();menu=null;
      if(restore&&previous?.isConnected)previous.focus({preventScroll:true});
      previous=null;
    };
    const hover=hit=>{
      const dir=hit?.col!=null?'col':'row';
      if(hit&&hot?.table===hit.table&&hot.dir===dir)return;
      if(hot)hot.table.removeAttribute('data-rbt-edge');
      hot=null;
      if(hit&&this.context(hit.table)) {
        hit.table.dataset.rbtEdge=dir;hot={table:hit.table,dir};
      }
    };
    const finish=cancel=>{
      if(!drag)return;
      const {table,key,value,moved,id,capture}=drag;drag=null;
      if(capture.hasPointerCapture(id))capture.releasePointerCapture(id);
      doc.body.removeAttribute('data-rbt-drag');
      hover(null);
      if(!cancel&&moved&&table.isConnected&&this.context(table)===key)this.commit(key,value);
      else if(table.isConnected)render(table,this.layouts.get(key));
    };
    listen(win,'pointermove',e=>{
      if(!drag){if(!menu&&e.pointerType==='mouse'&&!e.buttons)hover(edge(e));return;}
      if(drag.id!==e.pointerId)return;
      const {table,row,col,value}=drag;
      if(!table.isConnected){finish(true);return;}
      const delta=col!=null?e.clientX-drag.x:e.clientY-drag.y;
      if(!drag.moved&&Math.abs(delta)<2)return;
      drag.moved=true;
      if(col!=null){
        value.widths[col]=clamp(Math.round(drag.size+delta),48,2400);
        colWidths(table,value.widths);
      }else {
        const height=clamp(Math.round(drag.size+delta),22,2000);
        value.heights[row]=height;
        if(!table.hasAttribute('data-rbt'))table.dataset.rbt='custom';
        rowHeight(table.rows[row],height);
      }
      e.preventDefault();e.stopPropagation();
    });
    listen(win,'pointerdown',e=>{
      if(menu&&menu.panel.contains(e.target))return;
      close();
      if(drag||e.button!==0||!e.isPrimary||e.pointerType==='touch')return;
      const hit=edge(e);if(!hit)return;
      const {table,col,row}=hit,key=this.context(table);if(!key)return;
      e.preventDefault();e.stopPropagation();
      const value=cleanLayout(this.layouts.get(key));
      if(col!=null)value.widths=widthsOf(table);
      // Keep both clicks targeted at the cell so a border double-click still fires.
      const capture=e.target.closest('td,th');
      capture.setPointerCapture(e.pointerId);
      drag={...hit,key,value,capture,id:e.pointerId,x:e.clientX,y:e.clientY,
        size:col!=null?value.widths[col]:table.rows[row].getBoundingClientRect().height};
      doc.body.dataset.rbtDrag=col!=null?'col':'row';
    });
    listen(win,'pointerup',e=>{if(drag?.id===e.pointerId){e.stopPropagation();finish(false);}});
    for(const event of ['pointercancel','lostpointercapture'])listen(win,event,e=>{if(drag?.id===e.pointerId)finish(true);});
    listen(win,'blur',()=>{finish(true);hover(null);close();},false);
    listen(win,'dblclick',e=>{
      const hit=edge(e);if(!hit)return;
      const {table,row,col}=hit,key=this.context(table);if(!key)return;
      e.preventDefault();e.stopPropagation();
      const value=cleanLayout(this.layouts.get(key));
      if(col!=null){value.widths=widthsOf(table);value.widths[col]=natural(table,col);}
      else delete value.heights[row];
      this.commit(key,value);
    });
    listen(win,'contextmenu',e=>{
      if(e.shiftKey||e.defaultPrevented||e.target.closest?.('a,input,button,.table-col-drag-handle,.table-row-drag-handle'))return;
      const cell=e.target.closest?.('td,th'),table=cell?.closest('table');
      if(!table?.matches(TABLES))return;
      const key=this.context(table);if(!key)return;
      e.preventDefault();e.stopPropagation();close();hover(null);previous=doc.activeElement;
      const panel=picker(cell,e.clientX,e.clientY,this.layouts.get(key),change=>{
        if(cell.isConnected&&this.context(table)===key)this.commit(key,change);
        close(true);
      });
      menu={panel,cell};
    });
    listen(win,'keydown',e=>{
      if(e.key==='Escape'&&(drag||menu)){
        e.preventDefault();e.stopPropagation();finish(true);close(true);
      }
    });
    listen(win,'scroll',e=>{if(menu&&!menu.panel.contains(e.target))close();});
    listen(win,'resize',()=>{close();schedule();});
    const dispose=()=>{
      if(disposed)return;
      disposed=true;observer.disconnect();finish(true);close();hover(null);
      if(frame)win.cancelAnimationFrame(frame);
      for(const fn of cleanups)fn();
      for(const t of doc.querySelectorAll('table[data-rbt]'))clearLayout(t);
      this.docs.delete(state);
    };
    state.dispose=dispose;
    listen(win,'pagehide',dispose);schedule();
  }
  onunload(){
    for(const state of this.docs||[])state.dispose();
    for(const d of this.drafts?.values()||[])clearTimeout(d.timer);
    this.drafts?.clear();
  }
};
