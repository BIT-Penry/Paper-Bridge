// Sidebar cards of local PDFs: the collapsed card shows only its category and passage.
// The note, tags and actions appear when the card is opened, selected or matched by a search.
function pbIcon(doc, paths, cls) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = doc.createElementNS(ns, 'svg');
  svg.setAttribute('class', 'svg-icon ' + cls);
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  for (const d of paths) {
    const path = doc.createElementNS(ns, 'path');
    path.setAttribute('d', d);
    svg.appendChild(path);
  }
  return svg;
}
const PB_ICON_NOTE = ['M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z', 'M13 8H7', 'M17 12H7'];
const PB_ICON_CHEVRON = ['m6 9 6 6 6-6'];
const PB_ICON_EXPAND_ALL = ['m7 15 5 5 5-5', 'm7 9 5-5 5 5'];
const PB_ICON_COLLAPSE_ALL = ['m7 20 5-5 5 5', 'm7 4 5 5 5-5'];

function pbNoteSize(text) {
  const source = String(text || '');
  const cjk = (source.match(/[\u3400-\u9fff\uf900-\ufaff]/g) || []).length;
  const words = (source.replace(/[\u3400-\u9fff\uf900-\ufaff]/g, ' ').match(/[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g) || []).length;
  return cjk + words;
}

function pbQueryTerms(query) {
  return String(query || '')
    .replace(/tag:"[^"]*"/gi, ' ')
    .replace(/tag:\S+/gi, ' ')
    .replace(/["']/g, ' ')
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
}

function pbCardOpen(state) {
  const { manual, collapsed, all, selected, hit } = state || {};
  return collapsed ? false : !!(all || manual || selected || hit);
}

function pbMarkTerms(root, terms) {
  const registry = globalThis.CSS?.highlights;
  if (!registry || typeof globalThis.Highlight !== 'function' || !terms.length) return false;
  let highlight = registry.get('pb-ink-search');
  if (!highlight) {
    highlight = new globalThis.Highlight();
    registry.set('pb-ink-search', highlight);
  }
  for (const range of Array.from(highlight)) {
    if (!range.startContainer?.isConnected) highlight.delete(range);
  }
  const doc = root.ownerDocument;
  const walker = doc.createTreeWalker(root, 4);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.textContent.toLowerCase();
    for (const term of terms) {
      for (let at = text.indexOf(term); at >= 0; at = text.indexOf(term, at + term.length)) {
        const range = doc.createRange();
        range.setStart(node, at);
        range.setEnd(node, at + term.length);
        highlight.add(range);
      }
    }
  }
  return true;
}

function pbClearMarks() {
  globalThis.CSS?.highlights?.get('pb-ink-search')?.clear();
}

function pbCardPreview(card, label, view, owner) {
  const quote = card.querySelector(':scope > .annotator-card-quote');
  const comment = card.querySelector(':scope > .annotator-card-comment');
  if (!quote && !comment) return;
  const doc = card.ownerDocument;
  const id = card.dataset.annotationId;
  const expanded = view.pdfExpandedCards ??= new Set();
  const collapsed = view.pdfCollapsedCards ??= new Set();
  card.classList.add('pb-ink-card');
  card.classList.toggle('pb-has-quote', !!quote);

  const heading = doc.createElement('div');
  heading.className = 'pb-ink-heading';
  const name = doc.createElement('span');
  name.className = 'pb-ink-label';
  name.textContent = label;
  const meta = doc.createElement('span');
  meta.className = 'pb-ink-meta';
  heading.append(name, meta);
  const size = comment ? pbNoteSize(comment.textContent) : 0;
  if (quote && comment && size > 0) {
    const badge = doc.createElement('span');
    badge.className = 'pb-ink-note';
    badge.setAttribute('role', 'img');
    badge.setAttribute('aria-label', '有笔记，约 ' + size + ' 字');
    badge.title = '有笔记，约 ' + size + ' 字';
    badge.append(pbIcon(doc, PB_ICON_NOTE, 'pb-ink-note-icon'), doc.createTextNode(size + ' 字'));
    meta.append(badge);
  }
  const toggle = doc.createElement('button');
  toggle.type = 'button';
  toggle.className = 'clickable-icon pb-ink-toggle';
  toggle.dataset.annotatorFocus = JSON.stringify([id, 'preview']);
  toggle.append(pbIcon(doc, PB_ICON_CHEVRON, 'pb-ink-chevron'));
  meta.append(toggle);
  card.prepend(heading);

  const terms = pbQueryTerms(view.query);
  if (!terms.length) pbClearMarks();
  const hit = !!(comment && terms.length && terms.some(term => comment.textContent.toLowerCase().includes(term)));
  if (hit) pbMarkTerms(comment, terms);

  const hasHidden = () => {
    if (quote && comment) return true;
    if (card.querySelector(':scope > .annotator-card-tags')) return true;
    const visible = quote || comment;
    return !!visible && visible.scrollHeight > visible.clientHeight + 1;
  };
  function update() {
    const open = pbCardOpen({
      manual: expanded.has(id),
      collapsed: collapsed.has(id),
      all: !!view.pdfExpandAll,
      selected: card.classList.contains('is-selected'),
      hit
    });
    if (card.classList.contains('pb-ink-open') !== open) card.classList.toggle('pb-ink-open', open);
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? '收起批注' : '展开批注');
    toggle.hidden = !open && !hasHidden();
  }
  toggle.onclick = event => {
    event.stopPropagation();
    const open = card.classList.contains('pb-ink-open');
    if (open) {
      expanded.delete(id);
      collapsed.add(id);
    } else {
      collapsed.delete(id);
      expanded.add(id);
    }
    update();
  };
  heading.onclick = event => {
    if (event.target.closest?.('button,a')) return;
    if (toggle.hidden) return;
    event.stopPropagation();
    toggle.click();
  };

  const win = doc.defaultView;
  const resize = new win.ResizeObserver(update);
  for (const part of [quote, comment]) if (part) resize.observe(part);
  const mutate = new win.MutationObserver(update);
  mutate.observe(card, { attributes: true, attributeFilter: ['class'], childList: true });
  owner.register(() => {
    resize.disconnect();
    mutate.disconnect();
  });
  update();
}

function pbCardStatus(card, statusEl, text) {
  const meta = card.querySelector(':scope > .pb-ink-heading > .pb-ink-meta');
  const icon = statusEl.querySelector('.annotator-status-icon');
  if (!meta || !icon) return;
  icon.classList.add('pb-ink-status');
  icon.setAttribute('role', 'img');
  icon.setAttribute('aria-label', text);
  icon.setAttribute('data-tooltip-position', 'top');
  meta.insertBefore(icon, meta.querySelector('.pb-ink-toggle'));
  statusEl.remove();
}

function pbExpandAllButton(parent, view, isLive) {
  const all = !!view.pdfExpandAll;
  const button = parent.createEl('button', {
    cls: 'clickable-icon pb-expand-all',
    attr: { type: 'button', 'aria-pressed': String(all), 'aria-label': all ? '全部折叠' : '全部展开' }
  });
  button.append(pbIcon(button.ownerDocument, all ? PB_ICON_COLLAPSE_ALL : PB_ICON_EXPAND_ALL, 'pb-expand-all-icon'));
  button.dataset.annotatorFocus = JSON.stringify(['', 'expand-all']);
  button.onclick = () => {
    if (!isLive(button)) return;
    view.pdfExpandAll = !view.pdfExpandAll;
    view.pdfExpandedCards?.clear();
    view.pdfCollapsedCards?.clear();
    view.show();
  };
  return button;
}
