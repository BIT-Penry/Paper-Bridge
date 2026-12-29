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
const obs={Component,setIcon(){},Plugin:Component,MarkdownRenderChild:Component,Modal:Component,PluginSettingTab:Component,FuzzySuggestModal:Component,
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
const bundle=source.replace('return class PaperReader extends','globalThis.InkMenu=fm;globalThis.PdfHost=Be;globalThis.notePosition=pbNotePosition;globalThis.noteAnchor=pbNoteAnchor;globalThis.noteCaret=pbNoteCaret;globalThis.noteResize=pbNoteResize;globalThis.pickTags=pbTagPicker;globalThis.readTags=pbReadTags;return class PaperReader extends');
vm.runInNewContext(bundle+'\nthis.api={pbTableArea,pbTableBand,pbFigureLink,pbFigureLines,pbFigureArea,pbFigureTarget,pbCiteDetails,pbCiteEntry,installPaperAnnotations,withAnnotationPreview,bundledReader,annotationRows,resolveAnnotationCenter};',runtime);
const {installPaperAnnotations,withAnnotationPreview}=runtime.api;

// A grouped citation can have a separate PDF link for each number.
{
  const {pbCiteDetails,pbCiteEntry}=runtime.api;
  const entries=[{label:'9',text:'A. Doe et al. A study. arXiv:2501.12345, 2025.'},
    {label:'10',text:'B. Roe. A long-term evalua-tion.'}];
  const rows=entries.map((_,i)=>({kind:'work',list:0,entries:[i],marker:'[9, 10]',
    places:[{rects:[[6+10*i,25,11+10*i,35]]}]}));
  const view={citations:{rows},lists:[{read:{entries}}]};
  assert.equal(pbCiteEntry(view,[4,24,12,36]),entries[0]);
  assert.equal(pbCiteEntry(view,[14,24,22,36]),entries[1]);
  assert.equal(pbCiteEntry(view,[4,24,22,36]),null);
  assert.equal(pbCiteEntry(view,[45,24,60,36]),null);
  const a=pbCiteDetails(entries[0],{title:'A study',authors:['A. Doe'],year:2025});
  assert.equal(a.id,'2501.12345');
  assert.equal(a.by,'A. Doe et al.');
  const b=pbCiteDetails({...entries[1],breaks:[entries[1].text.indexOf('tion')]},
    {title:'A long-term evalua-tion',doi:'10.1234/paper',doiCut:true});
  assert.equal(b.title,'A long-term evaluation');
  assert.equal(b.id,'');
  assert.equal(pbCiteDetails(entries[1],{}).raw,entries[1].text);
  console.log('PASS: citation links are resolved independently, with safe fallback on ambiguous matches.');
}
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
// Exercise the selection toolbar and its key handler together: upstream has
// a separate, fixed numeric mapping, which must not override the visible order.
function testInkKeys(){
  const expected=[['pink','研究现状'],['yellow','核心观点'],['blue','技术细节'],
    ['orange','实验'],['purple','局限性'],['green','研究启发']];
  const menu=new runtime.InkMenu({addEventListener(){}},()=>{});
  const swatches=expected.map(()=>new Node('button'));
  menu.menu={dataset:{},querySelector:()=>null,querySelectorAll:()=>swatches};
  menu.showStyle();
  const results=[];
  menu.run=(action,color)=>results.push([action,color]);
  for (const [i,[key,name]] of expected.entries()){
    const n=i+1;
    assert(swatches[i].attrs['aria-label'].endsWith(name+'（'+n+'）'));
    for (const event of [{key:String(n)},{key:'Unidentified',code:'Numpad'+n,shiftKey:true}]){
      menu.key({...event,preventDefault(){},stopPropagation(){}});
      assert.deepEqual(results.pop(),[event.shiftKey?'highlight-link':'highlight',key]);
    }
  }
  for (const key of ['0','7','8','9']) menu.key({key});
  assert.equal(results.length,0);
  console.log('PASS: all six selection labels match number keys and Shift+numpad actions.');
}
// Keep a moved note in view as the passage scrolls and the editor grows.
{
  const place=runtime.notePosition, win={innerWidth:900,innerHeight:600};
  const auto={width:480,left:130,top:360,side:'below'};
  assert.equal(place(auto,null,200,win,50),auto);
  const pos={left:310,top:210};
  const moved=place({...auto,top:100},pos,200,win,50);
  assert.deepEqual({...moved},{width:480,left:310,top:210,side:'manual'});
  assert.equal(place(auto,pos,500,win,50).top,90);
  const small=place(auto,pos,280,{innerWidth:345,innerHeight:440},45);
  assert(small.left>=0 && small.left+small.width<=345 && small.top+280<=440);
  assert.equal(place(auto,{left:-70,top:-50},200,win,75).top,44);
  assert.equal(place(auto,pos,200,win,50).top,210);
  console.log('PASS: floating note follows the passage until dragged and stays inside the viewport.');
}
// Sizing one axis must leave the other automatic until it is changed.
{
  const resize=runtime.noteResize, win={innerWidth:1280,innerHeight:920};
  const box={left:240,top:180,right:720,bottom:490,width:480,height:310};
  const drag=(edge,x,y)=>({...resize(box,edge,x,y,win,50)});
  assert.deepEqual(drag('e',180,18),{left:240,top:180,width:660});
  assert.deepEqual(drag('w',-120,0),{left:120,top:180,width:600});
  assert.deepEqual(drag('s',18,120),{left:240,top:180,height:430});
  assert.deepEqual(drag('n',18,-70),{left:240,top:110,height:380});
  assert.deepEqual(drag('nw',-500,-500),{left:10,top:44,width:710,height:446});
  assert.deepEqual(drag('se',1000,1000),{left:240,top:180,width:1030,height:730});
  assert.deepEqual(drag('ne',-800,800),{left:240,top:240,width:320,height:250});
  assert.deepEqual(drag('sw',800,-800),{left:400,top:180,width:320,height:250});
  const auto={left:400,top:80,width:480}, pos=drag('se',200,80);
  assert.equal(runtime.notePosition(auto,pos,390,win,50).width,680);
  assert.equal(runtime.notePosition(auto,pos,390,{innerWidth:380,innerHeight:500},50).width,360);
  assert.equal(runtime.notePosition(auto,null,390,win,50),auto);
  console.log('PASS: floating note resizes by edge or corner, clamps and resets.');
}
// Keep the same side as lines wrap or are removed at a stationary passage.
{
  const place=runtime.noteAnchor, pane={top:50,bottom:800}, anchor={top:450,bottom:470};
  const above={side:'above',top:77,left:70,width:480};
  const below={...above,side:'below',top:480};
  assert.equal(place(below,'below',anchor,pane,248),below);
  assert.equal(place(above,'below',anchor,pane,363).top,425);
  assert.equal(place(below,'above',anchor,pane,248).top,192);
  assert.equal(place(above,null,null,pane,363),above);
  assert.equal(place(above,'above',anchor,pane,363),above);
  console.log('PASS: floating note grows without flipping across a stationary passage.');
}
// Follow the caret only when the user is editing the note, not a tag.
{
  const caret={height:20,top:280,bottom:300}, node={}, selection={
    isCollapsed:true,rangeCount:1,focusNode:node,
    getRangeAt:()=>({getBoundingClientRect:()=>caret})
  };
  const editor={
    scrollTop:0,clientHeight:150,scrollHeight:600,
    contains:el=>el===node,
    ownerDocument:{activeElement:node,getSelection:()=>selection},
    getBoundingClientRect:()=>({top:100,bottom:250,height:150})
  };
  runtime.noteCaret(editor);
  assert.equal(editor.scrollTop,58);
  Object.assign(caret,{top:85,bottom:105});
  editor.ownerDocument.activeElement={};
  runtime.noteCaret(editor);
  assert.equal(editor.scrollTop,58);
  editor.ownerDocument.activeElement=node;
  runtime.noteCaret(editor);
  assert.equal(editor.scrollTop,35);
  console.log('PASS: floating note scrolls the focused editor only.');
}
// Only the desktop composer folds the optional recommendations.
{
  const root=new Node(), field=root.createDiv(), input=field.createEl('input');
  root.matches=sel=>sel==='.annotator-floating-composer:not(.is-sheet)';
  input.parentElement=field;
  let changes=0;
  runtime.pickTags(root,input,['underline','#仿真实验','复现笔记'],6,()=>changes++);
  const recent=root.all().find(e=>e.classes.has('pb-recent-tags'));
  const toggle=root.all().find(e=>e.classes.has('pb-tag-more'));
  assert(recent.hidden && !toggle.hidden);
  toggle.onclick();
  assert(!recent.hidden && toggle.attrs['aria-expanded']==='true');
  toggle.onclick();
  assert(recent.hidden && changes===0);
  toggle.onclick();
  root.all().find(e=>e.textContent==='复现笔记').onclick();
  assert(toggle.hidden && input.value==='复现笔记' && changes===1);
  input.value='';input.oninput();
  assert(!toggle.hidden && changes===2);
}
async function testQuickTags(){
  const root=new Node(), input=root.createEl('input');
  const common=['仿真实验','真机实验','消融实验','对比实验','待验证','疑问','可复现'];
  const chip=name=>root.all().find(el=>el.tag==='button'&&el.textContent===name);
  input.value='squiggly, 自定义, 疑问';
  runtime.pickTags(root,input,['underline','疑问','调研证据','消融实验','#仿真实验','真机实验'],6,
    value=>reader.updateTags(runtime.readTags(value),value));
  assert.deepEqual(root.all().filter(el=>el.tag==='button').map(el=>el.textContent),[...common,'调研证据']);
  assert.equal(chip('疑问').attrs['aria-pressed'],'true');
  chip('疑问').onclick();
  assert.equal(chip('疑问').attrs['aria-pressed'],'false');
  chip('真机实验').onclick();
  chip('仿真实验').onclick();
  assert.equal(chip('真机实验').attrs['aria-pressed'],'true');
  assert.equal(chip('仿真实验').attrs['aria-pressed'],'true');
  chip('仿真实验').onclick();
  chip('消融实验').onclick();
  chip('调研证据').onclick();
  assert(!chip('调研证据'));
  input.value+=', 待验证, 消融实验';
  input.oninput();
  assert.equal(chip('待验证').attrs['aria-pressed'],'true');
  chip('可复现').onclick();
  const expected=['squiggly','自定义','真机实验','消融实验','调研证据','待验证','可复现'];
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
// A pinned note survives scrolling and PDF.js removing its page. Closing it
// should still release the popover and restore ordinary hover behavior.
async function testPinnedNote(){
  class Item extends Node {
    constructor(tag,options){
      super(tag,options);
      this.style={};
      this.classList={
        add:key=>this.classes.add(key),remove:key=>this.classes.delete(key),
        toggle:(key,on)=>on?this.classes.add(key):this.classes.delete(key),
        contains:key=>this.classes.has(key)
      };
      this.isConnected=true;
      this.offsetHeight=160;
      this.clientHeight=this.scrollHeight=80;
    }
    createEl(tag,opt){const item=new Item(tag,opt);this.children.push(item);return item;}
    getBoundingClientRect(){return {left:30,top:290,bottom:310,right:430,width:400,height:160};}
    getAttribute(k){return this.attrs[k];}
    matches(){return false;}
    closest(){return null;}
    contains(node){return this.all().includes(node);}
    remove(){this.isConnected=false;}
  }
  doc.documentElement={clientWidth:860,clientHeight:640};
  doc.body=new Item();
  const target=new Item('span',{attr:{'aria-label':'Text on page 2'}});
  target.matches=()=>true;
  handlers.focusin[0]({target});
  await new Promise(resolve=>setTimeout(resolve,275));
  const pop=doc.body.children[0];
  const pin=pop.all().find(el=>el.classes.has('pb-ann-pin'));
  assert.equal(pin.attrs['aria-pressed'],'false');
  assert.equal(pop.all().filter(el=>el.classes.has('pb-ann-grip')).length,8);
  pin.onclick();
  assert.equal(pin.attrs['aria-pressed'],'true');
  const outside={target:doc.body};
  handlers.pointerdown[0](outside);
  handlers.scroll[0]({target:{contains:()=>true}});
  handlers.blur[0]();
  assert(pop.isConnected);
  Object.assign(doc.documentElement,{clientWidth:360,clientHeight:300});
  handlers.resize[0]();
  assert.equal(pop.style.width,'344px');
  assert.equal(pop.style.top,'132px');
  target.isConnected=false;
  pin.onclick();
  assert(!pop.isConnected);
  assert(!target.classes.has('pb-ann-previewing'));
  target.isConnected=true;
  handlers.focusin[0]({target});
  await new Promise(resolve=>setTimeout(resolve,275));
  handlers.pointerdown[0](outside);
  assert(!doc.body.children[1].isConnected);
  console.log('PASS: pinning, outside clicks, scroll, window bounds, page recycling and normal dismissal.');
}

async function testTablePreview() {
  const {pbFigureTarget,pbTableArea,pbTableBand}=runtime.api;
  const xyz=[1,{name:'XYZ'},301,740];
  const pdf={numPages:2,getDestination:async()=>xyz};
  const source={getViewport:()=>({width:600,convertToViewportPoint:(x,y)=>[x,800-y]}),
    getTextContent:async()=>({items:[{str:'See Tab. IV and [1]',width:150,height:10,transform:[10,0,0,10,10,500]}]})};
  const rect=[78,500,85,510];
  const named=await pbFigureTarget(pdf,source,'table.caption.17',rect);
  assert.ok(named.table);
  assert.equal(named.number,undefined);
  const direct=await pbFigureTarget(pdf,source,xyz,rect);
  assert.ok(direct.table);
  assert.equal(direct.number,'IV');
  assert.equal(await pbFigureTarget(pdf,source,xyz,[144,500,153,510]),null);
  const lines=[{x:50,right:290,y:72,h:10,text:'Table 1 Results'},
    {x:310,right:540,y:72,h:10,text:'TABLE IV: Results'},
    {x:310,right:540,y:250,h:10,text:'表 S1：对比实验'}];
  const area=pbTableArea(lines,600,800,{x:named.x,y:60});
  assert.equal(area.number,'IV');
  assert.equal(area.x,300);
  assert.equal(area.height,240);
  assert.equal(pbTableArea(lines,600,800,{y:60}),null);
  assert.equal(pbTableArea(lines,600,800,{y:60},'1').x,0);
  assert.equal(pbTableArea(lines,600,800,{x:301,y:244}).number,'S1');
  assert.equal(pbTableArea(lines,600,800,{},'17'),null);
  // A gap of white paper separates the table from a diagram or footer.
  const w=area.width,h=area.height, pixels=new Uint8ClampedArray(w*h*4).fill(255);
  const band=()=>pbTableBand(pixels,w,h,1,area);
  const ink=(row,len)=>pixels.fill(0,(row*w+30)*4,(row*w+30+len)*4);
  assert.equal(band(),null);
  [92,104,132,164,204].forEach(y=>ink(y,230));
  for(let y=93;y<132;y+=7)ink(y,25);
  assert.equal(band().first,92);
  assert.equal(band().last,132);
  pixels.fill(255);
  for(let y=20;y<=48;y+=7)ink(y,220);
  assert.equal(band().first,20);
  assert.equal(band().last,48);
  console.log('PASS: table references, column selection, adjacent captions and printed rule boundaries.');
}

async function testFigurePreview() {
  const {pbFigureLink,pbFigureLines,pbFigureArea,pbFigureTarget}=runtime.api;
  const rect=[80,280,90,290],dest='figure.caption.17';
  const a={id:'a',rect,dest},b={id:'b',rect,dest:'cite.ref'};
  assert.equal(pbFigureLink([a,b],'a',rect),dest);
  assert.equal(pbFigureLink([a,b],null,rect),null);
  assert.equal(pbFigureLink([a],null,rect),dest);
  const v={width:600,convertToViewportPoint:(x,y)=>[x,800-y]};
  const item=(str,x,right,y)=>({str,transform:[10,0,0,10,x,800-y],height:10,width:right-x});
  const rows=pbFigureLines({items:[
    item('Fig. 12: Left graph',40,294,300),item('Fig.',306,324,300),item('13: Right graph',329,554,300)
  ]},v);
  assert.equal(rows.length,2);
  const right=pbFigureArea(rows,600,800,{x:310,y:62});
  assert.equal(right.number,'13');
  assert.equal(right.x,300);
  assert.equal(right.width,300);
  assert.equal(right.y+right.height,290);
  assert.equal(pbFigureArea(rows,600,800,{y:62}),null);
  assert.equal(pbFigureArea(rows,600,800,{y:62},'12').x,0);
  assert.equal(pbFigureArea(rows,600,800,{y:62},'17'),null);
  const wide=pbFigureLines({items:[item('Earlier paragraph above the graph',52,540,120),
    item('Figure A1: Wide graph',52,540,390)]},v);
  const area=pbFigureArea(wide,600,800,{y:380});
  assert.equal(area.width,600);
  assert.ok(area.y>120 && area.y<130);
  const pdf={numPages:6,getDestination:async()=>[{num:8},{name:'XYZ'},306,738,null],getPageIndex:async()=>2};
  const source={getViewport:()=>v,getTextContent:async()=>({items:[item('Fig. 2 and references [7]',45,225,520)]})};
  const target=await pbFigureTarget(pdf,source,dest,rect);
  assert.equal(target.page,3);
  assert.equal(target.x,306);
  const direct=[2,{name:'FitH'},530];
  assert.equal((await pbFigureTarget(pdf,source,direct,rect)).number,'2');
  assert.equal(await pbFigureTarget(pdf,source,direct,[209,280,219,290]),null);
  assert.equal(await pbFigureTarget(pdf,source,'cite.ref',rect),null);
  assert.equal(await pbFigureTarget(pdf,source,[7,{name:'Fit'}],rect),null);
  console.log('PASS: figure destinations, ambiguous links, column boundaries and caption-only anchors.');
}

(async()=>{
  await testFigurePreview();
  await testTablePreview();
  await testPinnedNote();
  testInkKeys();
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
  assert.equal(ink('orange').children[0].textContent,'实验');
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

  // Annotation center discovery: saved path -> existing vault center note -> fallback root creation; keep separate ribbon icon.
  assert(source.includes("addRibbonIcon('highlighter','论文批注中心'"), 'missing annotation center ribbon icon');
  {
    const {resolveAnnotationCenter}=runtime.api;
    const savedFile=new TFile('附件/资料库/批注中心.md');
    let cachedReads=0;
    const savedPlugin={
      app:{vault:{
        getAbstractFileByPath:p=>p===savedFile.path?savedFile:null,
        getMarkdownFiles:()=>[savedFile],
        cachedRead:async()=>{cachedReads++;return '';},
        create:async()=>{throw new Error('should not create');}
      }},
      settings:{annotationCenterPath:savedFile.path},
      saveData:async()=>{throw new Error('should not save unchanged path');}
    };
    assert.equal(await resolveAnnotationCenter(savedPlugin),savedFile);
    assert.equal(cachedReads,0);

    const otherNote=new TFile('A-无关笔记.md');
    const existingCenter=new TFile('附件/资料库/批注中心.md');
    let persistedPath='';
    const scanPlugin={
      app:{vault:{
        getAbstractFileByPath:()=>null,
        getMarkdownFiles:()=>[otherNote,existingCenter],
        cachedRead:async f=>f===existingCenter?'# 批注中心\n\n```paper-annotation-center\n```\n':'# 普通笔记\n',
        create:async()=>{throw new Error('should not create when center exists');}
      }},
      settings:{annotationCenterPath:''},
      saveData:async s=>{persistedPath=s.annotationCenterPath;}
    };
    assert.equal(await resolveAnnotationCenter(scanPlugin),existingCenter);
    assert.equal(scanPlugin.settings.annotationCenterPath,'附件/资料库/批注中心.md');
    assert.equal(persistedPath,'附件/资料库/批注中心.md');

    let createdPath='';
    let fallbackPersisted='';
    const createPlugin={
      app:{vault:{
        getAbstractFileByPath:()=>null,
        getMarkdownFiles:()=>[otherNote],
        cachedRead:async()=>'# 普通笔记\n',
        create:async p=>{createdPath=p;return new TFile(p);}
      }},
      settings:{annotationCenterPath:''},
      saveData:async s=>{fallbackPersisted=s.annotationCenterPath;}
    };
    const created=await resolveAnnotationCenter(createPlugin);
    assert.equal(created.path,'论文批注中心.md');
    assert.equal(createdPath,'论文批注中心.md');
    assert.equal(fallbackPersisted,'论文批注中心.md');
    console.log('PASS: annotation center resolves saved path, discovers existing vault note, creates fallback, and keeps separate ribbon icon.');
  }
})().catch(err=>{console.error(err);process.exitCode=1;});
