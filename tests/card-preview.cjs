'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');

const { pbNoteSize, pbQueryTerms, pbCardOpen } = vm.runInNewContext(
  read('reader/card-preview.js') + ';({pbNoteSize,pbQueryTerms,pbCardOpen})', {}
);

assert.equal(pbNoteSize('将人类存在下的操作分为四种'), 13);
assert.equal(pbNoteSize('没有将最新的 RUA 相关工作纳入考量'), 15);
assert.equal(pbNoteSize(''), 0);
assert.equal(pbNoteSize('Objects, layouts and instructions'), 4);
assert.deepEqual(Array.from(pbQueryTerms('tag:实验 Flow "Matching" tag:"真机 实验"')), ['flow', 'matching']);
assert.deepEqual(Array.from(pbQueryTerms('')), []);
assert.equal(pbCardOpen({}), false);
assert.equal(pbCardOpen({ selected: true }), true);
assert.equal(pbCardOpen({ hit: true }), true);
assert.equal(pbCardOpen({ all: true }), true);
assert.equal(pbCardOpen({ all: true, collapsed: true }), false);
assert.equal(pbCardOpen({ manual: true, collapsed: true }), false);
assert.equal(pbCardOpen({ manual: true }), true);

const bundle = read('main.js');
for (const marker of [
  'pbCardPreview(Ue,un(Ge(ne),h.inkLabels),this,f)',
  'pbCardStatus(Ue,wt,Ie)',
  'pbExpandAllButton(q,this,s)',
  'this.pdfCollapsedCards?.clear(),this.pdfExpandAll=!1',
  'function pbCardPreview('
]) assert(bundle.includes(marker), 'main.js is missing: ' + marker);
assert(!bundle.includes('pdfCardPreview(Ue,'), 'main.js still calls the old card preview');

const styles = read('styles.css');
assert(styles.includes('::highlight(pb-ink-search)'));
assert(styles.includes('.pb-ink-meta'));
assert(!styles.includes('-webkit-line-clamp:3; max-height:3lh'));

console.log('PASS: sidebar cards collapse to category and passage, note badge, status icon, search hits and expand-all.');
