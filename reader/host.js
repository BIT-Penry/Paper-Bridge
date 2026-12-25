// Compiled into the Paper Bridge module. The reader is a child Component, not a second plugin.
function bundledReader() {
  const {Component}=require('obsidian');
  const module={exports:{}};
  const excluded=/^(video-|open-website$|save-reading-copy$|snapshot-current-webviewer$|open-fictionbook$|refresh-remote-source$|restore-remote-source$|clear-download-cache$)/;
  class ReaderComponent extends Component {
    constructor(owner) {
      super();
      this.app=owner.app;
      this.ownerPlugin=owner;
      this.manifest=owner.manifest;
    }
    addCommand(cmd) { if (!excluded.test(cmd.id)) return this.ownerPlugin.addCommand(cmd); }
    addSettingTab(tab) { this.settingsTab=tab; }
    registerView(...args) { return this.ownerPlugin.registerView(...args); }
    registerEditorExtension(...args) { return this.ownerPlugin.registerEditorExtension(...args); }
    registerMarkdownPostProcessor(...args) { return this.ownerPlugin.registerMarkdownPostProcessor(...args); }
    async loadData() { return null; } // First start only. Existing data is read and checked by the reader.
    async saveData(data) {
      const path=this.settingsDirectory()+'/data.json';
      const adapter=this.app.vault.adapter;
      const json=JSON.stringify(data);
      if (adapter.process && await adapter.exists(path)) await adapter.process(path,()=>json);
      else await adapter.write(path,json);
    }
  }
  /* BUNDLED_READER */
  return class PaperReader extends module.exports.default {
    async setInkLabel(key,label) {
      await super.setInkLabel(key,label);
      this.app.workspace.trigger('paper-bridge:annotation-settings');
    }
    async setDisplay(changes) {
      await super.setDisplay(changes);
      if ('targetAlias' in changes) this.app.workspace.trigger('paper-bridge:annotation-settings');
    }
  };
}

async function startPdfReader(plugin) {
  const {app}=plugin;
  if (app.plugins?.getPlugin?.('obsidian-annotator')) {
    new Notice('请先停用独立的 Annotator 再重新启用 Paper Bridge，以免重复绘制批注。');
    return;
  }
  const Reader=bundledReader();
  const reader=new Reader(plugin);
  const dir=reader.settingsDirectory();
  if (!await app.vault.adapter.exists(dir)) await app.vault.adapter.mkdir(dir);
  plugin.addChild(reader);
  await reader.start();
  plugin.pdfReader=reader;
  installPaperAnnotations(plugin);
  const report=err=>{console.error('Paper Bridge reader',err);new Notice('无法打开，请检查论文路径和文件权限。');};
  plugin.addRibbonIcon('highlighter','论文批注中心',()=>openAnnotationCenter(plugin).catch(report));
  plugin.addCommand({id:'paper-annotation-center',name:'打开论文批注中心',callback:()=>openAnnotationCenter(plugin).catch(report)});
  plugin.addCommand({id:'read-paper-pdf',name:'打开当前论文 PDF 并批注',checkCallback(checking) {
    const file=app.workspace.getActiveFile();
    if (!file) return false;
    const fm=app.metadataCache.getFileCache(file)?.frontmatter;
    const pdf=file.extension==='pdf'?file:fm?.['类型']==='论文笔记'&&plugin.findLocalPdfFile(file,fm);
    if (!pdf) return false;
    if (!checking) openPaperPdf(plugin,pdf).catch(report);
    return true;
  }});
  plugin.addCommand({id:'add-paper-annotations',name:'为当前论文添加批注预览',checkCallback(checking) {
    const file=app.workspace.getActiveFile();
    if (file?.extension!=='md'||app.metadataCache.getFileCache(file)?.frontmatter?.['类型']!=='论文笔记') return false;
    if (!checking) app.vault.process(file,withAnnotationPreview).catch(report);
    return true;
  }});
}

async function resolveAnnotationCenter(plugin) {
  const {app}=plugin;
  const saved=String(plugin.settings?.annotationCenterPath||'').trim();
  if (saved) {
    const existing=app.vault.getAbstractFileByPath(saved);
    if (existing && existing.extension==='md') return existing;
  }
  let file=null;
  const mdFiles=[...(app.vault.getMarkdownFiles()||[])].sort((a,b)=>a.path.localeCompare(b.path,'zh-CN'));
  for (const candidate of mdFiles) {
    const text=await app.vault.cachedRead(candidate);
    if (/^```paper-annotation-center[ \t]*$/m.test(text)) { file=candidate; break; }
  }
  if (!file) {
    const fallback='论文批注中心.md';
    file=app.vault.getAbstractFileByPath(fallback) ||
      await app.vault.create(fallback,'# 论文批注中心\n\n```paper-annotation-center\n```\n');
  }
  if (file.path!==saved && plugin.settings) {
    plugin.settings.annotationCenterPath=file.path;
    if (typeof plugin.saveData==='function') await plugin.saveData(plugin.settings);
  }
  return file;
}

async function openAnnotationCenter(plugin) {
  const {app}=plugin;
  const file=await resolveAnnotationCenter(plugin);
  const open=app.workspace.getLeavesOfType('markdown').find(leaf=>leaf.view.file?.path===file.path);
  if (open) return app.workspace.revealLeaf(open);
  await app.workspace.getLeaf('tab').openFile(file,{state:{mode:'preview'}});
}

async function openPaperPdf(plugin,pdf) {
  const ws=plugin.app.workspace;
  const open=ws.getLeavesOfType('pdf').find(leaf=>leaf.view.file?.path===pdf.path);
  if (open) await ws.revealLeaf(open);
  else await ws.getLeaf('tab').openFile(pdf);
  await plugin.pdfReader.openSidebar();
}
