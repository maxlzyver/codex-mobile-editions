'use strict';
const list = document.getElementById('messages'), latest = document.getElementById('latest');
const gap = () => document.documentElement.scrollHeight - scrollY - innerHeight;
const placeJump = () => { latest.hidden = gap() < Math.min(innerHeight / 2, 170); };
latest.onclick = () => scrollTo(0, document.body.scrollHeight);
addEventListener('scroll', placeJump, {passive:true});
let lastThread, follow = true;
addEventListener('scroll', () => { follow = gap() < 72; }, {passive:true});
addEventListener('resize', () => { if(follow) latest.click(); placeJump(); });
function el(tag, cls, value) {
  const n=document.createElement(tag); n.className=cls;
  if(value!==undefined)n.textContent=value;
  return n;
}
function command(kind, value) {
  location.href = 'reading://action/' + kind + '/' + encodeURIComponent(value);
}
function link(href, name) {
  if (!/^https?:\/\//i.test(href)) return el('code','path',name);
  const a=el('a','',name);
  a.href=href;
  return a;
}
function renderText(node, value) {
  if (window.CodexRich) CodexRich.render(node,value,{ link, mathOutput:'html' });
  else node.textContent=value;
}
function article(item, mine) {
  const msg=el('article','message '+(mine?'user':'assistant'));
  const body=el('div','message-body'), content=el('div','message-content');
  const text=String(item.text || item.output || item.command || '');
  if (text) {
    if (item.role==='tool') body.append(el('pre','',text));
    else {
      renderText(content, mine ? text : CodexRich.publicText(text));
      body.append(content);
    }
  }
  for(const file of item.attachments || []) {
    if(!/^[a-f0-9]{32}$/.test(file.id))continue;
    const btn=el('button','download','↓  '+(file.name||'附件'));
    btn.onclick=()=>command('file',file.id);
    body.append(btn);
  }
  msg.append(body);
  return msg;
}
window.readMessages = (thread, items, approvals, jump, note) => {
  const reset = lastThread !== thread, oldY = scrollY, end = reset || jump || gap() < 72;
  const expanded = new Set(reset?[]:Array.from(list.querySelectorAll('details[open]'), item=>item.dataset.key));
  lastThread=thread;
  const next=document.createDocumentFragment();
  let group=null;
  for (const item of items) {
    if (/reasoning/i.test(item.type || '') || item.role==='reasoning' || item.phase==='analysis') continue;
    const mine=item.role==='user';
    if (item.role==='tool' || (!mine && item.phase==='commentary')) {
      const key=String(item.turnId || '');
      if(!group || group.turn!==key) {
        const details=el('details','process-disclosure'), body=el('div','process-content');
        const summary=el('summary','process-summary');
        summary.append(el('span','process-summary-title','执行过程'));
        details.dataset.key=String(item.id || key);
        details.open=expanded.has(details.dataset.key);
        group={turn:key,items:[]};
        const records=group.items;
        const expand=()=>{ if(details.open&&!body.firstChild) for(const record of records) body.append(article(record,false)); };
        details.ontoggle=expand;
        details.append(summary,body); next.append(details);
        if(details.open) queueMicrotask(expand);
      }
      group.items.push(item);
    } else {
      group=null;
      next.append(article(item,mine));
    }
  }
  for(const approval of approvals) {
    const card=el('section','approval');
    card.append(el('strong','',approval.title||'等待审批'),el('p','',approval.allowed?'任务等待你的决定。':'请在电脑端处理此请求。'));
    if (approval.allowed) for(const [kind,label] of [['decline','拒绝'],['accept','批准']]) {
      const btn=el('button','',label);
      btn.onclick=()=>command(kind,approval.id);
      card.append(btn);
    }
    next.append(card);
  }
  if (!next.firstChild) next.append(el('p','muted',note||'这段聊天暂无消息。'));
  list.replaceChildren(next);
  requestAnimationFrame(()=>{scrollTo(0,end?document.body.scrollHeight:oldY);placeJump();});
};
