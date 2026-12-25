/* Remarks. A reader marks words on a slide or in the document and writes what to say to the presenter.
   They stay in that reader's browser, and leave it only when the reader passes them on. */
let R=null;
if(!man.guide){
  // One press hands the remarks over: the share sheet where a phone has one, the clipboard everywhere else.
  const share=!!navigator.share&&matchMedia('(pointer:coarse)').matches;
  Object.assign(W, zh?{
    remarks:'批注',remark:'批注',askHint:'你想对演讲者说什么？',save:'完成',remove:'删除',cancel:'取消',copied:'已复制',
    hand:share?'分享全部批注':'复制全部批注',noRemarks:'在幻灯片或全文里选中文字，再点“批注”，或按 C 键。',
    kept:'批注只保存在这个浏览器里。你发出去之前，别人看不到。',unkept:'这个浏览器无法保存批注。离开前先发出去。',lost:'这段文字已被改动或删除。',
    after:(title,n)=>`《${title}》的批注 · 共 ${n} 条`,items:n=>n===1?'1 条批注':`${n} 条批注`,slideNo:n=>`幻灯片第 ${n} 页`
  }:{
    remarks:'Remarks',remark:'Remark',askHint:'What would you say to the presenter?',save:'Done',remove:'Delete',cancel:'Cancel',copied:'Copied',
    hand:share?'Share remarks':'Copy remarks',noRemarks:'Select any words on a slide or in the document and press Remark. With the keyboard, press C.',
    kept:'Remarks stay in this browser. Nobody receives them until you pass them on.',unkept:'This browser does not keep remarks. Pass them on before you leave.',lost:'These words are no longer there.',
    after:(title,n)=>`Remarks on ${title} · ${n===1?'1 remark':`${n} remarks`}`,items:n=>n===1?'1 remark':`${n} remarks`,slideNo:n=>`Slide ${n}`
  });
  const store='deck-remarks:'+man.name;
  let list=[],stored=true,draft=null,timer=0;
  try{list=JSON.parse(localStorage.getItem(store)||'[]')}catch{stored=false}
  // A remark belongs to one place, the document or one slide, and its words are found by where they stand in that place's text.
  const skip='[data-ui],.notes,svg,script,style';
  const slideAt=id=>slides.findIndex(s=>s.dataset.slideId===id);
  const rootOf=r=>r.scope==='doc'?doc:slides[slideAt(r.scope)];
  const scopeOf=node=>{
    const el=node.nodeType===1?node:node.parentElement;
    if(doc?.contains(el))return ['doc',doc];
    const s=el?.closest('.slide');return s&&stage.contains(s)?[s.dataset.slideId,s]:null;
  };
  const texts=root=>{
    const out=[],walk=document.createTreeWalker(root,NodeFilter.SHOW_TEXT,{acceptNode:t=>t.parentElement.closest(skip)?NodeFilter.FILTER_REJECT:NodeFilter.FILTER_ACCEPT});
    let t;while(t=walk.nextNode())out.push(t);return out;
  };
  const whole=root=>texts(root).map(t=>t.data).join('');
  const measure=(root,node,at)=>{
    const r=document.createRange();r.selectNodeContents(root);r.setEnd(node,at);
    const part=r.cloneContents();part.querySelectorAll(skip).forEach(x=>x.remove());return part.textContent.length;
  };
  const marks=id=>$$(`mark.note[data-r="${id}"]`);
  function notePaint(r){
    const root=rootOf(r);if(!root||r.loose)return;
    let sum=0;const parts=[];
    for(const t of texts(root)){
      const a=Math.max(r.start,sum),b=Math.min(r.end,sum+t.length);
      if(a<b&&t.data.slice(a-sum,b-sum).trim())parts.push([t,a-sum,b-sum]);
      sum+=t.length;if(sum>=r.end)break;
    }
    for(const [t,a,b] of parts){
      const range=document.createRange(),m=document.createElement('mark');range.setStart(t,a);range.setEnd(t,b);
      m.className='note';m.dataset.r=r.id;m.tabIndex=0;m.setAttribute('role','button');range.surroundContents(m);
    }
  }
  const unpaint=id=>marks(id).forEach(m=>{const p=m.parentNode;m.replaceWith(...m.childNodes);p.normalize()});
  const rank=r=>r.scope==='doc'?1e9:slideAt(r.scope);
  const order=()=>list.sort((a,b)=>rank(a)-rank(b)||a.start-b.start);
  const keep=()=>{order();try{localStorage.setItem(store,JSON.stringify(list))}catch{stored=false}count()};
  const count=()=>{
    const b=control('remarks');if(b)$('span',b).innerHTML=`<i>${W.remarks}</i>${list.length?`<b>${list.length}</b>`:''}`;
    if(!side.hidden&&tab==='contents'&&!query.trim())drawList();
  };
  const clip=(s,n)=>s.length>n?s.slice(0,n).trimEnd()+'…':s;
  const place=r=>{const i=slideAt(r.scope);return r.scope==='doc'?r.section||man.doc.title:i<0?'':`${W.slideNo(slideNo(i))} · ${title(slides[i])}`};

  const chip=document.createElement('button'),card=document.createElement('form');
  chip.id='remark-chip';chip.type='button';chip.hidden=true;chip.innerHTML=svg('remarks')+`<span>${W.remark}</span><kbd>C</kbd>`;
  card.id='remark-card';card.hidden=true;card.setAttribute('aria-label',W.remark);
  card.innerHTML=`<blockquote></blockquote><textarea rows="3" placeholder="${W.askHint}" aria-label="${W.remark}"></textarea>
<div class="acts"><button type="button" data-act="remove">${W.remove}</button><button type="submit">${W.save}</button></div>`;
  document.body.append(chip,card);
  // On paper the remarks close the handout, after the slides and the document.
  const paper=document.createElement('section');paper.id='print-remarks';document.body.append(paper);
  addEventListener('beforeprint',()=>{
    paper.innerHTML=view==='doc'&&list.length?`<h2>${W.remarks}</h2>`+list.map((r,i)=>`<div><p><b>${i+1}. ${esc(place(r))}</b></p><blockquote>${esc(r.quote.replace(/\s+/g,' '))}</blockquote><p>${esc(r.note)}</p></div>`).join(''):'';
  });
  const picked=()=>{
    const s=getSelection();
    if(view==='door'||presenting()||mode==='overview'||!s.rangeCount||s.isCollapsed||!s.toString().trim())return null;
    const range=s.getRangeAt(0);return scopeOf(range.commonAncestorContainer)?range:null;
  };
  function noteOffer(){
    const range=card.hidden&&picked(),rects=range?range.getClientRects():[],first=rects[0],end=rects[rects.length-1];
    if(!first){chip.hidden=true;return}
    chip.hidden=false;
    const touch=matchMedia('(pointer:coarse)').matches,w=chip.offsetWidth,h=chip.offsetHeight;
    let y=touch?end.bottom+12:first.top-h-10;if(y<8)y=end.bottom+10;
    chip.style.left=Math.max(8,Math.min(root.clientWidth-w-8,(touch?end.right:first.left+first.width/2)-w/2))+scrollX+'px';
    chip.style.top=Math.min(y,innerHeight-bar.offsetHeight-h-8)+scrollY+'px';
  }
  document.addEventListener('selectionchange',()=>{clearTimeout(timer);timer=setTimeout(noteOffer,160)});
  chip.addEventListener('pointerdown',e=>e.preventDefault());
  function noteStart(range){
    const found=scopeOf(range.commonAncestorContainer);if(!found)return;
    const [scope,root]=found,all=whole(root),at=range.getBoundingClientRect();
    let start=measure(root,range.startContainer,range.startOffset),end=Math.min(measure(root,range.endContainer,range.endOffset),start+2000);
    while(start<end&&/\s/.test(all[start]))start++;
    while(end>start&&/\s/.test(all[end-1]))end--;
    // Words inside a chart cannot be marked in place. The remark still names them.
    const loose=end<=start,quote=loose?range.toString().replace(/\s+/g,' ').trim():all.slice(start,end);
    if(!quote)return;
    const before=scope==='doc'?D.nodeAt(range.startContainer):null;
    const r={id:Date.now().toString(36)+Math.random().toString(36).slice(2,6),scope,start:loose?0:start,end:loose?0:end,quote,note:'',section:before?D.name.get(before):'',sid:scope==='doc'?before?.id||'':'slide:'+scope,at:new Date().toISOString(),fresh:true};
    if(loose)r.loose=true;
    getSelection().removeAllRanges();chip.hidden=true;notePaint(r);noteEdit(r,at);
  }
  chip.onclick=()=>{const range=picked();if(range)noteStart(range)};
  function noteEdit(r,near){
    draft=r;card.hidden=false;
    $('blockquote',card).textContent=clip(r.quote.replace(/\s+/g,' '),140);
    $('textarea',card).value=r.note;$('[data-act=remove]',card).textContent=r.fresh?W.cancel:W.remove;
    const m=marks(r.id).pop(),box=m?.getBoundingClientRect()||near;
    if(root.clientWidth>=620){
      const w=card.offsetWidth,h=card.offsetHeight,space=innerHeight-bar.offsetHeight;
      if(box?.width){
        const under=box.bottom+12+h<space;
        card.style.left=Math.max(12,Math.min(root.clientWidth-w-12,box.left))+scrollX+'px';
        card.style.top=(under?box.bottom+12:Math.max(12,box.top-h-12))+scrollY+'px';
      }else{card.style.left=(root.clientWidth-w)/2+scrollX+'px';card.style.top=Math.max(12,(space-h)/2)+scrollY+'px'}
    }else card.style.left=card.style.top='';
    marks(r.id).forEach(x=>x.classList.add('open'));
    $('textarea',card).focus({preventScroll:true});
  }
  const shown=()=>{if(!side.hidden&&tab==='remarks')panel('remarks')};
  // A remark is its words: a passage marked with nothing written is not a remark, so nothing is kept.
  function noteDone(saved){
    const r=draft;if(!r)return;
    marks(r.id).forEach(x=>x.classList.remove('open'));
    const words=$('textarea',card).value.trim();
    if(saved&&!words&&!r.fresh){noteDrop(r);return}
    if(saved&&words){r.note=words;if(r.fresh){delete r.fresh;list.push(r)}keep()}
    else if(r.fresh)unpaint(r.id);
    draft=null;card.hidden=true;shown();
  }
  function noteDrop(r){unpaint(r.id);list=list.filter(x=>x!==r);draft=null;card.hidden=true;keep();shown()}
  card.onsubmit=e=>{e.preventDefault();noteDone(true)};
  card.onclick=e=>{
    if(e.target.closest('[data-act=remove]'))draft.fresh?noteDone(false):noteDrop(draft);
  };
  // A press anywhere else keeps what was written: nothing typed is lost.
  addEventListener('pointerdown',e=>{if(!card.hidden&&!card.contains(e.target))noteDone(true)},true);
  const find=id=>list.find(r=>r.id===id);
  document.addEventListener('click',e=>{const m=e.target.closest?.('mark.note');if(m&&!presenting()&&getSelection().isCollapsed&&card.hidden&&find(m.dataset.r))noteEdit(find(m.dataset.r))});
  document.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.matches?.('mark.note')&&card.hidden&&find(e.target.dataset.r)){e.preventDefault();noteEdit(find(e.target.dataset.r))}});
  const letter=()=>`${W.after(man.doc?.title||man.name,list.length)}\n\n`+list.map((r,i)=>`${i+1}. ${place(r)}\n> ${r.quote.replace(/\s*\n\s*/g,' ')}\n${r.note}`.trimEnd()).join('\n\n')+'\n';
  async function noteHand(b){
    const text=letter();
    if(share){navigator.share({title:man.name,text}).catch(()=>{});return}
    try{await navigator.clipboard.writeText(text)}
    catch{const t=document.createElement('textarea');t.value=text;t.dataset.ui='';document.body.append(t);t.select();document.execCommand('copy');t.remove()}
    b.textContent=W.copied;setTimeout(()=>{if(b.isConnected)b.textContent=W.hand},1600);
  }
  function noteShow(b){
    b.classList.add('remarks');
    b.innerHTML=(list.length?list.map((r,i)=>`<button class="item" data-remark="${r.id}"><span>${i+1}</span><span><b>${esc(place(r))}</b><q>${esc(clip(r.quote.replace(/\s+/g,' '),110))}</q><em>${esc(r.note)}</em>${r.lost?`<small>${W.lost}</small>`:''}</span></button>`).join(''):`<p>${W.noRemarks}</p>`)
      +`<p class="kept">${stored?W.kept:W.unkept}</p>`;
    if(list.length){
      const acts=document.createElement('div');acts.className='stepside';
      acts.innerHTML=`<button data-do="handRemarks">${W.hand}</button>`;
      side.append(acts);
    }
  }
  // A remark in the list opens where it was made, in the other view when it stands there.
  function noteOpen(id){
    const r=find(id),i=r?slideAt(r.scope):-1;if(!r||r.lost)return;
    if(modal())close(false);
    if(r.scope==='doc'){if(view!=='doc')open('#/doc')}
    else if(view!=='deck'||i!==at){if(doc)open('#'+encodeURIComponent(r.scope));else show(i)}
    if(side.hidden&&!modal()&&root.clientWidth>=1000){side.hidden=false;fit();panel('remarks');remember()}
    marks(id)[0]?.scrollIntoView({block:'center'});if(card.hidden)noteEdit(r);
  }
  // Earlier remarks come back where they were made, or by their own words if the file was rebuilt.
  const read=new Map;
  for(const r of list){
    const root=rootOf(r);
    if(!root){r.lost=true;continue}
    if(r.loose){delete r.lost;continue}
    if(!read.has(root))read.set(root,whole(root));
    const all=read.get(root);
    if(all.slice(r.start,r.end)!==r.quote){const i=all.indexOf(r.quote);if(i<0){r.lost=true;continue}r.start=i;r.end=i+r.quote.length}
    delete r.lost;
  }
  // Painted from the end of each place backwards, so marking one passage never moves the position of another.
  for(const r of [...list].sort((a,b)=>b.start-a.start))if(!r.lost)notePaint(r);
  order();
  go.handRemarks=noteHand;
  count();
  R={show:noteShow,open:noteOpen,count,busy:()=>!card.hidden,cancel:()=>noteDone(false),save:()=>noteDone(true),leave:()=>{if(!card.hidden)noteDone(false);chip.hidden=true},
    size:()=>list.length,hand:()=>noteHand($('[data-do=handRemarks]',side)||document.createElement('button')),
    start:el=>{const m=$('mark.note',el);if(m&&find(m.dataset.r)){noteEdit(find(m.dataset.r));return}const r=document.createRange();r.selectNodeContents(el);noteStart(r)},
    fromSelection:()=>{const range=picked();if(range)noteStart(range);return !!range},
    tally:()=>{const m=new Map;for(const r of list)if(r.sid&&!r.lost)m.set(r.sid,(m.get(r.sid)||0)+1);return m}};
}
