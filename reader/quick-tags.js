// Keep style tags in the stored list, out of the suggestions.
function pbReadTags(value) {
  return [...new Set(value.split(',').map(tag=>tag.trim()).filter(Boolean))];
}

function pbTagPicker(parent, input, suggestions, limit, change) {
  const common=['仿真实验','真机实验','消融实验','对比实验','待验证','疑问','可复现'];
  const key=tag=>tag.replace(/^#/,'');
  const others=suggestions.filter(tag=>!No(tag) && !common.includes(key(tag)));
  const panel=parent.createDiv({cls:'annotator-tag-suggestions pb-tag-picker'});
  const fixed=panel.createDiv({cls:'pb-common-tags',attr:{role:'group','aria-label':'常用标签'}});
  const recent=panel.createDiv({cls:'pb-recent-tags',attr:{role:'group','aria-label':'推荐标签'}});

  // The sidebar and phone sheet keep their full list. Only the floating editor folds suggestions.
  let more;
  if (parent.matches?.('.annotator-floating-composer:not(.is-sheet)')) {
    input.title=input.placeholder;
    input.placeholder='添加标签';
    if (others.length) {
      recent.hidden=true;
      more=input.parentElement.createEl('button',{cls:'pb-tag-more',text:'推荐标签',
        attr:{type:'button','aria-expanded':'false'}});
      more.onpointerdown=event=>event.preventDefault();
      more.onclick=()=>{
        recent.hidden=!recent.hidden;
        more.setAttribute('aria-expanded',String(!recent.hidden));
        panel.scrollTop=recent.hidden?0:fixed.offsetHeight;
      };
    }
  }

  function button(group,tag) {
    const el=group.createEl('button',{cls:'annotator-tag',text:tag,attr:{type:'button','aria-label':tag}});
    el.dataset.annotatorFocus=JSON.stringify(['editor','tag:'+tag]);
    el.onpointerdown=event=>event.preventDefault();
    el.onclick=()=>{
      const tags=pbReadTags(input.value);
      const rest=tags.filter(item=>key(item)!==key(tag));
      if (rest.length===tags.length) rest.push(tag);
      input.value=rest.join(', ');
      input.oninput();
    };
    return el;
  }

  const buttons=common.map(tag=>button(fixed,tag));
  function refresh() {
    const selected=new Set(pbReadTags(input.value).map(key));
    buttons.forEach((el,i)=>el.setAttribute('aria-pressed',String(selected.has(common[i]))));
    recent.empty();
    if (more) more.hidden=others.every(tag=>selected.has(key(tag)));
    for (const tag of others.filter(item=>!selected.has(key(item))).slice(0,limit)) button(recent,tag);
  }
  input.oninput=()=>{change(input.value);refresh();};
  refresh();
}
