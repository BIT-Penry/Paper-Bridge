const assert=require('node:assert/strict');
const Module=require('node:module');
const {Element}=require('./dom.cjs');
const rows=[];
let opened;
class Modal {
  constructor(){this.contentEl=new Element();this.modalEl=new Element();}
  open(){opened=this;this.onOpen();}
  close(){this.closed=true;}
}
let stored={papersFolder:'Research/Papers',translationBaseUrl:'https://school.example/v1',unexpectedPrivateField:'do-not-persist'},persisted;
const secrets=new Map();
class Control {
  constructor(){this.inputEl=new Element('input');this.selectEl=new Element('select');}
  setValue(value){this.value=value;return this;}
  setPlaceholder(){return this;}
  setDisabled(value){this.disabled=value;return this;}
  setButtonText(text){this.text=text;return this;}
  addOptions(options){this.options={...this.options,...options};return this;}
  onChange(callback){this.change=callback;return this;}
  onClick(callback){this.click=callback;return this;}
}
class Setting {
  constructor(parent){this.parent=parent;this.settingEl=new Element('div');this.controls=[];rows.push(this);}
  setName(name){this.name=name;return this;}
  setDesc(desc){this.desc=desc;return this;}
  control(callback){const c=new Control();this.controls.push(c);callback(c);return this;}
  addText(c){return this.control(c);}
  addDropdown(c){return this.control(c);}
  addToggle(c){return this.control(c);}
  addButton(c){return this.control(c);}
}
class Plugin {
  async loadData(){return stored;}
  async saveData(data){persisted=JSON.parse(JSON.stringify(data));}
  addSettingTab(tab){this.tab=tab;}
  addCommand(){}
  addRibbonIcon(){}
}
const oldLoad=Module._load;
Module._load=function(name,...args){if(name==='obsidian')return {Plugin,FuzzySuggestModal:class{setPlaceholder(){}open(){opened=this;}},PluginSettingTab:class{constructor(app){this.app=app;this.containerEl=new Element();}},Setting,addIcon:()=>{},setIcon:(el,icon)=>{if(el)el.icon=icon;},requestUrl:async opts=>{if(opts.url.endsWith('/models'))return {status:200,json:{data:[{id:'z-model'},{id:'a-model'},{id:'a-model'}]}};assert.equal(opts.url,'https://school.example/v1/chat/completions');assert.equal(JSON.parse(opts.body).model,'example-model');return {status:200,json:{choices:[{message:{content:'连接测试'}}]}};},Modal,Notice:class{},normalizePath:p=>p};return oldLoad.call(this,name,...args);};
const PaperBridge=require('../main');Module._load=oldLoad;
(async()=>{
  const plugin=new PaperBridge();let openedFile=null,settingClosed=false;
  plugin.open=async f=>{openedFile=f;};
  plugin.app={secretStorage:{getSecret:key=>secrets.get(key),setSecret:(key,value)=>secrets.set(key,value)},setting:{close:()=>{settingClosed=true;}}};
  await plugin.onload();assert.equal(plugin.settings.translationEnabled,false);assert.equal(plugin.settings.papersFolder,'Research/Papers');assert(!('unexpectedPrivateField' in plugin.settings));
  plugin.tab.display();
  const row=name=>rows.findLast(r=>r.name===name);
  const btn=(rowName,label)=>row(rowName).controls.find(c=>c.text===label);
  const importSection=plugin.tab.containerEl.children.find(el=>el.classes.has('pb-settings-section'));
  assert(importSection.children.some(el=>el.classes.has('pb-template-empty')));
  const file={path:'模板/复现.md',extension:'md'};
  const file2={path:'模板/精读扩展.md',extension:'md'};
  let vaultFiles=[file,file2];
  plugin.app.vault={getMarkdownFiles:()=>vaultFiles,getAbstractFileByPath:p=>vaultFiles.find(f=>f.path===p)||null,read:async()=>'## 复现步骤'};
  await row('自定义阅读模板').controls[0].click();assert.deepEqual(opened.getItems(),[file,file2]);
  await opened.onChooseItem(file);assert.deepEqual(persisted.templatePaths,[file.path]);
  const importSectionAfterAdd=plugin.tab.containerEl.children.find(el=>el.classes.has('pb-settings-section'));
  assert(!importSectionAfterAdd.children.some(el=>el.classes.has('pb-template-empty')));
  assert(!btn('复现','上移'));
  await btn('复现','打开').click();
  assert.equal(openedFile,file);assert.equal(settingClosed,true);
  await opened.onChooseItem(file2);assert.deepEqual(persisted.templatePaths,[file.path,file2.path]);
  assert.equal(btn('复现','上移').disabled,true);assert.equal(btn('复现','下移').disabled,false);
  assert.equal(btn('精读扩展','上移').disabled,false);assert.equal(btn('精读扩展','下移').disabled,true);
  await btn('精读扩展','上移').click();
  assert.deepEqual(persisted.templatePaths,[file2.path,file.path]);
  await row('默认阅读模板').controls[0].change(file.path);
  stored=persisted;const reopened=new PaperBridge();reopened.app=plugin.app;await reopened.onload();
  assert.equal(reopened.settings.defaultDepth,file.path);assert.deepEqual(reopened.settings.templatePaths,[file2.path,file.path]);
  await row('自定义阅读模板').controls[0].click();assert.deepEqual(opened.getItems(),[]);
  vaultFiles=[file2];plugin.tab.display();
  assert(row('复现').settingEl.classes.has('is-missing'));
  assert(row('复现').desc.includes('文件不存在'));
  assert.equal(btn('复现','打开').disabled,true);
  await btn('复现','移除').click();assert.deepEqual(persisted.templatePaths,[file2.path]);assert.equal(persisted.defaultDepth,'粗读');
  await btn('精读扩展','移除').click();assert.deepEqual(persisted.templatePaths,[]);
  await row('模型').controls[0].change('example-model');assert.equal(persisted.providers[0].model,'example-model');assert(!JSON.stringify(persisted).includes('do-not-persist'));
  const providerFields=row('模型').parent;assert(!providerFields.hidden);
  const headerPill=plugin.tab.containerEl.children.find(el=>el.classes.has('pb-settings-header')).children.find(el=>el.classes.has('pb-header-pill'));
  assert.equal(headerPill.attrs['data-active'],'false');
  await row('自动翻译摘要').controls[0].change(true);assert(!providerFields.hidden);
  assert.equal(headerPill.attrs['data-active'],'true');assert(headerPill.textContent.includes('自定义供应商'));
  await row('自动翻译摘要').controls[0].change(false);assert(!providerFields.hidden);
  assert.equal(headerPill.attrs['data-active'],'false');assert.equal(headerPill.textContent,'摘要翻译未开启');
  const keyRow=row('API Key');assert.equal(keyRow.controls[0].inputEl.type,'password');
  keyRow.controls[0].change('fake-test-key');await row('验证并启用').controls[0].click();
  assert.equal(secrets.get('paper-bridge-api-key'),'fake-test-key');assert.equal(keyRow.controls[0].value,'');assert(!JSON.stringify(persisted).includes('fake-test-key'));
  assert.equal(plugin.settings.translationEnabled,true);
  assert.deepEqual(await plugin.fetchModels(plugin.currentProvider()),['a-model','z-model']);
  await row('模型').controls[2].click();
  const models=row('模型').controls[1];
  assert.equal(models.selectEl.hidden,false);
  assert.deepEqual(Object.keys(models.options).sort(),['__paper_bridge_manual__','a-model','example-model','z-model']);
  assert.equal(row('模型').controls[0].inputEl.hidden,true);
  await models.change('__paper_bridge_manual__');
  assert.equal(row('模型').controls[0].inputEl.hidden,false);
  await models.change('z-model');
  assert.equal(row('模型').controls[0].inputEl.hidden,true);
  assert.equal(plugin.currentProvider().model,'z-model');
  assert.equal(row('模型').controls[0].value,'z-model');
  await row('模型').controls[0].change('example-model');
  await plugin.addProvider({id:'deepseek',name:'DeepSeek',baseUrl:'https://api.deepseek.com',model:'deepseek-flash'});
  plugin.tab.display();
  await assert.rejects(()=>plugin.requestTranslation('sample',plugin.currentProvider()),/API Key/);
  const service=plugin.tab.containerEl.children.find(el=>el.classes.has('pb-ai-service'));
  const choices=service.children.find(el=>el.classes.has('pb-provider-grid')).children;
  assert.equal(choices.length,8);
  plugin.tab.containerEl.scrollTop=420;
  const origEmpty=plugin.tab.containerEl.empty.bind(plugin.tab.containerEl);
  plugin.tab.containerEl.empty=()=>{origEmpty();plugin.tab.containerEl.scrollTop=0;};
  plugin.tab.display();
  assert.equal(plugin.tab.containerEl.scrollTop,420);
  let scrolledArgs=null;
  const origCreateDiv=Element.prototype.createDiv;
  Element.prototype.createDiv=function(opts={}){
    const div=origCreateDiv.call(this,opts);
    if(opts.cls==='pb-connection')div.scrollIntoView=args=>{scrolledArgs={cls:opts.cls,args};};
    return div;
  };
  await choices[0].onclick();
  Element.prototype.createDiv=origCreateDiv;
  assert.deepEqual(scrolledArgs,{cls:'pb-connection',args:{behavior:'smooth',block:'nearest'}});

  // Clicking an unconfigured preset card (Qwen) must open a draft without saving into providers.
  const countBeforePreset=plugin.settings.providers.length;
  const activeBeforePreset=plugin.settings.activeProvider;
  const latestChoices=()=>plugin.tab.containerEl.children.find(el=>el.classes.has('pb-ai-service')).children.find(el=>el.classes.has('pb-provider-grid')).children;
  await latestChoices()[3].onclick();
  assert.equal(plugin.settings.providers.length,countBeforePreset);
  assert.equal(plugin.settings.activeProvider,activeBeforePreset);
  assert.equal(row('服务名称').controls[0].value,'Qwen');
  assert.equal(row('删除供应商').controls[0].text,'取消');
  await row('删除供应商').controls[0].click();
  assert.equal(plugin.tab.draftProvider,null);
  assert.equal(plugin.settings.providers.length,countBeforePreset);

  // Clicking 新增自定义 opens an unsaved draft; 验证并启用 commits it into 已保存配置.
  await row('已保存配置').controls[1].click();
  assert.equal(plugin.settings.providers.length,countBeforePreset);
  await row('Base URL').controls[0].change('https://school.example/v1');
  await row('模型').controls[0].change('example-model');
  row('API Key').controls[0].change('draft-test-key');
  await row('验证并启用').controls[0].click();
  assert.equal(plugin.settings.providers.length,countBeforePreset+1);
  assert(plugin.currentProvider().id.startsWith('custom-'));
  await row('已保存配置').controls[0].change('custom');
  assert.equal(plugin.currentProvider().model,'example-model');
  await row('Base URL').controls[0].change('https://other.example/v1');
  await assert.rejects(()=>plugin.requestTranslation('sample',plugin.currentProvider()),/当前地址/);
  await row('论文保存目录').controls[0].change('../outside');assert.equal(plugin.settings.papersFolder,'Research/Papers');assert.equal(row('论文保存目录').controls[0].inputEl.attrs['aria-invalid'],'true');
  const removed=plugin.currentProvider().id;
  await row('删除供应商').controls[0].click();
  assert(!plugin.settings.providers.some(p=>p.id===removed));
  assert.equal(secrets.get('paper-bridge-api-key'),'');
  stored=persisted;
  const restored=new PaperBridge();restored.app=plugin.app;await restored.onload();
  assert(!restored.settings.providers.some(p=>p.id===removed));
  for(const p of [...restored.settings.providers])await restored.removeProvider(p.id);
  stored=persisted;
  const empty=new PaperBridge();empty.app=plugin.app;await empty.onload();
  assert.equal(empty.settings.providers.length,0);
  empty.tab.display();

  // --- Compact properties card & toggle lifecycle tests ---
  plugin.tab.display();
  assert.equal(plugin.settings.compactProperties,true);
  let refreshResetArg=null;
  const origRefresh=plugin.refreshPaperProperties.bind(plugin);
  plugin.refreshPaperProperties=reset=>{refreshResetArg=reset;};
  await row('精简显示论文属性卡片').controls[0].change(false);
  assert.equal(persisted.compactProperties,false);
  assert.equal(refreshResetArg,true);
  await row('精简显示论文属性卡片').controls[0].change(true);
  plugin.refreshPaperProperties=origRefresh;

  const makeDomNode=(tag='div')=>{
    const classes=new Set();
    const listeners=new Map();
    const attrs={};
    const node={
      tag,
      children:[],
      dataset:{},
      textContent:'',
      type:'',
      className:'',
      classList:{
        add:(...list)=>list.forEach(c=>classes.add(c)),
        remove:(...list)=>list.forEach(c=>classes.delete(c)),
        toggle:(c,force)=>force===undefined?(classes.has(c)?classes.delete(c):classes.add(c)):(force?classes.add(c):classes.delete(c)),
        contains:c=>classes.has(c)
      },
      setAttribute:(k,v)=>{attrs[k]=String(v);},
      getAttribute:k=>attrs[k],
      removeAttribute:k=>{delete attrs[k];},
      addEventListener:(ev,fn)=>listeners.set(ev,fn),
      trigger:(ev,e={})=>listeners.get(ev)?.(e),
      appendChild:child=>{
        child.parent=node;
        if(child.className)child.className.split(/\s+/).filter(Boolean).forEach(c=>child.classList.add(c));
        node.children.push(child);
        return child;
      },
      remove:()=>{if(node.parent)node.parent.children=node.parent.children.filter(c=>c!==node);},
      querySelectorAll:sel=>{
        const cls=sel.startsWith('.')?sel.slice(1):sel;
        const matches=[];
        const walk=cur=>{for(const ch of cur.children){if(ch.classList.contains(cls))matches.push(ch);walk(ch);}};
        walk(node);
        return matches;
      },
      querySelector:sel=>{
        const cls=sel.startsWith('.')?sel.slice(1):sel;
        const walk=cur=>{for(const ch of cur.children){if(ch.classList.contains(cls))return ch;const found=walk(ch);if(found)return found;}return null;};
        return walk(node);
      }
    };
    return node;
  };
  const prevDoc=global.document;
  global.document={createElement:tag=>makeDomNode(tag)};
  try {
    const container=makeDomNode('div');container.classList.add('metadata-container');
    const heading=makeDomNode('div');heading.classList.add('metadata-properties-heading');
    container.appendChild(heading);
    const makeProp=key=>{
      const prop=makeDomNode('div');prop.classList.add('metadata-property');prop.setAttribute('data-property-key',key);
      const iconEl=makeDomNode('span');iconEl.classList.add('metadata-property-icon');
      prop.appendChild(iconEl);container.appendChild(prop);
      return {prop,iconEl};
    };
    const pStatus=makeProp('阅读状态');
    const pDepth=makeProp('阅读深度');
    const pAff=makeProp('工作单位');
    const pPdf=makeProp('PDF状态');
    const pDoi=makeProp('DOI');
    const rootEl=makeDomNode('div');rootEl.appendChild(container);
    const paperFile={path:'论文笔记/Test.md'};
    const noteFile={path:'知识笔记/Note.md'};
    const leaf={view:{file:paperFile,containerEl:rootEl}};
    const propPlugin=new PaperBridge();
    propPlugin.settings={compactProperties:true};
    propPlugin.app={
      workspace:{iterateAllLeaves:fn=>fn(leaf)},
      metadataCache:{getFileCache:f=>({frontmatter:f===paperFile?{'类型':'论文笔记','阅读状态':'待读','阅读深度':'精读','工作单位':['Tsinghua University'],'PDF状态':'已下载','DOI':''}:{'类型':'知识笔记'}})}
    };
    propPlugin.refreshPaperProperties();
    assert(container.classList.contains('pb-paper-properties'));
    assert(container.classList.contains('pb-props-compact'));
    assert.equal(pStatus.prop.getAttribute('data-pb-tone'),'amber');
    assert.equal(pStatus.prop.getAttribute('data-pb-icon-tone'),'amber');
    assert.equal(pStatus.iconEl.icon,'bookmark-check');
    assert.equal(pDepth.prop.getAttribute('data-pb-tone'),'violet');
    assert.equal(pDepth.iconEl.icon,'layers');
    assert.equal(pAff.prop.getAttribute('data-pb-icon-tone'),'ochre');
    assert.equal(pAff.iconEl.icon,'building-2');
    assert.equal(pPdf.prop.getAttribute('data-pb-tone'),'green');
    assert.equal(pPdf.iconEl.icon,'file-check-2');
    assert.equal(pDoi.prop.getAttribute('data-pb-tone'),undefined);
    assert.equal(pDoi.iconEl.icon,'fingerprint');
    const toggle=heading.querySelector('.pb-props-toggle');
    assert(toggle);
    assert.equal(toggle.textContent,'展开全部属性');
    let stopped=false,prevented=false;
    toggle.trigger('click',{preventDefault:()=>{prevented=true;},stopPropagation:()=>{stopped=true;}});
    assert(prevented&&stopped);
    assert(!container.classList.contains('pb-props-compact'));
    assert.equal(container.dataset.pbPropsExpanded,'true');
    assert.equal(toggle.textContent,'收起次要属性');

    leaf.view.file=noteFile;
    propPlugin.refreshPaperProperties();
    assert(!container.classList.contains('pb-paper-properties'));
    assert(!container.classList.contains('pb-props-compact'));
    assert(!heading.querySelector('.pb-props-toggle'));
    assert(!('pbPropsExpanded' in container.dataset));
    assert.equal(pStatus.prop.getAttribute('data-pb-tone'),undefined);
    assert.equal(pStatus.prop.getAttribute('data-pb-icon'),undefined);

    leaf.view.file=paperFile;
    propPlugin.refreshPaperProperties();
    assert(heading.querySelector('.pb-props-toggle'));
    propPlugin.onunload();
    assert(!container.classList.contains('pb-paper-properties'));
    assert(!heading.querySelector('.pb-props-toggle'));
    assert.equal(pPdf.prop.getAttribute('data-pb-tone'),undefined);
  } finally {
    global.document=prevDoc;
  }

  console.log('PASS: standalone settings defaults, unknown fields discarded, keychain-only key storage, input cleared and invalid folder rejected.');
})().catch(error=>{console.error(error);process.exitCode=1;});
