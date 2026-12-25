const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const read=name=>fs.readFileSync(path.join(root,name),'utf8');
const write=(name,data)=>fs.writeFileSync(path.join(root,name),data);
// The vendored reader is the local, customized Annotator 0.3.9 bundle.
// Guard changes against upstream drift. Its data and upgrade checks stay inside reader/.
function once(text,key,value) {
  if(text.split(key).length!==2) throw Error('Unexpected build marker: '+key);
  return text.replace(key,()=>value);
}
let reader=read('reader/annotator.js');
// The tag filter uses the same flat, per-record results as search when active.
reader=once(reader,'inkFilter=new Set;notedOnly=', 'inkFilter=new Set;pbTags={selected:new Set};notedOnly=');
reader=once(reader,'this.pdfExpandedCards?.clear(),this.inkFilter.clear()', 'this.pdfExpandedCards?.clear(),this.pdfCollapsedCards?.clear(),this.pdfExpandAll=!1,this.pbTags={selected:new Set},this.inkFilter.clear()');
reader=once(reader,'Y&&(this.inkFilter.clear(),this.notedOnly=', 'Y&&(this.pbTags.selected.clear(),this.inkFilter.clear(),this.notedOnly=');
reader=once(reader,'this.tab=dt,this.show(),this.contentEl.querySelector', 'this.tab=dt,this.pbTags.selected.clear(),this.show(),this.contentEl.querySelector');
reader=once(reader,'if(this.sort!=="location")ge.sort(',`
const pbScope=this.query?m:m.filter(row=>D(y.root(row.id),this.tab));
const pbBase=pbScope.filter(row=>
  (!se||se.has(row.id)) &&
  (!this.notedOnly||this.query||this.tab!=="annotations"||B(y.nodes.get(row.id))) &&
  (!this.inkFilter.size||(!this.query&&this.tab!=="annotations")||this.inkFilter.has(Ge(row))));
const pbMatches=pbFilterTags(fe.createDiv({cls:"pb-tags-filter"}),this.pbTags,pbScope,pbBase,()=>{
  if(s(fe)){ue.scrollTop=0;this.show()}
},f);
const pbFiltered=this.pbTags.selected.size>0;
if(pbFiltered)ge=pbMatches.map(row=>y.nodes.get(row.id));
if(this.sort!=="location")ge.sort(`);
reader=once(reader,'if(!he||this.query)return;let ne=!this.collapsedThreads', 'if(!he||this.query||pbFiltered)return;let ne=!this.collapsedThreads');
reader=once(reader,'if(!this.query&&!this.collapsedThreads.has(X.id))', 'if(!this.query&&!pbFiltered&&!this.collapsedThreads.has(X.id))');
reader=once(reader,'this.notedOnly?"filtered":this.tab', 'this.notedOnly||pbFiltered?"filtered":this.tab');
// Both editors use the same picker and keep the existing draft/save pipeline.
reader=once(reader,'var uf=class e{',read('reader/quick-tags.js')+'\n'+read('reader/floating-note.js')+'\nvar uf=class e{');
function replaceTagBlock(start,end,replacement) {
  const i=reader.indexOf(start), j=reader.indexOf(end,i);
  if (i<0 || j<=i || j-i>1000) throw Error('Unexpected tag editor: '+start);
  reader=once(reader,reader.slice(i,j),replacement);
}
replaceTagBlock('this.tags.oninput=()=>{t.setTags(', 'let c=o.createDiv({cls:"annotator-native-actions"})',
                'pbTagPicker(o,this.tags,t.suggestions(),6,value=>{t.setTags(value);this.update()});');
reader=once(reader,'this.renderSuggestions(),this.update(),this.tick()','this.update(),this.tick()');
reader=once(reader,'tags;saveButton;suggestions;swatches=[]','tags;saveButton;swatches=[]');
replaceTagBlock('renderSuggestions(){let t=new Set(this.tags.value', 'update(){if(this.closed)return;', '');
reader=once(reader,'this.updateTags([...new Set(m.split(",").map(b=>b.trim()).filter(Boolean))],m)','this.updateTags(pbReadTags(m),m)');
replaceTagBlock('let Yt=_e=>[...new Set(_e.split(",")', 'let or=ne.createDiv({cls:"annotator-native-actions"})',
                'pbTagPicker(ne,Te,h.tagSuggestions(p||""),5,value=>{if(s(Te))h.updateTags(pbReadTags(value),value)});');
// Initialize the desktop drag handle after the native controls exist.
reader=once(reader,'this.update(),this.tick(),','this.noteLayout=pbFloatingNote(this.root,this.saveButton),this.update(),this.tick(),');
reader=once(reader,'a=hO(fO(n),o,this.root.offsetHeight)',
            'anchor=fO(n),auto=hO(anchor,o,this.root.offsetHeight),a=this.noteLayout?.(auto,o,anchor)??auto');
// Reuse the reader's document-level selector for verification and navigation.
reader=once(reader,'function cr(e){let t=e.ownerDocument',read('reader/cross-page.js')+'\n'+read('reader/card-preview.js')+'\nfunction cr(e){let t=e.ownerDocument');
reader=once(reader,'let d=await(await t.getPage(u)).getTextContent(),c=d.items.map','let page=await t.getPage(u),d=await page.getTextContent(),c=d.items.map');
reader=once(reader,'s.push({number:u,text:c,offset:a})','s.push({number:u,text:c,offset:a,edge:pdfPageEdges(d.items,page.view,u)})');
reader=once(reader,'QA=(e,t,n)=>e.flatMap(r=>{let i=Math.max(t,r.offset),o=Math.min(n,r.offset+r.text.length);return o>i?[{page:r.number,start:i-r.offset,end:o-r.offset}]:[]})',
                   'QA=(e,t,n)=>e.flatMap(r=>pdfPageRange(r,t,n))');
reader=once(reader,'r&&typeof r!="string"&&this.matches.set(n.id,r)','r&&typeof r!="string"&&(!this.remembered||r.length===1)&&this.matches.set(n.id,r)');
reader=once(reader,'s.push(this.asRead(u.number,u.text,d-u.offset,c-u.offset))',
                   's.push(...pdfPageRange(u,o,a).map(part=>this.asRead(u.number,u.text,part.start,part.end)))');
const cross='{file:this.view.file.path,page:s,exact:w,start:d,end:d+w.length,prefix:l.text.slice(Math.max(0,d-64),d),suffix:p.text.slice(m,m+64),revision:`${Ii(this.view)}:${this.generation}`}';
reader=once(reader,cross,'pdfCrossSelection(this,'+cross+')');
reader=once(reader,'Ra(this.pages,t,{start:i.offset+t.start','Ra(this.pages,t.pdfSourceText?{...t,exact:t.pdfSourceText}:t,{start:i.offset+t.start');
reader=once(reader,'pdfLineRects(u,ln({tags:this.tags}))','pdfDraftRects(u,ln({tags:this.tags}),this.selection)');
// The codec accepts whitespace-only display changes on creation. Use its quote
// editor when a page number or a whole block was removed from the excerpt.
reader=once(reader,'create:(t,n,r,i,o)=>this.logic.call("createUnder",t,n,r,this.display.writeUnder,this.headingOptions(i),o??null)',
                   'create:async(t,n,r,i,o)=>{const note=await this.logic.call("createUnder",t,n,r,this.display.writeUnder,this.headingOptions(i),o??null);return n.nativePdf&&o&&rt(o).text!==rt(bt(n)?.exact||"").text?this.codec.requote(note,n.id,o):note}');
reader=once(reader,'let he=$?.exact||C&&bt(C.annotation)?.exact','let he=$?.exact||C&&h.shownQuote(p,C.annotation)');
reader=once(reader,'(bt(m)?.exact||m.text||"annotation")','(this.plugin.shownQuote(o,m)||m.text||"annotation")');
reader=once(reader,'let b=bt(g)?.exact||"",w=h.createEl','let b=this.plugin.shownQuote(o,g)||"",w=h.createEl');
// PDF-only, with the same action dispatch for colors, notes and shortcuts.
reader=once(reader,'var Be=class{',read('reader/continue-selection.js')+'\nvar Be=class{');
reader=once(reader,'this.selectionActions?.show(a,t.containerEl)','this.selectionActions?.show(a,t.containerEl,o.host instanceof Be?o.host:null)');
reader=once(reader,'show(t,n){this.hide();let r=this.document.getSelection();',
                   'show(t,n,host){if(host&&this.continuation?.host===host)return this.continuation.add(t);this.hide();let r=this.document.getSelection();');
reader=once(reader,'this.build(t,n,i.getBoundingClientRect())','this.build(t,n,i.getBoundingClientRect(),void 0,!1,host)');
reader=once(reader,'build(t,n,r,i,o=!1){this.capture=t','build(t,n,r,i,o=!1,host){this.capture=t');
reader=once(reader,'this.document.body.appendChild(d);let g=n.getBoundingClientRect();',
                   'if(host)pbContinueButton(this,host);this.document.body.appendChild(d);let g=n.getBoundingClientRect();');
reader=once(reader,'outside=t=>{this.menu?.contains(t.target)||this.hide()}',
                   'outside=t=>{this.menu?.contains(t.target)||this.continuation&&this.source?.contains(t.target)||this.hide()}');
reader=once(reader,'scrolled=t=>{let n=t.target,r=this.source;', 'scrolled=t=>{if(this.continuation)return;let n=t.target,r=this.source;');
reader=once(reader,'hide=()=>{this.menu?.remove(),this.menu=null,this.capture=null',
                   'hide=()=>{this.continuation?.close();this.menu?.remove(),this.menu=null,this.capture=null');
reader=once(reader,'t.key==="Escape"?this.hide():Ea(t,r.style)',
                   'if(this.continuation&&!t.shiftKey&&!Ea(t,r.note)&&!Ea(t,r.style)&&(Ea(t,r.mark)||n==="u"||n==="w")){t.preventDefault();t.stopPropagation();this.style=Ea(t,r.mark)?"highlight":n==="w"?"squiggly":"underline";this.run("highlight");return}t.key==="Escape"?this.hide():Ea(t,r.style)');
reader=once(reader,'async captureLast(t="annotate",n){','async captureLast(t="annotate",n){if(this.selectionActions?.continuation)return this.selectionActions.run(t,n);');
reader=once(reader,'this.documentRevision=n,this.pages=[],this.partial=[]','this.continuation?.cancel(),this.documentRevision=n,this.pages=[],this.partial=[]');
reader=once(reader,'this.retry!==null&&(clearTimeout(this.retry),this.retry=null),this.dismissChoices()',
                   'this.continuation?.cancel(),this.retry!==null&&(clearTimeout(this.retry),this.retry=null),this.dismissChoices()');
reader=once(reader,'paint(){this.settleOnPaint','paint(){this.continuation?.paint();this.settleOnPaint');
reader=once(reader,'let i=this.pages.find(h=>h.number===t.page),o=i;',
                   'if(t.pdfSelections)return pbJoinedRecord(this,t,n,r);let i=this.pages.find(h=>h.number===t.page),o=i;');
reader=once(reader,'function Sh(e,t,n){let r=e.document','function Sh(e,t,n){if(e.nativePdf?.continued)return pbJoinedParts(e,t,n);let r=e.document');
reader=once(reader,'let r=this.remembered?this.place(n,this.partial,t):tT(n,this.partial,t);',
                   'if(n.nativePdf?.continued)continue;let r=this.remembered?this.place(n,this.partial,t):tT(n,this.partial,t);');
reader=once(reader,'shownPassage(t){let n=t.target?.[0]?.selector||[]',
                   'shownPassage(t){if(t.nativePdf?.continued)return t.target.map(target=>this.shownPassage({target:[target]})?.trim()).join(" ");let n=t.target?.[0]?.selector||[]');
reader=once(reader,'this.matches.get(g.id).find(m=>m.page===u)','this.matches.get(g.id).filter(m=>m.page===u)');
reader=once(reader,'let m=Zn(p),b=this.matches.get(p.id).find(x=>x.page===s.pageNumber),w=',
                   'for(let b of this.matches.get(p.id).filter(x=>x.page===s.pageNumber)){let m=Zn(p),w=');
reader=once(reader,'rects:pdfLineRects(S,ln(p))})}o.push','rects:pdfLineRects(S,ln(p))})}}o.push');
reader=once(reader,'o?Array.from(l.querySelectorAll(".annotator-text-draft .annotator-text-box")).map(w=>w.getBoundingClientRect()):u?',
                   'o?Array.from(l.querySelectorAll(".annotator-text-draft .annotator-text-box")).map(w=>w.getBoundingClientRect()):this.selection?.pdfSelections?pbPartRanges(l,this.selection.pdfParts).flatMap(range=>pdfLineRects(range,ln({tags:this.tags}))):u?');
reader=once(reader,'n.map(i=>i.page).join("\\u2013")','[...new Set(n.map(i=>i.page))].join("\\u2013")');
reader=once(reader,'var gm=class e extends L.Plugin{','var gm=class e extends ReaderComponent{');
// The upstream shortcut decoder has its own fixed order. Use the same keys
// for swatches, keyboard actions and the center without changing stored ink IDs.
reader=once(reader,'Et=["yellow","orange","pink","purple","blue","green"]','Et=Object.keys(inkNames)');
reader=once(reader,'function GE(e){return R_(e)}','function GE(e){return Number.isInteger(e)&&Et[e-1]||null}');
reader=once(reader,'Sa={yellow:"核心观点",orange:"实验数据",pink:"疑问",purple:"文献线索",blue:"技术细节",green:"研究启发"}','Sa={...inkNames}');
// The reader already unwraps collection keys in isPdfSource. Use it for both sidebar checks.
reader=once(reader,'if(qt.length>280&&!/\\.pdf$/i.test(p))','if(qt.length>280&&!h.isPdfSource(p))');
reader=once(reader,'if(/\\.pdf$/i.test(p))pdfCardPreview(','if(h.isPdfSource(p))pbCardPreview(');
reader=once(reader,'async onload(){','async start(){');
reader=once(reader,'return this.manifest.dir||`${this.app.vault.configDir}/plugins/${this.manifest.id}`',
                   'return (this.manifest.dir||`${this.app.vault.configDir}/plugins/${this.manifest.id}`)+"/reader"');
// The test build does not import a standalone plugin's workspace, claim ebook extensions or accept external URLs.
reader=once(reader,'await oE(this.app.vault.adapter,this.app.vault.configDir,this.settingsDirectory());','');
reader=once(reader,'for(let c of["epub","fb2","fbz","fb3","mobi","prc","azw3"])try{this.registerExtensions([c],pa),this.claimedBooks.add(c)}catch{}','');
const protocol=reader.match(/try\{this\.registerObsidianProtocolHandler\(al,[^\n]+?\}(?=this\.register\(\(\)=>this\.openQueue\.clear)/);
if (!protocol) throw Error('Protocol registration changed');
reader=once(reader,protocol[0],'');
// Remove settings from the upstream tab for integrations not exposed in this build.
function omit(from,to) {
  const start=reader.indexOf(from,reader.indexOf('Zk=class extends L.PluginSettingTab'));
  const end=reader.indexOf(to,start);
  if (start<0 || end<0) throw Error('Unexpected settings group: '+from);
  reader=once(reader,reader.slice(start,end),'');
}
omit('new L.Setting(n).setName("库外原文")','new L.Setting(n).setName("阅读")');
omit(',new L.Setting(n).setName("电子书排版")',';for(let[c,f,h]of[["brightness"');
omit(',this.openWith(n),',',new L.Setting(n).setName("文字识别")');
omit('new L.Setting(n).setName("从 Annotator 0.2 升级")','new L.Setting(n).setName("检查批注笔记")');
reader=once(reader,'通过笔记打开 PDF、电子书、网页或视频时自动显示批注。','通过笔记打开 PDF 时自动显示批注。');
reader=once(reader,'适用于 PDF 和电子书。','设置 PDF 页面配色。');
reader=once(reader,'wt.createEl("span",{text:Ie})}let qe=Ue.createDiv({cls:"annotator-card-foot"})','wt.createEl("span",{text:Ie});pbCardStatus(Ue,wt,Ie)}let qe=Ue.createDiv({cls:"annotator-card-foot"})');
reader=once(reader,'F.onchange=()=>{s(F)&&(this.sort=F.value,this.show())}','F.onchange=()=>{s(F)&&(this.sort=F.value,this.show())},pbExpandAllButton(q,this,s)');
const host=once(read('reader/host.js'),'/* BUNDLED_READER */',reader);
const core='const core = (() => { const module = { exports: {} };\n'+read('src/core.js')+'\nreturn module.exports; })();';
const entry=once(read('src/main.js'),"const core = require('./core');",core);
// Obsidian installs just three assets. Keep the notices in the installed code.
const licenses=['LICENSE','THIRD-PARTY-NOTICES.txt',...fs.readdirSync(path.join(root,'licenses')).sort()
  .filter(name=>name.endsWith('.txt') && name!=='ANNOTATOR-LICENSE.txt').map(name=>'licenses/'+name)];
const {version}=JSON.parse(read('manifest.json'));
const notices=[`Paper Bridge ${version} | AGPL-3.0-only | Source: https://github.com/BIT-Penry/Paper-Bridge/releases/tag/${version}`,
  ...licenses.map(read)].join('\n').split('\n').map(line=>('// '+line).trimEnd()).join('\n');
write('main.js',notices+'\n'+entry+'\n'+read('src/tag-filter.js')+'\n'+read('src/annotations.js')+'\n'+host.trimEnd()+'\n');
write('styles.css',['src/base.css','reader/annotator.css','reader/bridge.css'].map(read).join('\n'));
