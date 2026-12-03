const assert=require('node:assert/strict'),Module=require('node:module');
const {Element}=require('./dom.cjs');
class DragElement extends Element {
  constructor(tag,options){super(tag,options);this.listeners=new Map();}
  createEl(tag,options={}){const child=new DragElement(tag,options);this.children.push(child);if(options.type)child.type=options.type;return child;}
  removeClass(value){this.classes.delete(value);}
  addEventListener(ev,fn){if(!this.listeners.has(ev))this.listeners.set(ev,[]);this.listeners.get(ev).push(fn);}
  trigger(ev,payload={}){for(const fn of this.listeners.get(ev)||[])fn(payload);}
}
let modal;
const previous=Module._load;
Module._load=function(name,...args){if(name==='obsidian')return{
  Plugin:class{async loadData(){return null;}addSettingTab(){}addCommand(){}addRibbonIcon(_,__,callback){this.openImport=callback;}},
  addIcon:()=>{},setIcon:()=>{},PluginSettingTab:class{},Setting:class{},Notice:class{},normalizePath:p=>p,
  Modal:class{constructor(app){this.app=app;this.contentEl=new DragElement();this.modalEl=new DragElement();modal=this;}open(){this.onOpen();}close(){this.closed=true;}}
};return previous.call(this,name,...args);};
const PaperBridge=require('../main');Module._load=previous;
(async()=>{
  const plugin=new PaperBridge();plugin.app={};await plugin.onload();plugin.openImport();
  assert(modal.submit.disabled);assert(modal.source.focused);
  modal.source.value='invalid-link';modal.source.oninput();assert(!modal.submit.disabled);
  await modal.run();assert(modal.feedback.textContent.includes('请输入 arXiv'));assert.equal(modal.feedback.attrs.role,'alert');assert.equal(modal.source.value,'invalid-link');assert.equal(modal.source.attrs['aria-invalid'],'true');assert(!modal.submit.disabled);
  modal.source.value='2409.15634v2';modal.source.oninput();assert(!('aria-invalid' in modal.source.attrs));
  const existing={path:'existing.md'};let resolveOpen,opens=0;
  plugin.findExisting=()=>existing;plugin.open=()=>{opens++;return new Promise(resolve=>{resolveOpen=resolve;});};
  const importing=modal.run();assert(modal.submit.disabled);assert(modal.source.disabled);assert.equal(modal.submit.textContent,'正在导入…');
  await modal.run();assert.equal(opens,1);resolveOpen();await importing;
  assert(modal.closed);assert(!modal.source.disabled);assert.equal(modal.submit.textContent,'导入论文');
  plugin.openImport();let prevented=false;modal.source.value='invalid-link';modal.source.onkeydown({key:'Enter',isComposing:false,preventDefault(){prevented=true;}});await Promise.resolve();assert(prevented);assert(modal.feedback.textContent.includes('请输入 arXiv'));

  // Drag-and-drop PDF onto ImportModal expands details and selects file; 清除 resets localFile.
  plugin.openImport();
  const droppedPdf={name:'paper.pdf',size:2*1024*1024};
  let dropPrevented=false;
  modal.contentEl.trigger('drop',{dataTransfer:{files:[droppedPdf]},preventDefault(){dropPrevented=true;}});
  assert(dropPrevented);
  assert.equal(modal.localFile,droppedPdf);
  assert(modal.fileDropzone.classes.has('has-file'));
  const extra=modal.contentEl.children.find(c=>c.tag==='details');
  assert.equal(extra.open,true);
  assert.equal(modal.clearFileBtn.hidden,false);
  modal.clearFileBtn.onclick({stopPropagation(){}});
  assert.equal(modal.localFile,null);
  assert(!modal.fileDropzone.classes.has('has-file'));
  assert.equal(modal.clearFileBtn.hidden,true);

  console.log('PASS: empty input disabled, invalid input retained and announced, correction clears error, busy form prevents duplicate submission, native Enter submits, drag-drop PDF works.');
})().catch(error=>{console.error(error);process.exitCode=1;});
