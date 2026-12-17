// Count each annotation once per tag. Counts reflect the other active filters.
function pbFilterTags(panel,state,all,candidates,redraw,owner,inCenter=false) {
  panel.empty();
  const tags=row=>new Set((row.tags||[]).filter(t=>t && !/^(underline|squiggly|strike-?out)$/i.test(t)));
  const counts=new Map();
  for (const row of all) for (const tag of tags(row)) counts.set(tag,0);
  const selected=state.selected;
  for (const tag of selected) if (!counts.has(tag)) selected.delete(tag);
  if (!counts.size) {
    if (all.length && !inCenter) panel.createSpan({cls:'pb-tags-empty',text:'标签筛选 · 在批注里添加标签后可用'});
    return candidates;
  }
  const visible=candidates.filter(row=>{
    const items=tags(row);
    for (const tag of selected) if (!items.has(tag)) return false;
    for (const tag of items) counts.set(tag,counts.get(tag)+1);
    return true;
  });
  const clip=panel.createDiv({cls:'pb-tags-clip'});
  const group=clip.createDiv({cls:'pb-tags-row',attr:{role:'group','aria-label':'标签筛选，同时匹配所选标签'}});
  function button(tag,count) {
    const index=group.children.length;
    const active=tag?selected.has(tag):!selected.size;
    const label=tag?'#'+tag:'全部标签';
    const b=group.createEl('button',{attr:{type:'button','aria-pressed':String(active),
      title:label+' · 同时匹配所选标签','aria-label':tag?label+'，'+count+' 条批注':label}});
    b.dataset.annotatorFocus=JSON.stringify(['','filter-tag',tag]);
    b.createSpan({text:label});
    if (tag) b.createSpan({cls:'pb-tags-count',text:String(count)});
    b.disabled=!!tag && !active && !count;
    b.onclick=()=>{
      state.scroll=tag?clip.scrollTop:0;
      if (!tag) selected.clear();
      else if (active) selected.delete(tag);
      else selected.add(tag);
      const focus=panel.ownerDocument?.activeElement===b;
      redraw();
      if (focus && panel.isConnected) panel.querySelectorAll('button')[index]?.focus({preventScroll:true});
    };
  }
  button('');
  for (const [tag,count] of counts) button(tag,count);

  // The width changes when a pane is resized or a hidden tab becomes visible.
  const Observer=panel.ownerDocument?.defaultView?.ResizeObserver;
  if (inCenter) {
    clip.scrollTop=state.scroll||0;
    clip.onscroll=()=>{state.scroll=clip.scrollTop;};
  } else if (Observer) {
    const more=panel.createEl('button',{cls:'pb-tags-more',attr:{type:'button'}});
    more.dataset.annotatorFocus=JSON.stringify(['','filter-more']);
    function layout() {
      const expanded=!!state.expanded;
      more.hidden=group.offsetHeight<=52;
      more.setText(expanded?'收起标签':selected.size?'展开标签（已选 '+selected.size+'）':'展开标签');
      more.setAttribute('aria-expanded',String(expanded));
      clip.classList.toggle('is-collapsed',!expanded);
      if (!expanded) clip.scrollTop=0;
      for (const b of group.children) b.inert=!expanded && b.offsetTop>=52;
    }
    more.onclick=()=>{state.expanded=!state.expanded;layout();};
    const observer=new Observer(layout);
    observer.observe(group);
    owner.register(()=>observer.disconnect());
    layout();
    if (state.expanded) clip.scrollTop=state.scroll||0;
  }
  return visible;
}
