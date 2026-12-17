const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {Element}=require('./dom.cjs');
const source=fs.readFileSync(require.resolve('../main.js'),'utf8');
assert.doesNotMatch(source, /createElement\(\s*["'`]script["'`]/i);
// Exercise the vendored JSZip schedulers without MessageChannel or DOM support.
{
  const queue=[];
  const scope={setTimeout:(fn,delay,...args)=>queue.push(()=>fn(...args))};
  scope.self=scope;
  function scheduler(id) {
    const marker='],'+id+':[function(e,t,n){';
    const start=source.indexOf(marker);
    assert.notEqual(start,-1);
    const mod={};
    const code=source.slice(start+marker.length,source.indexOf('},{}]',start));
    vm.runInNewContext('(function(e,t,n){'+code+'})(null,mod,{})',{self:scope,mod,setTimeout:scope.setTimeout});
    return mod.exports;
  }
  const next=scheduler(36);
  scheduler(54);
  const seen=[];
  next(()=>seen.push('first'));
  next(()=>seen.push('second'));
  scope.clearImmediate(scope.setImmediate(()=>seen.push('cancelled')));
  scope.setImmediate(arg=>seen.push(arg),'third');
  assert.deepEqual(seen,[]);
  for(const run of queue)run();
  assert.deepEqual(seen,['first','second','third']);
  console.log('PASS: reader fallback schedules callbacks in order, supports cancellation and needs no script tags.');
}
class Component {
  addChild(c){return c;}
  registerEvent(){} register(){} removeChild(){}
}
const obs={Component,Plugin:Component,MarkdownRenderChild:Component,Modal:Component,PluginSettingTab:Component,FuzzySuggestModal:Component,
  MarkdownRenderer:{async render(app,text,el){el.textContent=text;}}};
// Load the packaged reader and its real Markdown codec with a minimal Obsidian host.
class TFile {
  constructor(path){this.rename(path);}
  rename(path){
    this.path=path;this.name=path.split('/').pop();this.extension=this.name.split('.').pop();
    this.parent={name:path.split('/').at(-2)};
  }
}
const modules=new Proxy({...obs,TFile,Platform:{},Decoration:{replace:()=>({}),mark:()=>({}),widget:()=>({}),line:()=>({})},
  StateEffect:{define:()=>({})},StateField:{define:()=>({})}},{get:(t,k)=>t[k]||class{}});
const runtime={require:()=>modules,module:{},console,setTimeout,clearTimeout,URL,TextEncoder,TextDecoder,structuredClone,
  queueMicrotask,crypto:require('node:crypto').webcrypto,window:{},document:{createElement:()=>({})}};
const bundle=source.replace('return class PaperReader extends','globalThis.PdfHost=Be;globalThis.pickTags=pbTagPicker;globalThis.readTags=pbReadTags;return class PaperReader extends');
vm.runInNewContext(bundle+'\nthis.api={installPaperAnnotations,withAnnotationPreview,bundledReader,annotationRows};',runtime);
const {installPaperAnnotations,withAnnotationPreview}=runtime.api;
for(const depth of ['精读','粗读']){
  const body=new runtime.module.exports().paperTemplate(depth).body;
  assert(body.includes('```paper-annotations'));
  assert.equal(withAnnotationPreview(body),body);
}
class Node extends Element{
  constructor(tag,options){super(tag,options);this.dataset={};}
  createEl(t,o){const el=new Node(t,o);this.children.push(el);return el;}
  setText(t){this.textContent=t;}
  all(){return [this,...this.children.flatMap(c=>c.all())];}
}
const main=new TFile('Research/Papers/T1/demo.md');
const pdfs=['Research/Papers/T1','论文笔记/T2'].map(dir=>new TFile(dir+'/paper.pdf'));
const files=pdfs.map(f=>new TFile(f.path+'.annotations.md'));
const data=new Map(), handlers={}, records={}, jump=[], reads=new Map(), painted=new Map();
function bus(){
  const events={};
  return {on(k,fn){(events[k]??=[]).push(fn);},trigger(k,...args){for(const fn of events[k]||[])fn(...args);}};
}
const doc={defaultView:{},getSelection:()=>({isCollapsed:false})};
const lookup=path=>[...files,...pdfs,main].find(f=>f.path===path);
const cache={...bus(),getFirstLinkpathDest:lookup,getFileCache:f=>({frontmatter:f.fm||{}})};
const app={workspace:{...bus(),containerEl:{ownerDocument:doc},getLeavesOfType:()=>[],getMostRecentLeaf:()=>null},
  vault:{...bus(),getMarkdownFiles:()=>[main,...files],getAbstractFileByPath:lookup,
    read:async f=>{reads.set(f,(reads.get(f)||0)+1);return data.get(f);}},metadataCache:cache};
const Reader=runtime.api.bundledReader();
const reader=new Reader({app,manifest:{dir:'.obsidian/plugins/paper-bridge'}});
reader.persist=async()=>{};
reader.openNoteTarget=async(file,id)=>jump.push([file.path,id]);
reader.selectionKeys={mark:'h',note:'a',style:'s'};
const grouped='\0annotator-collection:'+JSON.stringify([pdfs[0].path,files[0].path]);
assert(reader.isPdfSource(grouped));
assert(reader.isPdfSource('demo/PAPER.PDF'));
assert(!reader.isPdfSource('book.epub'));
const plugin={app,pdfReader:reader,registerMarkdownCodeBlockProcessor:(k,fn)=>records[k]=fn,
  registerDomEvent:(el,k,fn)=>(handlers[k]??=[]).push(fn),register(){},
  findLocalPdfFile:()=>main.pdf||pdfs[0]};
installPaperAnnotations(plugin);
const wait=()=>new Promise(resolve=>setTimeout(resolve,200));
async function render(name){
  const root=new Node();
  records[name]('',root,{sourcePath:main.path,addChild(){}});
  await wait();return root;
}
function text(root){return root.all().map(e=>e.textContent).join(' ');}
const fresh=target=>'---\nannotation-target: '+target+'\n---\n';
const record=i=>({id:'note'+i,text:'**note'+i+'**',target:[{source:'demo',selector:[{type:'TextQuoteSelector',exact:'Quote '+i}]}],
  color:'green',tags:['underline','实验'],nativePdf:{version:1,page:2,units:'document-utf16'},
  created:'2026-12-16T00:00:00.000Z',updated:'2026-12-16T00:00:00.000Z'});
async function testQuickTags(){
  const root=new Node(), input=root.createEl('input');
  const common=['消融实验','对比实验','待验证','疑问','可复现'];
  const chip=name=>root.all().find(el=>el.tag==='button'&&el.textContent===name);
  input.value='squiggly, 自定义, 疑问';
  runtime.pickTags(root,input,['underline','疑问','调研证据','消融实验'],6,
    value=>reader.updateTags(runtime.readTags(value),value));
  assert.deepEqual(root.all().filter(el=>el.tag==='button').map(el=>el.textContent),[...common,'调研证据']);
  assert.equal(chip('疑问').attrs['aria-pressed'],'true');
  chip('疑问').onclick();
  assert.equal(chip('疑问').attrs['aria-pressed'],'false');
  chip('消融实验').onclick();
  chip('调研证据').onclick();
  assert(!chip('调研证据'));
  input.value+=', 待验证, 消融实验';
  input.oninput();
  assert.equal(chip('待验证').attrs['aria-pressed'],'true');
  chip('可复现').onclick();
  const expected=['squiggly','自定义','消融实验','调研证据','待验证','可复现'];
  assert.equal(reader.tagInput,expected.join(', '));
  const saved=await reader.codec.create(fresh('demo.pdf'),{...record(4),tags:reader.tags},reader.markdown);
  const [item]=(await reader.logic.call('readSome',saved)).records;
  assert.deepEqual(Array.from(item.tags),expected);
  assert.equal(item.color,'green');
  assert.equal(item.text,record(4).text);
  console.log('PASS: common tags, toggle, manual input, recommendations, Markdown round trip and style.');
}
async function testCrossPage(){
  const file={path:'demo.pdf',stat:{mtime:1,size:10}};
  const line=(str,y,height=10,x=60)=>({str,transform:[height,0,0,height,x,y],height,hasEOL:true});
  const start='The measured score of 15 was achieved with';
  const end='only two examples in this experiment.';
  const items=[
    [line(start,100),line('15',30,10,297)],
    [line('Table 2 Results on all tasks',720,8),line('90.2   87.1',701,8),
      line(end,655),line('The next paragraph remains unchanged.',643),line('16',30,10,297)]
  ];
  const pdf={fingerprints:['test'],numPages:items.length,
    async getPage(n){return {view:[0,0,600,800],getTextContent:async()=>({items:items[n-1]})};}};
  const host=Object.create(runtime.PdfHost.prototype);
  Object.assign(host,{view:{file,viewer:{child:{pdfViewer:{pdfViewer:{pdfDocument:pdf}}}}},
    generation:0,matches:new Map(),records:[],dismissChoices(){},removeMarks(){},showBack(){},
    onChange(){},schedule(){},findStampedScans(){}});
  host.checkDocument();
  await host.loading;
  assert(!host.error,host.error);
  const [a,b]=host.pages, exact=a.text+b.text.slice(0,b.text.indexOf(end)+end.length);
  const selection={file:file.path,page:1,start:0,end:exact.length,exact,revision:'demo.pdf:1:10:1'};
  const mark=await host.payload(selection,'My comment','span1');
  const visible=host.shownPassage(mark);
  assert.equal(visible,start+' '+end);
  const md=await reader.codec.create(fresh(file.path),mark,reader.markdown,null,visible);
  const changed=await reader.codec.recolor(md,mark.id,'blue');
  const parsed=await reader.logic.call('readSome',changed);
  const [reopened]=parsed.records;
  assert.equal(runtime.api.annotationRows(parsed,changed)[0].quote,visible);
  const parts=host.place(reopened,host.pages,'test');
  assert.equal(parts.length,2);
  assert.equal(parts[0].end,start.length);
  assert.equal(parts[1].start,b.text.indexOf(end));
  assert.equal(reopened.text,'My comment');
  const table=await host.payload({...selection,page:2,exact:'Table 2',end:7},'','table');
  assert.equal(host.shownPassage(table),'Table 2');
  const direct=await host.payload({...selection,exact:a.text+'Table 2',end:a.text.length+7},'','toTable');
  assert.equal(host.shownPassage(direct),start+' Table 2');
  console.log('PASS: cross-page text, saved excerpt, reopened offsets, body numbers and explicit table selections.');
  // One annotation can link non-adjacent passages, including two on one page.
  const pick=(page,phrase)=>{
    const start=page.text.indexOf(phrase);
    assert(start>=0);
    return {...selection,page:page.number,exact:phrase,start,end:start+phrase.length};
  };
  const pdfSelections=[pick(a,'score of 15'),pick(b,'two examples'),pick(b,'unchanged.')];
  const joined={...pdfSelections[0],pdfSelections,exact:'score of 15 two examples unchanged.'};
  const combined=await host.payload(joined,'**continued**','joined');
  combined.tags=['squiggly','对比实验'];
  const quote=host.shownPassage(combined);
  assert.equal(quote,joined.exact);
  const source=await reader.codec.create(fresh(file.path),combined,reader.markdown,null,quote);
  const recolored=await reader.codec.recolor(source,'joined','green');
  const [current]=await reader.codec.readAll(recolored);
  const edited=await reader.codec.update(recolored,{...current,text:'edit'});
  const result=await reader.logic.call('readSome',edited);
  assert.equal(result.records.length,1);
  assert.equal(runtime.api.annotationRows(result,edited)[0].quote,quote);
  const [item]=result.records;
  assert.equal(item.color,'green');
  assert.equal(item.text,'edit');
  assert.deepEqual(Array.from(item.tags),['squiggly','对比实验']);
  const matches=host.place(item,host.pages,'test');
  assert.deepEqual(Array.from(matches,p=>[p.page,p.start,p.end]),pdfSelections.map(p=>[p.page,p.start,p.end]));
  host.matches.set(item.id,matches);
  assert.equal(host.display(item),quote);
  assert.equal(typeof host.place(item,[a],'test'),'string');
  const removed=await reader.codec.removeWithHeading(edited,item.id);
  assert.equal((await reader.codec.readAll(removed.source)).length,0);
  await assert.rejects(host.payload({...joined,pdfSelections:[pdfSelections[0],{...pdfSelections[1],revision:'old'}]},'','bad'));
  console.log('PASS: continued selection across/within pages, shared Markdown, recolor, edit, reopen, delete and stale selection.');
}
(async()=>{
  await testQuickTags();
  await testCrossPage();
  for(const [i,file] of files.entries()){
    file.fm={'annotation-target':pdfs[i].path};
    data.set(file,await reader.codec.create(fresh(pdfs[i].path),i?record(i):
      {...record(i),color:'orange',tags:['underline','实验','待验证']},reader.markdown));
  }
  const file=files[0], pdf=pdfs[0];
  reader.bindings.set('demo',{file:pdf.path,host:{setAnnotations:arr=>painted.set(pdf.path,arr)}});
  await reader.loadNote(pdf.path);
  assert.equal(reader.shownNotes(pdf.path)?.records[0]?.text,record(0).text);
  const note=await render('paper-annotations');
  const center=await render('paper-annotation-center');
  assert(text(note).includes('**note0**')&&!text(note).includes('**note1**'));
  assert(text(center).includes('2 篇论文 · 2 条批注'));
  const tagButton=label=>center.all().find(e=>e.tag==='button'&&e.children[0]?.textContent===label);
  const tagCount=label=>tagButton(label).children[1].textContent;
  assert.equal(tagCount('#实验'),'2');
  assert(!tagButton('#underline'));
  tagButton('#实验').onclick();
  tagButton('#待验证').onclick();
  assert(text(center).includes('**note0**')&&!text(center).includes('**note1**'));
  assert.equal(tagCount('#实验'),'1');
  tagButton('#待验证').onclick();
  assert(text(center).includes('2 篇论文 · 2 条批注'));
  const colors=center.all().find(e=>e.attrs['aria-label']==='全部颜色');
  const status=center.all().find(e=>e.classes.has('pb-center-count'));
  assert.equal(status.attrs.role,'status');
  assert.equal(status.attrs['aria-live'],'polite');
  const palette=center.all().find(e=>e.classes.has('pb-center-palette'));
  const ink=key=>palette.children.find(e=>e.dataset.annotatorInk===key);
  assert.equal(ink('green').children[1].textContent,'1');
  ink('orange').onclick();
  assert.equal(colors.value,'orange');
  assert.equal(ink('orange').attrs['aria-pressed'],'true');
  assert.equal(center.all().filter(e=>e.classes.has('pb-ann-source')).length,1);
  assert(!text(center).includes('**note1**'));
  assert(text(center).includes('**note0**'));
  ink('orange').onclick();
  assert.equal(colors.value,'');
  assert(text(center).includes('**note1**'));
  assert(!note.all().some(e=>e.classes.has('pb-center-index')));
  console.log('PASS: center index and narrow color selector share state without changing the paper preview.');
  colors.value='green';colors.onchange();
  assert.equal(tagCount('#实验'),'1');
  assert(!text(center).includes('**note0**'));
  tagButton('全部标签').onclick();
  assert(!text(center).includes('**note0**'),'clearing tags changed color filter');
  colors.value='';colors.onchange();
  tagButton('#待验证').onclick();
  const papers=center.all().find(e=>e.attrs['aria-label']==='全部论文');
  papers.value=papers.children.find(e=>e.textContent==='T2').attrs.value;papers.onchange();
  assert(text(center).includes('没有符合条件的批注'));
  tagButton('全部标签').onclick();
  assert(text(center).includes('**note1**'));
  papers.value='';papers.onchange();
  console.log('PASS: center tag counts, intersection across papers, color, empty results and independent reset.');
  const search=center.all().find(e=>e.tag==='input');
  search.value='T2';search.oninput();
  assert(!text(center).includes('**note0**'));
  const modeButton=name=>center.all().find(e=>e.tag==='button'&&e.textContent===name);
  assert(center.classes.has('pb-center') && !note.classes.has('pb-center'));
  assert.equal(modeButton('研究分类').attrs['aria-pressed'],'true');
  assert(text(center).includes('第 2 页 · 下划线'));
  modeButton('原文顺序').onclick();
  assert.equal(modeButton('原文顺序').attrs['aria-pressed'],'true');
  assert(text(center).includes('第 2 页 · 下划线 · 研究启发'));
  assert(!text(center).includes('**note0**'));
  modeButton('研究分类').onclick();
  assert.equal(modeButton('原文顺序').attrs['aria-pressed'],'false');
  console.log('PASS: annotation center switches order without losing active search or restyling paper previews.');
  center.all().find(e=>e.textContent.includes('查看原文')).onclick({preventDefault(){},stopPropagation(){}});
  assert.deepEqual(jump,[[files[1].path,'note1']]);
  search.value='';search.oninput();
  async function sync(source,expected){
    data.set(file,source);
    app.vault.trigger('modify',file);
    await reader.loadNote(pdf.path);
    await wait();
    for(const rows of [painted.get(pdf.path),reader.shownNotes(pdf.path).records]){
      assert.equal(rows.length,expected?1:0);
      if(expected)assert.equal(rows[0].text,expected);
    }
    for(const view of [note,center]){
      if(expected)assert(text(view).includes(expected));
      else assert(!text(view).includes('Quote 0'));
    }
  }
  const priorReads=reads.get(files[1]);
  const changed=await reader.codec.update(data.get(file),{...reader.shownNotes(pdf.path).records[0],text:'修改后'});
  const edit=await reader.codec.recolor(changed,'note0','blue');
  await sync(edit,'修改后');
  assert.equal(reads.get(files[1]),priorReads,'re-read an unchanged annotation file');
  assert(text(note).includes('技术细节')&&!text(center).includes('**note0**'));
  await sync((await reader.codec.removeWithHeading(edit,'note0')).source,'');
  await sync(await reader.codec.create(data.get(file),record(0),reader.markdown),record(0).text);
  console.log('PASS: real Markdown create, edit, recolor, remove and recreate update PDF host, sidebar data and both previews.');
  const old=file.path;
  file.rename('Research/Papers/T1/自定义摘录.md');
  app.vault.trigger('rename',file,old);
  await wait();
  assert(text(center).includes('**note0**'),'center lost renamed file');
  assert(text(note).includes('**note0**'),'preview lost renamed file');
  await reader.setInkLabel('green','研究新想法');
  await wait();
  assert(text(center).includes('研究新想法')&&text(note).includes('研究新想法'),'stale labels');
  file.fm['annotation-target']=pdfs[1].path;
  cache.trigger('changed',file);
  await wait();
  assert(!text(note).includes('**note0**'),'stale after retarget');
  assert(text(center).includes('1 篇论文 · 2 条批注'),'counted two notes on one PDF as two papers');
  file.fm['annotation-target']=pdf.path;
  cache.trigger('changed',file);
  await wait();
  assert(text(note).includes('**note0**'),'retarget not detected');
  files.shift();app.vault.trigger('delete',file);await wait();
  assert(!text(center).includes('**note0**')&&!text(note).includes('**note0**'),'stale after delete');
  files.unshift(file);app.vault.trigger('create',file);await wait();
  assert(text(center).includes('**note0**')&&text(note).includes('**note0**'),'recreate not detected');
  main.pdf=pdfs[1];cache.trigger('changed',main);await wait();
  assert(text(note).includes('**note1**')&&!text(note).includes('**note0**'),'paper link changed');
  // A late read of an old revision must not replace the newer preview.
  const original=data.get(file);
  let resume;
  data.set(file,new Promise(resolve=>{resume=resolve;}));
  app.vault.trigger('modify',file);await wait();
  data.set(file,edit);app.vault.trigger('modify',file);await wait();
  resume(original);await wait();
  assert(text(center).includes('修改后')&&!text(center).includes('**note0**'),'late read replaced current content');
  console.log('PASS: renamed and retargeted annotations, delete/recreate, classification changes and late reads.');
  const marks=[];
  reader.selectionActions={capture:{file:'paper.pdf'},menu:{isConnected:true},run(){marks.push(this.style);}};
  const key=(key,editable=false)=>handlers.keydown[0]({key,target:{isContentEditable:editable,closest:()=>null},preventDefault(){},stopPropagation(){}});
  key('a');key('h');key('u');key('w');key('w',true);
  reader.selectionActions.capture.file=grouped;key('u');key('w');
  reader.selectionKeys.note='w';key('w');
  reader.selectionActions.capture=null;key('u');
  assert.deepEqual(marks,['highlight','underline','squiggly','underline','squiggly']);
  console.log('PASS: built-in previews, two PDF folders, filtering, jumps, PDF keys and editor isolation.');
})().catch(err=>{console.error(err);process.exitCode=1;});
