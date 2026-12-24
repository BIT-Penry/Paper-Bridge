// Retain the reader's automatic positioning until the user actually moves this note.
function pbNotePosition(auto, point, height, win, paneTop) {
  if (!point) return auto;
  const gap = 10;
  const width = Math.min(point.width ?? auto.width, Math.max(1,win.innerWidth - 2*gap));
  const top = Math.max(gap, Math.min(44,paneTop,win.innerHeight-height-gap));
  return {
    left: Math.max(gap,Math.min(point.left,win.innerWidth-width-gap)),
    top: Math.max(top,Math.min(point.top,win.innerHeight-height-gap)),
    width, side:'manual'
  };
}

// Resize from the original rectangle, keeping the opposite edge fixed.
function pbNoteResize(box, edge, dx, dy, win, paneTop) {
  const next = {left:box.left, top:box.top};
  const gap = 10, minTop = Math.max(gap, Math.min(paneTop, 44));
  const minWidth = Math.min(320, box.width), minHeight = Math.min(250, box.height);
  if (edge.includes('w')) {
    next.left = Math.max(gap, Math.min(box.left + dx, box.right - minWidth));
    next.width = box.right - next.left;
  } else if (edge.includes('e')) {
    next.width = Math.min(win.innerWidth - gap - box.left, Math.max(minWidth, box.width + dx));
  }
  if (edge.includes('n')) {
    next.top = Math.max(minTop, Math.min(box.top + dy, box.bottom - minHeight));
    next.height = box.bottom - next.top;
  } else if (edge.includes('s')) {
    next.height = Math.min(win.innerHeight - gap - box.top, Math.max(minHeight, box.height + dy));
  }
  return next;
}

// Keep the initial side of a stationary passage while typing. The reader's
// normal layout can otherwise flip the entire card as one more line wraps.
function pbNoteAnchor(auto, side, anchor, pane, height) {
  if (!anchor || side===auto.side) return auto;
  if (side==='below' && auto.side==='above') {
    return {...auto,top:Math.max(pane.top+12,pane.bottom-12-height),side:'docked'};
  }
  if (side==='above' && auto.side==='below' && anchor.top-10-height>=pane.top+12) {
    return {...auto,top:anchor.top-10-height,side:'above'};
  }
  return auto;
}

// Scroll only the writing area. Scrolling the whole selection into view
// would also move the PDF in some layouts.
function pbNoteCaret(editor) {
  const doc = editor.ownerDocument;
  if (!editor.contains(doc.activeElement) || editor.scrollHeight<=editor.clientHeight) return;
  const selection = doc.getSelection();
  if (!selection?.isCollapsed || !selection.rangeCount || !editor.contains(selection.focusNode)) return;
  let caret = selection.getRangeAt(0).getBoundingClientRect();
  if (!caret.height) {
    const node = selection.focusNode;
    // Chromium can report an empty range on a line boundary. A wrapped
    // .cm-line may span many rows, so use the drawn caret when available.
    const line = (node.nodeType===1 ? node : node.parentElement)?.closest('.cm-line');
    caret = editor.querySelector('.cm-cursor')?.getBoundingClientRect();
    if (!caret?.height) caret = line?.getBoundingClientRect();
    if (caret && caret.height>editor.clientHeight && selection.focusOffset===0) {
      editor.scrollTop += caret.top-editor.getBoundingClientRect().top;
      return;
    }
  }
  if (!caret?.height) return;
  const bounds = editor.getBoundingClientRect();
  const pad = Math.min(8, Math.max(0,(bounds.height-caret.height)/2));
  if (caret.bottom>bounds.bottom-pad) editor.scrollTop += caret.bottom-bounds.bottom+pad;
  else if (caret.top<bounds.top+pad) editor.scrollTop += caret.top-bounds.top-pad;
}

function pbFloatingNote(root, save) {
  if (root.classList.contains('is-sheet')) return;
  const win = root.ownerDocument.defaultView;
  const head = root.querySelector('.annotator-floating-head');
  const actions = save.parentElement;
  const cancel = save.nextElementSibling;
  const mac = /Mac|iPhone|iPad/.test(win.navigator.platform);
  // Keep each shortcut next to its control instead of repeating the footer.
  actions.querySelector('.annotator-editor-hint')?.remove();
  save.title = mac ? '保存 (⌘ Enter)' : '保存 (Ctrl + Enter)';
  save.setAttribute('aria-keyshortcuts',mac?'Meta+Enter':'Control+Enter');
  save.createEl('span',{cls:'pb-note-key',text:mac?'⌘↵':'Ctrl ↵',attr:{'aria-hidden':'true'}});
  cancel.title = '取消 (Esc)';
  head.querySelector('.annotator-floating-close').title = '关闭并保留草稿 (Esc)';
  actions.insertBefore(cancel,save);
  const reset = actions.createEl('button',{cls:'pb-note-reset',text:'回到批注旁',attr:{type:'button'}});
  actions.prepend(reset);

  let drag = null, position = null, paneTop = 0;
  const editor = root.querySelector('.annotator-rich-editor');
  let followCaret = false, origin = null;
  const typing = ()=>{
    root.classList.remove('pb-note-compact');
    followCaret = true;
  };
  // Read the caret in the existing layout frame, after Markdown reflows.
  editor.addEventListener('input',typing,true);
  editor.addEventListener('keydown',e=>{
    if ((e.key==='Enter' && !e.ctrlKey && !e.metaKey) || e.key==='Backspace' || e.key==='Delete') typing();
    else if (/^(Arrow|Home|End|Page)/.test(e.key)) followCaret = true;
  },true);
  editor.addEventListener('compositionend',typing);
  editor.addEventListener('load',()=>{followCaret=true;},true);
  const canDrag = e=>!e.target.closest('button,input,a,[contenteditable="true"]');
  const restore = ()=>{
    position = null;
    origin = null;
    root.classList.remove('pb-note-sized','pb-note-compact');
    root.style.removeProperty('--pb-note-floor');
    followCaret = true;
    if (root.ownerDocument.activeElement === reset) save.focus({preventScroll:true});
  };
  reset.onpointerdown = e=>e.preventDefault();
  reset.onclick = restore;
  reset.title = '恢复默认大小和位置';
  head.title = '拖动可移动笔记，双击恢复默认大小和位置';
  head.querySelector('.annotator-editor-inks').title = ''; // Do not inherit the drag hint on color buttons.
  head.addEventListener('dblclick',e=>{ if (canDrag(e)) restore(); });
  function start(e, edge) {
    if (drag || !e.isPrimary || e.button !== 0 || !canDrag(e)) return;
    e.preventDefault(); // Preserve the editor's selection and focus.
    e.currentTarget.setPointerCapture(e.pointerId);
    drag = {id:e.pointerId, x:e.clientX, y:e.clientY, edge, box:root.getBoundingClientRect()};
  }
  head.addEventListener('pointerdown',e=>start(e, ''));
  for (const edge of ['n','s','w','e','nw','ne','sw','se']) {
    const handle = root.createEl('span',{cls:'pb-note-grip',attr:{
      'data-edge':edge, 'aria-hidden':'true', title:'拖动调整大小'
    }});
    handle.style.cursor = edge + '-resize';
    handle.addEventListener('pointerdown',e=>start(e, edge));
  }
  root.addEventListener('pointermove',e=>{
    if (!drag || drag.id!==e.pointerId) return;
    const dx=e.clientX-drag.x, dy=e.clientY-drag.y;
    const {edge,box} = drag;
    if (!drag.moved && Math.hypot(dx,dy)<3) return;
    drag.moved=true;
    if (!edge) {
      root.classList.add('pb-note-moving');
      position = {...position, left:box.left+dx, top:box.top+dy};
      return;
    }
    const next = pbNoteResize(box,edge,dx,dy,win,paneTop);
    position = {...position,...next};
    // A horizontal drag alone leaves the height free to follow the text.
    if (next.height != null) {
      root.classList.add('pb-note-sized');
      root.style.setProperty('--pb-note-floor',next.height + 'px');
      // A deliberate contraction can hide some lines until the next edit.
      root.classList.toggle('pb-note-compact',next.height<box.height);
    }
  });
  // Capture is released automatically on pointerup, pointercancel or removal.
  root.addEventListener('lostpointercapture',e=>{
    if (drag?.id!==e.pointerId) return;
    drag=null;
    root.classList.remove('pb-note-moving');
  });
  return (auto, pane, anchor)=>{
    paneTop = pane.top;
    if (followCaret) {
      followCaret = false;
      pbNoteCaret(editor);
    }
    if (position) return pbNotePosition(auto,position,root.offsetHeight,win,paneTop);
    if (!anchor || origin?.bottom!==anchor.bottom || origin?.top!==anchor.top) {
      origin = anchor && root.style.width ? {top:anchor.top,bottom:anchor.bottom,side:auto.side} : null;
    }
    return pbNoteAnchor(auto,origin?.side,anchor,pane,root.offsetHeight);
  };
}
