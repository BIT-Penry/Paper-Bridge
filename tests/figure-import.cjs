const assert=require('node:assert/strict');
const Module=require('node:module');
const core=require('../src/core');
const htmlUrl='https://arxiv.org/html/2409.15634v2',imageUrl=htmlUrl+'/images/system_overview.png';
let requests=0;
const previousLoad=Module._load;
Module._load=function(name,...args){if(name==='obsidian')return{Plugin:class{},Modal:class{},Notice:class{},PluginSettingTab:class{},Setting:class{},normalizePath:p=>p,requestUrl:async({url})=>{
  requests++;if(url===htmlUrl)return{status:200,text:'fixture'};
  assert.equal(url,imageUrl);return{status:200,arrayBuffer:new Uint8Array([137,80,78,71,13,10,26,10]).buffer};
}};return previousLoad.call(this,name,...args);};
const PaperBridge=require('../main');Module._load=previousLoad;
global.DOMParser=class{parseFromString(){return{querySelectorAll:()=>[{
  querySelector:()=>({querySelectorAll:()=>[],textContent:'Fig. 2: The proposed NavRL framework. Overview of the system.'}),
  querySelectorAll:()=>[{getAttribute:key=>key==='src'?'2409.15634v2/images/system_overview.png':null}],
  getAttribute:key=>key==='id'?'S3.F2':null
}]};}};
(async()=>{
  const plugin=new PaperBridge();plugin.settings={papersFolder:'论文笔记'};
  const note={path:'论文笔记/2024-NavRL/NavRL.md',basename:'NavRL',parent:{path:'论文笔记/2024-NavRL'}};
  const meta={title:'NavRL',authors:[],arxiv:'2409.15634v2',candidates:[]};
  let text=core.buildNote(meta,null,note.parent.path,'2026-11-11');const fm={},files=new Map();
  plugin.app={metadataCache:{getFileCache:()=>null},vault:{read:async()=>text,getAbstractFileByPath:p=>files.get(p),createFolder:async p=>files.set(p,{path:p}),createBinary:async(p,bytes)=>files.set(p,{bytes}),process:async(_,fn)=>{text=fn(text);}},fileManager:{processFrontMatter:async(_,fn)=>fn(fm)}};
  assert(await plugin.addMainFigure(note,meta,false));
  const expected=note.parent.path+'/images/main-figure-fig2.png';assert(files.has(expected));assert.equal(fm.cover,'[['+expected+']]');assert(text.includes('![['+expected+']]'));assert(![...files.keys()].some(p=>p.includes('-assets/')));
  const before=text;assert(await plugin.addMainFigure(note,meta,false));assert.equal(text,before);assert.equal(requests,2);
  console.log('PASS: new import with empty metadata cache saves figure directly in paper/images, sets cover and avoids duplicate insertion.');
})().catch(error=>{console.error(error);process.exitCode=1;});

const flowFigures = [
  ['2608.00635v2/teaser.png', 'Fig. 1: Overview of FlowPilot. The model outputs reference trajectories.'],
  ['2608.00635v2/mot_architecture.png', 'Fig. 2: Dual-stream MoT architecture.']
];
const parseFlow = () => ({querySelectorAll: () => flowFigures.map(([src, caption]) => ({
  querySelector: () => ({querySelectorAll:()=>[],textContent: caption}),
  querySelectorAll: () => [{getAttribute: () => src}],
  getAttribute: () => ''
}))});
(async () => {
  const meta = {title:'FlowPilot: Real-Time World-Action Modeling for Agile UAV Navigation', arxiv:'2608.00635'};
  const candidates = await core.fetchFigures(meta, async () => ({text:''}), parseFlow);
  assert.equal(core.automaticFigure(candidates)?.number, '1');
  assert.equal(core.automaticFigure(candidates)?.url, 'https://arxiv.org/html/2608.00635v2/teaser.png');
  assert.equal(core.automaticFigure(core.parseFigureCandidates('', htmlUrl, parseFlow, 'Another: Study')), null);
})().catch(error => {console.error(error); process.exitCode=1;});

const overview = 'Fig. 2: System overview. A sequence of inputs.';
const overviewScore = core.figureScore(overview,'fig2_overview.jpg');
assert(core.automaticFigure([{score:overviewScore}, {score:1}]));
assert.equal(core.automaticFigure([{score:overviewScore}, {score:overviewScore}]), null);
const mathCaption = {
  textContent: 'Fig. 2: System overview. State xx_{t}.',
  querySelectorAll: () => [{
    getAttribute: () => '',
    querySelector: () => ({textContent:'x_{t}'}),
    replaceWith: value => { mathCaption.textContent = mathCaption.textContent.replace('xx_{t}', () => value); }
  }]
};
const mathDocument = () => ({querySelectorAll: () => [{
  querySelector: () => mathCaption,
  querySelectorAll: () => [{getAttribute: () => 'fig2.jpg'}],
  getAttribute: () => 'F2'
}]});
const selected = core.automaticFigure(core.parseFigureCandidates('', htmlUrl, mathDocument));
assert.equal(selected?.caption, 'Fig. 2: System overview. State $x_{t}$.');

// --- TeX source fallback & underscore filename scoring tests ---
assert(core.figureScore('Overview of single-layer VLA adaptation under EXPO-FT.', 'fig/02_rl_framework.pdf fig:method_overview') >= 7);
assert.equal(
  core.cleanTexCaption('\\textbf{Overview of $\\pi_{0.5}$ & \\textit{EXPO-FT}.} \\label{fig:method_overview} 50\\% rate.'),
  'Overview of $\\pi_{0.5}$ & EXPO-FT. 50% rate.'
);

function makeTarEntry(name, contentBytes) {
  const header = new Uint8Array(512);
  const enc = new TextEncoder();
  const body = contentBytes instanceof Uint8Array ? contentBytes : enc.encode(contentBytes);
  header.set(enc.encode(name).slice(0, 100), 0);
  header.set(enc.encode('0000644\0'), 100);
  header.set(enc.encode('0000000\0'), 108);
  header.set(enc.encode('0000000\0'), 116);
  header.set(enc.encode(body.length.toString(8).padStart(11, '0') + '\0'), 124);
  header.set(enc.encode('00000000000\0'), 136);
  header.fill(32, 148, 156);
  header[156] = '0'.charCodeAt(0);
  header.set(enc.encode('ustar\0'), 257);
  header.set(enc.encode('00'), 263);
  let sum = 0;
  for (let i = 0; i < 512; i++) sum += header[i];
  header.set(enc.encode(sum.toString(8).padStart(6, '0') + '\0 '), 148);
  const pad = (512 - (body.length % 512)) % 512;
  const out = new Uint8Array(512 + body.length + pad);
  out.set(header, 0);
  out.set(body, 512);
  return out;
}

function buildTarArchive(entries) {
  const parts = entries.map(([name, data]) => makeTarEntry(name, data));
  const trailer = new Uint8Array(1024);
  const total = parts.reduce((acc, p) => acc + p.length, 0) + trailer.length;
  const tar = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    tar.set(part, offset);
    offset += part.length;
  }
  return tar;
}

(async () => {
  const zlib = require('node:zlib');
  const pngBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0]);
  const pdfBytes = new TextEncoder().encode('%PDF-1.5\n%fake figure pdf\n');
  const tar = buildTarArchive([
    ['00README.json', JSON.stringify({ sources: [{ usage: 'toplevel', filename: 'main.tex' }] })],
    ['main.tex', '\\documentclass{article}\n\\begin{document}\n\\input{sec/1_intro}\n\\input{sec/2_method}\n\\end{document}\n'],
    ['sec/1_intro.tex', '% \\begin{figure}\\caption{commented out}\\end{figure}\n\\begin{figure*}[t]\n\\includegraphics[width=\\textwidth]{fig/01_intro.png}\n\\caption{Adaptation dynamics.}\n\\end{figure*}'],
    ['sec/2_method.tex', '\\begin{figure*}[t]\n\\centering\n\\includegraphics[width=\\textwidth]\n{fig/02_rl_framework.pdf}\n\\caption{\\textbf{Overview of single-layer VLA adaptation under EXPO-FT.} Flow-matching with $\\pi_{0.5}$.}\n\\label{fig:method_overview}\n\\end{figure*}'],
    ['fig/01_intro.png', pngBytes],
    ['fig/02_rl_framework.pdf', pdfBytes]
  ]);
  const tarGz = zlib.gzipSync(tar);
  const unpacked = await core.gunzipBytes(tarGz.buffer.slice(tarGz.byteOffset, tarGz.byteOffset + tarGz.byteLength));
  const parsedFiles = core.parseTar(unpacked);
  assert(parsedFiles.has('main.tex'));
  assert(parsedFiles.has('fig/02_rl_framework.pdf'));

  const texCandidates = core.parseTexFigureCandidates(parsedFiles, 'https://arxiv.org/abs/2611.37735', 'Reinforcement Learning for VLAs Requires Updating Only a Single Layer');
  assert.equal(texCandidates.length, 2);
  const autoTex = core.automaticFigure(texCandidates);
  assert.equal(autoTex?.number, '2');
  assert.equal(autoTex?.kind, 'pdf');
  assert.equal(autoTex?.sourcePath, 'fig/02_rl_framework.pdf');
  assert(autoTex?.caption.startsWith('Fig. 2: Overview of single-layer VLA adaptation under EXPO-FT. Flow-matching with $\\pi_{0.5}$.'));

  // Test fetchFigures fallback from 404 HTML to 200 TeX src
  const fetched = await core.fetchFigures(
    { title: 'Test Paper', arxiv: '2611.37735', candidates: [] },
    async url => {
      if (url.includes('/html/')) throw new Error('来源返回 HTTP 404');
      assert.equal(url, 'https://arxiv.org/src/2611.37735');
      return { status: 200, arrayBuffer: tarGz.buffer.slice(tarGz.byteOffset, tarGz.byteOffset + tarGz.byteLength) };
    },
    () => ({ querySelectorAll: () => [] })
  );
  assert.equal(core.automaticFigure(fetched)?.number, '2');

  // Test PaperBridge.addMainFigure rendering TeX PDF figure to PNG via loadPdfJs
  const prevLoad = Module._load;
  const prevDoc = global.document;
  Module._load = function(name, ...args) {
    if (name === 'obsidian') {
      return {
        Plugin: class {},
        Modal: class {},
        Notice: class {},
        PluginSettingTab: class {},
        Setting: class {},
        normalizePath: p => p,
        requestUrl: async ({ url }) => {
          if (url.includes('/html/')) return { status: 404, text: '' };
          if (url.includes('/src/')) return { status: 200, arrayBuffer: tarGz.buffer.slice(tarGz.byteOffset, tarGz.byteOffset + tarGz.byteLength) };
          return { status: 404 };
        },
        loadPdfJs: async () => ({
          getDocument: ({ data }) => ({
            promise: Promise.resolve({
              numPages: 1,
              getPage: async () => ({
                getViewport: ({ scale }) => ({ width: 800 * scale, height: 200 * scale }),
                render: () => ({ promise: Promise.resolve() })
              }),
              destroy: async () => {}
            })
          })
        })
      };
    }
    return prevLoad.call(this, name, ...args);
  };
  global.document = {
    createElement: tag => {
      assert.equal(tag, 'canvas');
      return {
        width: 0,
        height: 0,
        getContext: () => ({ fillStyle: '', fillRect: () => {} }),
        toBlob: cb => cb({ arrayBuffer: async () => pngBytes.buffer.slice(0) })
      };
    }
  };
  delete require.cache[require.resolve('../main')];
  const PaperBridgePdf = require('../main');
  Module._load = prevLoad;

  try {
    const plugin = new PaperBridgePdf();
    plugin.settings = { papersFolder: '论文笔记' };
    const note = { path: '论文笔记/2026-VLA/VLA.md', basename: 'VLA', parent: { path: '论文笔记/2026-VLA' } };
    const meta = { title: 'Reinforcement Learning for VLAs Requires Updating Only a Single Layer', authors: [], arxiv: '2611.37735', candidates: [] };
    let text = core.buildNote(meta, null, note.parent.path, '2026-12-01');
    const fm = {};
    const files = new Map();
    plugin.app = {
      metadataCache: { getFileCache: () => null },
      vault: {
        read: async () => text,
        getAbstractFileByPath: p => files.get(p),
        createFolder: async p => files.set(p, { path: p }),
        createBinary: async (p, bytes) => files.set(p, { bytes }),
        process: async (_, fn) => { text = fn(text); }
      },
      fileManager: { processFrontMatter: async (_, fn) => fn(fm) }
    };
    assert(await plugin.addMainFigure(note, meta, false));
    const expected = '论文笔记/2026-VLA/images/main-figure-fig2.png';
    assert(files.has(expected));
    assert.equal(fm.cover, '[[' + expected + ']]');
    assert(text.includes('[原文图示来源](<https://arxiv.org/abs/2611.37735>)'));
    assert(!text.includes('2611.37735#>'));
    console.log('PASS: TeX source fallback renders PDF architecture figure to PNG, inserts block cleanly and passes all unit tests.');
  } finally {
    global.document = prevDoc;
  }

  // --- Speed & concurrency tests: htmlAvailable skip, enrichFromArxiv dedupe, instant open + parallel enrichment ---
  const absWithHtml = {
    querySelectorAll: sel => sel === 'meta' ? [{ getAttribute: k => k === 'name' ? 'citation_title' : 'Paper With HTML' }] : [],
    querySelector: sel => sel === '.full-text' ? {
      querySelectorAll: () => [{ getAttribute: k => k === 'href' ? 'https://arxiv.org/html/2409.15634v2' : (k === 'id' ? 'latexml-download-link' : '') }]
    } : null
  };
  const absNoHtml = {
    querySelectorAll: sel => sel === 'meta' ? [{ getAttribute: k => k === 'name' ? 'citation_title' : 'Paper Without HTML' }] : [],
    querySelector: sel => sel === '.full-text' ? {
      querySelectorAll: () => [{ getAttribute: k => k === 'href' ? '/pdf/2611.37735' : '' }]
    } : null
  };
  const metaWithHtml = core.parseArxivHtml('fixture', '2409.15634', () => absWithHtml);
  assert.equal(metaWithHtml.htmlAvailable, true);
  assert.equal(metaWithHtml.htmlUrl, 'https://arxiv.org/html/2409.15634v2');

  const metaNoHtml = core.parseArxivHtml('fixture', '2611.37735', () => absNoHtml);
  assert.equal(metaNoHtml.htmlAvailable, false);
  assert.equal(metaNoHtml.htmlUrl, '');

  const figureRequests = [];
  const skippedHtmlCandidates = await core.fetchFigures(
    metaNoHtml,
    async url => {
      figureRequests.push(url);
      return { status: 200, arrayBuffer: tarGz.buffer.slice(tarGz.byteOffset, tarGz.byteOffset + tarGz.byteLength) };
    },
    () => ({ querySelectorAll: () => [] })
  );
  assert.deepEqual(figureRequests, ['https://arxiv.org/src/2611.37735']);
  assert.equal(core.automaticFigure(skippedHtmlCandidates)?.number, '2');

  let enrichCalls = 0;
  const nonArxivMeta = { title: 'Unmatched Paper', authors: ['Alice'], candidates: [] };
  await core.enrichFromArxiv(nonArxivMeta, async () => { enrichCalls++; return { text: '<feed></feed>' }; }, () => ({ getElementsByTagName: () => [] }));
  await core.enrichFromArxiv(nonArxivMeta, async () => { enrichCalls++; return { text: '<feed></feed>' }; }, () => ({ getElementsByTagName: () => [] }));
  assert.equal(enrichCalls, 1);

  const { Element } = require('./dom.cjs');
  const prevLoad2 = Module._load;
  const prevDoc2 = global.document;
  const prevDomParser = global.DOMParser;
  let modalInstance;
  let inFlight = 0;
  let maxInFlight = 0;
  const resolvers = {};
  const waitForGate = name => new Promise(resolve => {
    inFlight++;
    maxInFlight = Math.max(maxInFlight, inFlight);
    resolvers[name] = value => { inFlight--; resolve(value); };
  });

  Module._load = function(name, ...args) {
    if (name === 'obsidian') {
      return {
        Plugin: class { async loadData() { return null; } addSettingTab() {} addCommand() {} addRibbonIcon() {} },
        addIcon: () => {},
        setIcon: () => {},
        PluginSettingTab: class {},
        Setting: class {},
        Notice: class {},
        normalizePath: p => p,
        Modal: class {
          constructor(app) { this.app = app; this.contentEl = new Element(); this.modalEl = new Element(); modalInstance = this; }
          open() { this.onOpen(); }
          close() { this.closed = true; }
        },
        requestUrl: async ({ url }) => {
          if (url === 'https://arxiv.org/abs/2611.37735') return { status: 200, text: 'abs-html' };
          if (url === 'https://arxiv.org/pdf/2611.37735') return await waitForGate('pdf');
          if (url === 'https://arxiv.org/src/2611.37735') return await waitForGate('src');
          if (url.includes('/chat/completions')) return await waitForGate('translate');
          throw new Error('Unexpected URL ' + url);
        },
        loadPdfJs: async () => ({
          getDocument: () => ({
            promise: Promise.resolve({
              numPages: 1,
              getPage: async () => ({
                getViewport: ({ scale }) => ({ width: 800 * scale, height: 200 * scale }),
                render: () => ({ promise: Promise.resolve() })
              }),
              destroy: async () => {}
            })
          })
        })
      };
    }
    return prevLoad2.call(this, name, ...args);
  };
  global.DOMParser = class {
    parseFromString() {
      return {
        querySelectorAll: sel => sel === 'meta' ? [
          { getAttribute: k => k === 'name' ? 'citation_title' : 'Concurrent Paper' },
          { getAttribute: k => k === 'name' ? 'citation_date' : '2026/11/27' },
          { getAttribute: k => k === 'name' ? 'description' : 'Sample abstract text.' }
        ] : [],
        querySelector: sel => sel === '.full-text' ? {
          querySelectorAll: () => [{ getAttribute: k => k === 'href' ? '/pdf/2611.37735' : '' }]
        } : null
      };
    }
  };
  global.document = {
    createElement: () => ({
      width: 0,
      height: 0,
      getContext: () => ({ fillStyle: '', fillRect: () => {} }),
      toBlob: cb => cb({ arrayBuffer: async () => pngBytes.buffer.slice(0) })
    })
  };
  delete require.cache[require.resolve('../main')];
  const ConcurrentPlugin = require('../main');
  Module._load = prevLoad2;

  try {
    const plugin = new ConcurrentPlugin();
    plugin.settings = {
      papersFolder: '论文笔记',
      defaultDepth: '粗读',
      translationEnabled: true,
      activeProvider: 'custom',
      providers: [{ id: 'custom', name: 'Custom', baseUrl: 'https://api.example.com/v1', keyUrl: 'https://api.example.com/v1', model: 'test-model' }],
      templatePaths: []
    };
    plugin.importing = new Set();
    plugin.translating = new Set();
    plugin.noteLocks = new Map();
    plugin.fetchingPdf = new Set();
    plugin.fetchingFigure = new Set();
    let openedPath = '';
    const vaultFiles = new Map();
    const noteFm = {};
    let noteText = '';
    plugin.app = {
      secretStorage: { getSecret: () => 'fake-key' },
      metadataCache: { getFileCache: () => null },
      workspace: { getLeaf: () => ({ openFile: async f => { openedPath = f.path; } }) },
      vault: {
        getMarkdownFiles: () => [],
        getAbstractFileByPath: p => vaultFiles.get(p),
        createFolder: async p => vaultFiles.set(p, { path: p }),
        create: async (p, content) => {
          noteText = content;
          const file = { path: p, basename: 'Concurrent Paper', parent: { path: p.slice(0, p.lastIndexOf('/')) } };
          vaultFiles.set(p, file);
          return file;
        },
        createBinary: async (p, bytes) => vaultFiles.set(p, { bytes }),
        read: async () => noteText,
        process: async (_, fn) => {
          await new Promise(r => setTimeout(r, 5));
          noteText = fn(noteText);
        }
      },
      fileManager: {
        processFrontMatter: async (_, fn) => {
          await new Promise(r => setTimeout(r, 5));
          fn(noteFm);
        }
      }
    };
    plugin.addCommand = ({ id, callback }) => { if (id === 'import-paper') plugin.openImport = callback; };
    plugin.addRibbonIcon = () => {};
    plugin.addSettingTab = () => {};
    plugin.loadData = async () => ({
      papersFolder: '论文笔记',
      defaultDepth: '粗读',
      translationEnabled: true,
      activeProvider: 'custom',
      providers: [{ id: 'custom', name: 'Custom', baseUrl: 'https://api.example.com/v1', keyUrl: 'https://api.example.com/v1', model: 'test-model' }],
      templatePaths: []
    });
    await plugin.onload();
    plugin.openImport();
    modalInstance.source.value = 'https://arxiv.org/abs/2611.37735';
    await modalInstance.run();

    // Modal must open the note and close immediately before slow PDF/src/translation finish!
    assert.equal(openedPath, '论文笔记/2026-Concurrent Paper/Concurrent Paper.md');
    assert.equal(modalInstance.closed, true);

    // Wait a tick so all 3 parallel tasks reach their network gates concurrently.
    for (let i = 0; i < 10 && (!resolvers.pdf || !resolvers.src || !resolvers.translate); i++) {
      await new Promise(r => setTimeout(r, 5));
    }
    assert.equal(maxInFlight, 3);

    const fakePdf = new TextEncoder().encode('%PDF-1.7\ncontent').buffer;
    resolvers.pdf({ status: 200, arrayBuffer: fakePdf });
    resolvers.translate({ status: 200, json: { choices: [{ message: { content: '中文译文内容。' } }] } });
    resolvers.src({ status: 200, arrayBuffer: tarGz.buffer.slice(tarGz.byteOffset, tarGz.byteOffset + tarGz.byteLength) });

    const enrichResult = await plugin.lastEnrichment;
    assert.equal(enrichResult.pdfSaved, true);
    assert.equal(enrichResult.figureSaved, true);
    assert.equal(enrichResult.translationResult?.ok, true);
    assert(noteText.includes('[打开本地 PDF](<paper.pdf>)'));
    assert(noteText.includes('> 中文译文内容。'));
    assert(noteText.includes('<!-- paper-main-figure:start -->'));
    assert.equal(noteFm['PDF状态'], '已下载');
    assert.equal(noteFm.cover, '[[论文笔记/2026-Concurrent Paper/images/main-figure-fig2.png]]');
    console.log('PASS: htmlAvailable skips 404, enrichFromArxiv deduplicates, import opens immediately and enriches in parallel safely.');
  } finally {
    global.document = prevDoc2;
    global.DOMParser = prevDomParser;
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
