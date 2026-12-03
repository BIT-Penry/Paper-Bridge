'use strict';
const assert = require('node:assert/strict');
const Module = require('node:module');
const core = require('../src/core');

// 1. OpenAlex inverted-index reconstruction & enrichFromOpenAlex deduplication
assert.equal(
  core.reconstructOpenAlexAbstract({
    We: [0], propose: [1], a: [2], robust: [3], 'framework.': [4], ignored: [-1, 6000]
  }),
  'We propose a robust framework.'
);
assert.equal(core.reconstructOpenAlexAbstract(null), '');

(async () => {
  let requests = 0;
  const fakeReq = async url => {
    requests++;
    if (url.includes('api.crossref.org')) {
      return {
        json: {
          message: {
            DOI: '10.1109/TAES.2026.3749551',
            title: ['Two-Stage Self-Supervised Learning'],
            author: [{ given: 'Haowen', family: 'Gao' }],
            'container-title': ['IEEE TAES'],
            published: { 'date-parts': [[2026, 1]] },
            URL: 'https://ieeexplore.ieee.org/document/11770356/'
          }
        }
      };
    }
    if (url.includes('api.openalex.org')) {
      return {
        json: {
          id: 'https://openalex.org/W7225097051',
          abstract_inverted_index: {
            Ensuring: [0], safe: [1], flight: [2], for: [3], 'vision-based': [4], aerial: [5], 'vehicles.': [6]
          },
          best_oa_location: { pdf_url: 'https://example.org/open-copy.pdf' },
          locations: [{ pdf_url: 'javascript:alert(1)' }, { pdf_url: 'https://example.org/open-copy.pdf' }]
        }
      };
    }
    throw new Error('Unexpected URL: ' + url);
  };
  const parseDoc = str => ({ body: { textContent: str }, querySelectorAll: () => [] });
  const meta = await core.fetchMetadata(core.parseInput('10.1109/TAES.2026.3749551'), fakeReq, parseDoc);
  assert.equal(meta.abstract, 'Ensuring safe flight for vision-based aerial vehicles.');
  assert.equal(meta.abstractSource, 'https://openalex.org/W7225097051');
  assert.equal(meta._openAlexEnriched, true);
  assert.equal(requests, 2);

  // Calling openPdfCandidates should not hit OpenAlex a second time, and should sanitize URLs
  const pdfs = await core.openPdfCandidates(meta, async url => {
    if (url.includes('api.openalex.org')) throw new Error('Should not re-query OpenAlex');
    throw new Error('skip');
  }, parseDoc);
  assert(pdfs.some(c => c.url === 'https://example.org/open-copy.pdf'));
  assert(!pdfs.some(c => String(c.url).startsWith('javascript:')));

  // OpenAlex network failure should be swallowed cleanly
  const failMeta = { doi: '10.1000/fail', candidates: [] };
  await core.enrichFromOpenAlex(failMeta, async () => { throw new Error('503'); });
  assert.equal(failMeta._openAlexEnriched, true);
  assert.equal(failMeta.abstract, undefined);

  // 2. Two-column IEEE PDF abstract extraction
  const page1 = {
    page: 1,
    width: 612,
    height: 792,
    items: [
      { str: 'Two-Stage Learning for Autonomous Flight', x: 90, y: 730, w: 420, h: 16 },
      { str: 'Abstract—Ensuring reliable trajectory genera-', x: 42, y: 610, w: 230, h: 9 },
      { str: 'tion in cluttered environments remains challenging', x: 42, y: 598, w: 230, h: 9 },
      { str: 'for vision-based quadrotors due to onboard limits.', x: 42, y: 586, w: 230, h: 9 },
      { str: 'Index Terms—Autonomous aerial vehicles, deep', x: 42, y: 568, w: 220, h: 9 },
      { str: 'I. INTRODUCTION', x: 320, y: 610, w: 120, h: 9 },
      { str: 'Recent advances in agile drone flight...', x: 320, y: 598, w: 220, h: 9 }
    ]
  };
  const pdfAbstract = core.extractAbstractFromPdfLines([page1]);
  assert.equal(
    pdfAbstract,
    'Ensuring reliable trajectory generation in cluttered environments remains challenging for vision-based quadrotors due to onboard limits.'
  );
  assert.equal(core.extractAbstractFromPdfLines([{ page: 1, width: 612, height: 792, items: [{ str: 'Abstract—Too short.', x: 42, y: 600, w: 100, h: 9 }] }]), '');

  // 3. Multi-page PDF figure caption detection & scoring
  const pages = [
    {
      page: 1,
      width: 612,
      height: 792,
      items: [
        { str: 'Introduction paragraph explaining the setting in detail here.', x: 320, y: 690, w: 240, h: 9 },
        { str: 'Fig. 1. System architecture overview of the', x: 48, y: 420, w: 500, h: 9 },
        { str: 'proposed two-stage vision-based planning pipeline.', x: 48, y: 408, w: 280, h: 9 }
      ]
    },
    {
      page: 4,
      width: 612,
      height: 792,
      items: [
        { str: 'Ablation section comparing latency and errors across seeds.', x: 320, y: 710, w: 240, h: 9 },
        { str: 'Fig. 3. Ablation comparison on cluttered maps.', x: 320, y: 420, w: 220, h: 9 }
      ]
    }
  ];
  const captions = core.findPdfFigureCaptions(pages, 'Two-Stage Learning');
  assert.equal(captions.length, 2);
  assert.equal(captions[0].number, '1');
  assert.equal(captions[0].page, 1);
  assert(captions[0].score > captions[1].score);
  assert(captions[0].defaultRect.x >= 0 && captions[0].defaultRect.x <= 1);
  assert(captions[0].defaultRect.y >= 0 && captions[0].defaultRect.y <= 1);
  assert(captions[0].defaultRect.w > 0.5 && captions[0].defaultRect.h >= 0.14);

  // 3b. extractPaperTextForOverview & insertAiOverview ordering/sanitization tests
  const bodyPara = 'Vision-based agile flight uses onboard depth perception and flow matching. '.repeat(25);
  const overviewExtracted = core.extractPaperTextForOverview([
    {
      page: 1,
      width: 612,
      height: 792,
      items: [
        { str: 'I. INTRODUCTION', x: 50, y: 740, w: 120, h: 10 },
        { str: bodyPara.slice(0, 900), x: 50, y: 710, w: 500, h: 10 },
        { str: bodyPara.slice(900), x: 50, y: 690, w: 500, h: 10 }
      ]
    },
    {
      page: 2,
      width: 612,
      height: 792,
      items: [
        { str: 'V. DEPLOYMENT', x: 50, y: 740, w: 120, h: 10 },
        { str: 'Deployed on Jetson Orin NX at 100 Hz with PX4 flight controller achieving 10 m/s peak speed.', x: 50, y: 710, w: 500, h: 10 },
        { str: 'References', x: 50, y: 680, w: 80, h: 10 },
        { str: '[1] Author A, 2024.', x: 50, y: 660, w: 140, h: 10 }
      ]
    }
  ], 500);
  assert(overviewExtracted.includes('I. INTRODUCTION'));
  assert(overviewExtracted.includes('Jetson Orin NX'));
  assert(!overviewExtracted.includes('[1] Author A, 2024'));
  assert(overviewExtracted.includes('[... 中间部分已省略 ...]'));
  assert.equal(core.extractPaperTextForOverview([{ page: 1, width: 612, height: 792, items: [{ str: 'Too short body text.', x: 50, y: 700, w: 200, h: 10 }] }]), '');

  // insertAiOverview after figure vs before figure -> figure always ends up above overview
  const baseWithFig = '---\n类型: "论文笔记"\n---\n\n# Demo\n\n## 原文摘要\n\nBody abstract.\n\n<!-- paper-main-figure:start -->\n![[fig.png]]\n\nCaption\n\n[原文图示来源](<https://example.com>)\n<!-- paper-main-figure:end -->\n\n## 研究问题与贡献\n\n';
  const withOvAfterFig = core.insertAiOverview(baseWithFig, '# Injected Heading\n第一段：研究出发点与系统架构。\n\n<!-- evil -->第二段：Jetson Orin NX 实机部署 100 Hz。', 'kimi-k2.5');
  assert(withOvAfterFig.indexOf('<!-- paper-main-figure:end -->') < withOvAfterFig.indexOf('<!-- paper-ai-overview:start -->'));
  assert(withOvAfterFig.indexOf('<!-- paper-ai-overview:end -->') < withOvAfterFig.indexOf('## 研究问题与贡献'));
  assert(!withOvAfterFig.includes('# Injected Heading'));
  assert(!withOvAfterFig.includes('<!-- evil -->'));
  assert(withOvAfterFig.includes('Injected Heading'));
  assert.equal(core.insertAiOverview(withOvAfterFig, 'Second attempt', 'm2'), withOvAfterFig);

  const baseNoFig = '---\n类型: "论文笔记"\n---\n\n# Demo\n\n## 原文摘要\n\nBody abstract.\n\n## 研究问题与贡献\n\n';
  const ovFirst = core.insertAiOverview(baseNoFig, '第一段架构。\n\n第二段实验。', 'deepseek-chat');
  const figSecond = core.insertMainFigure(ovFirst, 'img.png', { caption: 'Fig. 1', pageUrl: 'https://example.com' });
  assert(figSecond.indexOf('<!-- paper-main-figure:end -->') < figSecond.indexOf('<!-- paper-ai-overview:start -->'));

  // 4. End-to-end attachLocal (with missing abstract backfill + translation) & saveMainFigureData + generateAiOverview
  const makeNode = (tag = 'div', opts = {}) => {
    const node = {
      tagName: tag.toUpperCase(),
      children: [],
      style: {},
      classList: new Set(String(opts.cls || '').split(/\s+/).filter(Boolean)),
      attrs: { ...(opts.type ? { type: opts.type } : {}), ...(opts.attr || {}) },
      textContent: opts.text || '',
      value: '',
      checked: false,
      disabled: false,
      hidden: false,
      addClass: (...cls) => cls.forEach(c => node.classList.add(c)),
      removeClass: (...cls) => cls.forEach(c => node.classList.remove(c)),
      setAttr: (k, v) => { node.attrs[k] = v; },
      createDiv: o => { const c = makeNode('div', o); node.children.push(c); return c; },
      createSpan: o => { const c = makeNode('span', o); node.children.push(c); return c; },
      createEl: (t, o) => { const c = makeNode(t, o); node.children.push(c); return c; },
      click: () => node.onclick?.()
    };
    return node;
  };

  let openedAttachModal = null;
  const previousLoad = Module._load;
  Module._load = function (name, ...args) {
    if (name === 'obsidian') {
      return {
        Plugin: class {},
        Modal: class {
          constructor() {
            this.modalEl = makeNode('div');
            this.contentEl = makeNode('div');
            openedAttachModal = this;
          }
          open() {}
          close() { this.closed = true; }
        },
        Notice: class {},
        setIcon: () => {},
        addIcon: () => {},
        PluginSettingTab: class {},
        Setting: class {},
        normalizePath: p => p.replace(/\/+/g, '/'),
        loadPdfJs: async () => ({
          Util: { transform: (_, m) => m },
          getDocument: ({ data }) => {
            // Simulate PDF.js Web Worker ownership transfer detaching the passed ArrayBuffer.
            if (data?.buffer instanceof ArrayBuffer) {
              structuredClone(data, { transfer: [data.buffer] });
            }
            return {
              promise: Promise.resolve({
                numPages: 1,
                getPage: async () => ({
                  getViewport: () => ({ width: 612, height: 792, transform: [1, 0, 0, -1, 0, 792] }),
                  getTextContent: async () => ({
                    items: [
                      ...page1.items,
                      { str: 'II. METHODOLOGY AND SYSTEM ARCHITECTURE ' + 'We formulate the end-to-end planner using Bernstein trajectories and optical flow. '.repeat(6), x: 42, y: 480, w: 230, h: 9 },
                      { str: 'V. EXPERIMENTS Deployed on Jetson Orin NX with PX4 achieving 100 Hz control rate.', x: 320, y: 420, w: 230, h: 9 }
                    ].map(it => ({
                      str: it.str,
                      width: it.w,
                      height: it.h,
                      transform: [1, 0, 0, it.h, it.x, 792 - it.y]
                    }))
                  }),
                  render: () => ({ promise: Promise.resolve() })
                }),
                destroy: async () => {}
              })
            };
          }
        }),
        requestUrl: async opts => {
          const url = String(opts.url || '');
          if (url.includes('api.openalex.org')) {
            if (url.includes('10.1109%2Fopen.1')) {
              return { status: 200, json: { authorships: [{ institutions: [{ display_name: 'Stanford University' }] }] } };
            }
            return { status: 404, json: {} };
          }
          if (url.includes('api.crossref.org')) {
            if (url.includes('10.1109%2Fcross.2')) {
              return {
                status: 200,
                json: {
                  message: {
                    DOI: '10.1109/cross.2',
                    title: ['Crossref Only Paper'],
                    author: [{ given: 'Alice', family: 'Smith', affiliation: [{ name: 'Cornell University' }] }],
                    URL: 'https://doi.org/10.1109/cross.2'
                  }
                }
              };
            }
            return { status: 404, json: {} };
          }
          const parsed = JSON.parse(opts.body || '{}');
          const sys = parsed.messages?.[0]?.content || '';
          const reply = sys.includes('论文概述')
            ? '第一段：针对传统规划依赖局部建图的问题，本文提出端到端流匹配规划架构。\n\n第二段：实机部署于 Jetson Orin NX 并接入 PX4，达到 100 Hz 控制频率。'
            : sys.includes('科研元数据提取器')
              ? '["National University of Defense Technology", "Nanjing University of Aeronautics and Astronautics"]'
              : '本文提出了一种安全的无人机轨迹生成方法。';
          return { status: 200, json: { choices: [{ message: { content: reply } }] } };
        }
      };
    }
    return previousLoad.call(this, name, ...args);
  };
  const PaperBridge = require('../main');
  Module._load = previousLoad;

  const plugin = new PaperBridge();
  plugin.settings = {
    papersFolder: '论文笔记',
    translationEnabled: true,
    overviewEnabled: false,
    activeProvider: 'custom',
    providers: [{ id: 'custom', name: 'Custom', baseUrl: 'https://api.example.com/v1', keyUrl: 'https://api.example.com/v1', model: 'm1' }]
  };
  const note = {
    path: '论文笔记/2026-TAES/TAES.md',
    basename: 'TAES',
    parent: { path: '论文笔记/2026-TAES' }
  };
  const fm = {
    '类型': '论文笔记',
    '标题': 'Two-Stage Learning',
    '原文链接': 'https://ieeexplore.ieee.org/document/11770356/',
    '导入日期': '2026-12-03',
    'PDF状态': '待补充',
    cover: ''
  };
  let noteText = core.buildNote({
    title: 'Two-Stage Learning',
    authors: ['Haowen Gao'],
    published: '2026',
    doi: '10.1109/TAES.2026.3749551',
    venue: 'IEEE TAES',
    url: 'https://ieeexplore.ieee.org/document/11770356/',
    abstract: ''
  }, null, note.parent.path, '2026-12-03');
  const files = new Map();
  plugin.app = {
    secretStorage: { getSecret: () => 'sk-test' },
    metadataCache: { getFileCache: () => ({ frontmatter: fm }) },
    vault: {
      read: async () => noteText,
      readBinary: async f => files.get(f?.path || f)?.bytes,
      getAbstractFileByPath: p => files.get(p),
      createFolder: async p => files.set(p, { path: p }),
      createBinary: async (p, bytes) => files.set(p, { path: p, extension: p.split('.').pop(), bytes }),
      process: async (_, fn) => { noteText = fn(noteText); }
    },
    fileManager: { processFrontMatter: async (_, fn) => fn(fm) }
  };

  // Interactive overview without local PDF must refuse cleanly instead of hallucinating from abstract.
  await assert.rejects(() => plugin.generateAiOverview(note, { interactive: true }), /尚未找到本地 PDF/);
  assert.equal(await plugin.generateAiOverview(note, { interactive: false }), false);

  plugin.attachLocal(note);
  const findAll = (n, pred, acc = []) => {
    if (pred(n)) acc.push(n);
    for (const c of n.children || []) findAll(c, pred, acc);
    return acc;
  };
  const picker = findAll(openedAttachModal.contentEl, n => n.tagName === 'INPUT' && n.attrs.accept)[0];
  const checkbox = findAll(openedAttachModal.contentEl, n => n.tagName === 'INPUT' && n.attrs.type === 'checkbox')[0];
  const saveBtn = findAll(openedAttachModal.contentEl, n => n.tagName === 'BUTTON' && n.textContent === '保存并补全')[0];
  checkbox.checked = false; // skip UI canvas cropper in Node mock; test saveMainFigureData directly below
  const fakePdfBytes = new TextEncoder().encode('%PDF-1.7\nbody').buffer;
  picker.files = [{ name: 'taes.pdf', size: fakePdfBytes.byteLength, arrayBuffer: async () => fakePdfBytes }];
  picker.onchange();
  await saveBtn.onclick();
  // Wait microtask for background translateAbstract promise
  await new Promise(r => setTimeout(r, 20));

  assert(files.has('论文笔记/2026-TAES/paper.pdf'));
  assert.equal(fm['PDF状态'], '已下载');
  assert.equal(fm['本地PDF'], '[[论文笔记/2026-TAES/paper.pdf]]');
  assert(noteText.includes('[打开本地 PDF](<paper.pdf>)'));
  assert(noteText.includes('Ensuring reliable trajectory generation'));
  assert(noteText.includes('> 本文提出了一种安全的无人机轨迹生成方法。'));

  // Test saveMainFigureData with localSource citation
  const fakePng = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0]).buffer;
  const savedFig = await plugin.saveMainFigureData(note, fakePng, {
    number: '1',
    caption: 'Fig. 1: System architecture overview.',
    page: 2,
    localSource: 'paper.pdf'
  }, { interactive: true });
  assert.equal(savedFig, true);
  assert.equal(fm.cover, '[[论文笔记/2026-TAES/images/main-figure-fig1.png]]');
  assert(noteText.includes('[原文图示来源：本地 PDF 第 2 页](<paper.pdf#page=2>)'));

  // Test interactive generateAiOverview once local PDF and main figure are present, then re-read raw buffer to verify no detachment
  assert.equal(await plugin.generateAiOverview(note, { interactive: true }), true);
  assert.equal(fakePdfBytes.byteLength > 0, true);
  assert.equal(await plugin.generateAiOverview(note, { pdfBytes: fakePdfBytes, interactive: false }), true);
  assert(noteText.includes('<!-- paper-ai-overview:start -->'));
  assert(noteText.includes('Jetson Orin NX'));
  assert(noteText.includes('AI 全文概述（m1，基于 PDF 正文生成）'));
  assert(noteText.indexOf('<!-- paper-main-figure:end -->') < noteText.indexOf('<!-- paper-ai-overview:start -->'));

  // Test interactive openPdfFigureCropper + save button even when PDF.js detaches transferred buffers on every getDocument call
  const prevDoc = global.document;
  global.document = {
    createElement: tag => {
      if (tag === 'canvas') {
        return {
          width: 0,
          height: 0,
          getContext: () => ({ fillStyle: '', fillRect: () => {}, drawImage: () => {} }),
          toBlob: cb => cb({ arrayBuffer: async () => fakePng })
        };
      }
      return makeNode(tag);
    }
  };
  try {
    fm.cover = '';
    noteText = noteText.replace(/<!-- paper-main-figure:start -->[\s\S]*?<!-- paper-main-figure:end -->\s*/g, '');
    const cropPromise = plugin.openPdfFigureCropper(note, fakePdfBytes, null, fm, { path: '论文笔记/2026-TAES/paper.pdf' });
    await new Promise(r => setTimeout(r, 20));
    const cropSaveBtn = findAll(openedAttachModal.contentEl, n => n.tagName === 'BUTTON' && n.textContent === '裁切并设为方法主图')[0];
    assert(cropSaveBtn);
    await cropSaveBtn.onclick();
    assert.equal(await cropPromise, true);
    assert(fm.cover.includes('main-figure'));
  } finally {
    global.document = prevDoc;
  }

  assert(fm['工作单位']?.includes('National University of Defense Technology'));

  // 5. Affiliation normalization, multi-source structured extraction, and Page-1 AI fallback
  assert.deepEqual(
    core.normalizeAffiliations([
      '1. Carnegie Mellon University, email@cmu.edu',
      'carnegie mellon university',
      '* ETH Zurich https://ethz.ch;',
      '1. 3M Company',
      'NONE',
      'N/A',
      '无',
      '未知',
      '42'
    ]),
    ['Carnegie Mellon University', 'ETH Zurich', '3M Company']
  );

  // fromCrossref + enrichFromOpenAlex upgrades verbose strings & supports arXiv IDs
  const crMeta = core.fromCrossref({
    DOI: '10.1109/LRA.2025.3546069',
    title: ['NavRL'],
    author: [{ given: 'Zhefan', family: 'Xu', affiliation: [{ name: 'Department of Mechanical Engineering, Carnegie Mellon University, Pittsburgh, PA, USA' }] }],
    'container-title': ['IEEE RA-L'],
    published: { 'date-parts': [[2025]] },
    URL: 'https://ieeexplore.ieee.org/document/10800001/'
  }, parseDoc);
  assert.deepEqual(crMeta.affiliations, ['Department of Mechanical Engineering, Carnegie Mellon University, Pittsburgh, PA, USA']);
  assert.equal(crMeta._affiliationsSource, 'crossref');
  await core.enrichFromOpenAlex(crMeta, async url => {
    assert(url.includes('10.1109%2Flra.2025.3546069'));
    return {
      json: {
        authorships: [{ institutions: [{ display_name: 'Carnegie Mellon University' }] }]
      }
    };
  });
  assert.deepEqual(crMeta.affiliations, ['Carnegie Mellon University']);
  assert.equal(crMeta._affiliationsSource, 'openalex-institutions');

  const arxivOaMeta = { arxiv: '2608.00635', candidates: [] };
  await core.enrichFromOpenAlex(arxivOaMeta, async url => {
    assert(url.includes('10.48550%2Farxiv.2608.00635'));
    return {
      json: {
        authorships: [
          { institutions: [{ display_name: 'Beijing Institute of Technology' }] },
          { institutions: [{ display_name: 'University of Hong Kong' }] }
        ]
      }
    };
  });
  assert.deepEqual(arxivOaMeta.affiliations, ['Beijing Institute of Technology', 'University of Hong Kong']);

  // parseArxivHtmlAffiliations
  const htmlAffs = core.parseArxivHtmlAffiliations('fixture', () => ({
    querySelectorAll: sel => sel.includes('ltx_role_affiliation')
      ? [{ textContent: '1 Peking University\n2 Tsinghua University foo@tsinghua.edu.cn' }]
      : []
  }));
  assert.deepEqual(htmlAffs, ['Peking University', 'Tsinghua University']);

  // extractFirstPageHeaderText captures top header, tall IEEE footnotes, and Acknowledgments while stripping watermarks & References
  const affPage1 = {
    page: 1,
    width: 612,
    height: 792,
    items: [
      { str: 'Agile Quadrotor Control', x: 100, y: 740, w: 300, h: 16 },
      { str: 'Fanxing Li, Danping Zou', x: 120, y: 710, w: 260, h: 10 },
      { str: 'Shanghai Jiao Tong University', x: 110, y: 695, w: 280, h: 10 },
      { str: 'Abstract—This paper investigates world models.', x: 42, y: 610, w: 230, h: 9 },
      { str: 'I. INTRODUCTION Main body discussion here should not be included.', x: 42, y: 500, w: 230, h: 9 },
      { str: 'Haowen Gao and Chang Wang are with National University of Defense Technology.', x: 42, y: 280, w: 230, h: 8 },
      { str: 'The authors are with the School of Sensing, SJTU.', x: 42, y: 70, w: 230, h: 8 },
      { str: 'Authorized licensed use limited to: BEIJING INSTITUTE OF TECHNOLOGY. Downloaded on Nov 11, 2026 from IEEE Xplore.', x: 42, y: 20, w: 520, h: 6 }
    ]
  };
  const affPage8 = {
    page: 8,
    width: 612,
    height: 792,
    items: [
      { str: 'ACKNOWLEDGMENTS', x: 42, y: 700, w: 120, h: 10 },
      { str: 'The authors thank collaborators at ETH Zurich.', x: 42, y: 684, w: 230, h: 9 },
      { str: 'REFERENCES', x: 42, y: 600, w: 100, h: 10 },
      { str: '[1] Unrelated Reference University.', x: 42, y: 584, w: 220, h: 9 }
    ]
  };
  const headerSlice = core.extractFirstPageHeaderText([affPage1, affPage8]);
  assert(headerSlice.includes('Shanghai Jiao Tong University'));
  assert(headerSlice.includes('National University of Defense Technology'));
  assert(headerSlice.includes('School of Sensing, SJTU'));
  assert(headerSlice.includes('ETH Zurich'));
  assert(!headerSlice.includes('Authorized licensed use limited to'));
  assert(!headerSlice.includes('BEIJING INSTITUTE OF TECHNOLOGY'));
  assert(!headerSlice.includes('Main body discussion'));
  assert(!headerSlice.includes('Unrelated Reference University'));

  // parseAiAffiliations
  assert.deepEqual(core.parseAiAffiliations('```json\n["Shanghai Jiao Tong University", "ETH Zurich"]\n```'), ['Shanghai Jiao Tong University', 'ETH Zurich']);
  assert.deepEqual(core.parseAiAffiliations('- Massachusetts Institute of Technology\n- Stanford University'), ['Massachusetts Institute of Technology', 'Stanford University']);
  assert.deepEqual(core.parseAiAffiliations('["NONE", "无"]'), []);

  // buildNote emits 工作单位 right below 作者
  const built = core.buildNote({
    title: 'Sample',
    authors: ['Alice', 'Bob'],
    affiliations: ['MIT', 'CMU'],
    published: '2026',
    url: 'https://example.org/sample',
    abstract: 'Abs.'
  }, null, '论文笔记/2026-Sample', '2026-12-03');
  const authorsIdx = built.indexOf('作者: ["Alice","Bob"]');
  const affIdx = built.indexOf('工作单位: ["MIT","CMU"]');
  assert(authorsIdx >= 0 && affIdx > authorsIdx);
  assert(affIdx < built.indexOf('年份: 2026'));

  // updateNoteAffiliations upgrades Crossref -> OpenAlex and protects manual edits; enrichImportedNote runs AI fallback only when enabled & structured is empty
  const upgradeFm = { '工作单位': ['Dept of Mech, Carnegie Mellon University'] };
  const upgradeNote = { path: '论文笔记/Upgrade.md', basename: 'Upgrade', parent: { path: '论文笔记' } };
  plugin.app.fileManager = { processFrontMatter: async (n, fn) => fn(n === upgradeNote ? upgradeFm : fm) };
  assert.equal(await plugin.updateNoteAffiliations(upgradeNote, ['Carnegie Mellon University'], { replaceValues: ['Dept of Mech, Carnegie Mellon University'] }), true);
  assert.deepEqual(upgradeFm['工作单位'], ['Carnegie Mellon University']);
  upgradeFm['工作单位'] = ['My Custom Lab'];
  assert.equal(await plugin.updateNoteAffiliations(upgradeNote, ['Carnegie Mellon University'], { replaceValues: ['Dept of Mech, Carnegie Mellon University'] }), false);
  assert.deepEqual(upgradeFm['工作单位'], ['My Custom Lab']);

  // AI fallback test when disabled vs enabled
  const prevTrans = plugin.settings.translationEnabled;
  const prevOver = plugin.settings.overviewEnabled;
  const emptyFm = { '工作单位': [] };
  const emptyNote = { path: '论文笔记/Empty.md', basename: 'Empty', parent: { path: '论文笔记' } };
  plugin.app.fileManager = { processFrontMatter: async (_, fn) => fn(emptyFm) };
  plugin.settings.translationEnabled = false;
  plugin.settings.overviewEnabled = false;
  assert.deepEqual(await plugin.backfillAffiliationsFromPdfAi(emptyNote, { title: 'Test' }, fakePdfBytes), []);
  assert.deepEqual(emptyFm['工作单位'], []);

  plugin.settings.translationEnabled = true;
  const aiExtracted = await plugin.backfillAffiliationsFromPdfAi(emptyNote, { title: 'Test' }, fakePdfBytes);
  assert.deepEqual(aiExtracted, ['National University of Defense Technology', 'Nanjing University of Aeronautics and Astronautics']);
  assert.deepEqual(emptyFm['工作单位'], ['National University of Defense Technology', 'Nanjing University of Aeronautics and Astronautics']);

  // 6. Batch affiliation scanning, per-note multi-stage resolution, and modal workflow
  const prevDomParser = global.DOMParser;
  global.DOMParser = class {
    parseFromString(str) {
      return { body: { textContent: str }, querySelectorAll: () => [] };
    }
  };
  try {
    const noteExisting = { path: '论文笔记/Done/Done.md', basename: 'Done', parent: { path: '论文笔记/Done' } };
    const noteOpenAlex = { path: '论文笔记/OpenAlex/OpenAlex.md', basename: 'OpenAlex', parent: { path: '论文笔记/OpenAlex' } };
    const noteCrossref = { path: '论文笔记/Crossref/Crossref.md', basename: 'Crossref', parent: { path: '论文笔记/Crossref' } };
    const notePdfAi = { path: '论文笔记/PdfAi/PdfAi.md', basename: 'PdfAi', parent: { path: '论文笔记/PdfAi' } };
    const noteOther = { path: '知识笔记/General.md', basename: 'General', parent: { path: '知识笔记' } };

    const batchFms = new Map([
      [noteExisting, { '类型': '论文笔记', '标题': 'Existing Paper', '工作单位': ['ETH Zurich'] }],
      [noteOpenAlex, { '类型': '论文笔记', '标题': 'OpenAlex Paper', DOI: '10.1109/open.1', '工作单位': [] }],
      [noteCrossref, { '类型': '论文笔记', '标题': 'Crossref Paper', DOI: '10.1109/cross.2', '工作单位': [] }],
      [notePdfAi, { '类型': '论文笔记', '标题': 'PDF AI Paper', '工作单位': [] }],
      [noteOther, { '类型': '知识笔记', '标题': 'Not A Paper' }]
    ]);
    const pdfAiFile = { path: '论文笔记/PdfAi/paper.pdf', extension: 'pdf', bytes: fakePdfBytes };
    files.set(pdfAiFile.path, pdfAiFile);

    plugin.app.vault.getMarkdownFiles = () => [noteExisting, noteOpenAlex, noteCrossref, notePdfAi, noteOther];
    plugin.app.metadataCache.getFileCache = f => ({ frontmatter: batchFms.get(f) });
    plugin.app.fileManager.processFrontMatter = async (n, fn) => fn(batchFms.get(n));

    const scan = plugin.findNotesMissingAffiliations();
    assert.equal(scan.total, 4);
    assert.deepEqual(scan.missing, [noteOpenAlex, noteCrossref, notePdfAi]);

    // When allowAi is false, PDF+AI note stays empty while structured OpenAlex/Crossref notes succeed
    const resNoAi = await plugin.backfillSingleNoteAffiliations(notePdfAi, { allowAi: false });
    assert.equal(resNoAi.status, 'empty');
    assert.deepEqual(batchFms.get(notePdfAi)['工作单位'], []);

    // Skipping existing filled note protects manual edits
    const resExisting = await plugin.backfillSingleNoteAffiliations(noteExisting, { allowAi: true });
    assert.equal(resExisting.status, 'skipped');
    assert.deepEqual(batchFms.get(noteExisting)['工作单位'], ['ETH Zurich']);

    // Full interactive batch modal run
    plugin.openBatchAffiliationsModal();
    const startBatchBtn = findAll(openedAttachModal.contentEl, n => n.tagName === 'BUTTON' && n.textContent === '开始批量补全')[0];
    assert(startBatchBtn);
    await startBatchBtn.onclick();
    await plugin.lastBatch;

    assert.deepEqual(batchFms.get(noteOpenAlex)['工作单位'], ['Stanford University']);
    assert.deepEqual(batchFms.get(noteCrossref)['工作单位'], ['Cornell University']);
    assert.deepEqual(batchFms.get(notePdfAi)['工作单位'], ['National University of Defense Technology', 'Nanjing University of Aeronautics and Astronautics']);
    assert.deepEqual(batchFms.get(noteExisting)['工作单位'], ['ETH Zurich']);
    assert.equal(plugin.batchingAffiliations, false);
    const logItems = findAll(openedAttachModal.contentEl, n => n.classList.has('pb-batch-log-item'));
    assert.equal(logItems.length, 3);
    assert.equal(startBatchBtn.textContent, '完成');
  } finally {
    global.DOMParser = prevDomParser;
  }

  plugin.settings.translationEnabled = prevTrans;
  plugin.settings.overviewEnabled = prevOver;

  console.log('PASS: OpenAlex fallback, PDF abstract extraction, figure caption scoring, attachLocal backfill, figure saving, AI overview, and detached-buffer safety.');
})().catch(err => { console.error(err); process.exitCode = 1; });
