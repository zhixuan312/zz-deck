/* Two ways in. When the file carries a document, a page before the cover offers it and the slides.
   The document view has three places: the whole document as a tree (#map, left), its text (#doc), and what belongs to
   the section being read (#side, right). */
let view='deck',docY=0,entered=false,door=null,D=null,fitTables=()=>{};
// The document keeps its panel as the reader last had it. The slides always open alone: the slide is the point.
const pref={doc:null};
function remember(){if(view==='doc'&&root.clientWidth>=1000)pref.doc={open:!side.hidden,tab}}
const slideHash=()=>'#'+encodeURIComponent(slides[at].dataset.slideId);
function doorLuminance(hex){
  const m=/^#([0-9a-f]{6})/i.exec(hex||'');
  if(!m)return 0;
  const c=[0,2,4].map(i=>parseInt(m[1].slice(i,i+2),16)/255).map(v=>v<=.03928?v/12.92:((v+.055)/1.055)**2.4);
  return .2126*c[0]+.7152*c[1]+.0722*c[2];
}
function doorGroundHex(el){
  const raw=(getComputedStyle(document.documentElement).getPropertyValue('--door-ground')||'').trim();
  const m=/^#([0-9a-f]{6})/i.exec(raw);
  if(m)return '#'+m[1];
  const bg=getComputedStyle(el).backgroundColor;
  const r=/rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/.exec(bg);
  return r?'#'+[r[1],r[2],r[3]].map(n=>(+n).toString(16).padStart(2,'0')).join(''):null;
}
function doorLogoSrc(img){
  return new Promise(res=>{
    const src=img.currentSrc||img.src;
    if(!src)return res(null);
    if(img.complete&&img.naturalWidth)return res(img);
    const im=new Image();
    im.onload=()=>res(im);im.onerror=()=>res(null);im.src=src;
  });
}
let doorDirectLogos=null;
// A variant their own file places directly on a frame kind's ground holds on that ground, whatever slides a deck holds.
function doorLogoDirect(key,ground){
  const goal=String(ground||'').toLowerCase();if(!goal)return false;
  if(doorDirectLogos===null){
    try{const el=document.getElementById('zz-template-logos');doorDirectLogos=el?(JSON.parse(el.textContent||'{}').direct||{}):{}}catch{doorDirectLogos={}}
  }
  if(key)return (doorDirectLogos[key]||[]).includes(goal);
  return ['light','dark'].some(k=>(doorDirectLogos[k]||[]).includes(goal));
}
function doorLogoScore(img,ground){
  if(!img||!ground)return Promise.resolve(null);
  return doorLogoSrc(img).then(loaded=>{
    if(!loaded)return null;
    try{
      let w=loaded.naturalWidth||300,h=loaded.naturalHeight||150;
      const max=4000000, scale=Math.min(1,Math.sqrt(max/(w*h)));
      w=Math.max(1,Math.round(w*scale));h=Math.max(1,Math.round(h*scale));
      const cv=document.createElement('canvas');cv.width=w;cv.height=h;
      const cx=cv.getContext('2d',{willReadFrequently:true});if(!cx)return null;
      cx.drawImage(loaded,0,0,w,h);
      const px=cx.getImageData(0,0,w,h).data,gl=doorLuminance(ground);
      const solid=(x,y)=>x>=0&&y>=0&&x<w&&y<h&&px[(y*w+x)*4+3]>=128;
      const f=v=>v<=.03928?v/12.92:((v+.055)/1.055)**2.4;
      let min=Infinity,count=0;
      for(let y=0;y<h;y++)for(let x=0;x<w;x++){
        if(!solid(x,y))continue;
        if(x>0&&y>0&&x<w-1&&y<h-1&&solid(x-1,y)&&solid(x+1,y)&&solid(x,y-1)&&solid(x,y+1))continue;
        const i=(y*w+x)*4;
        const l=.2126*f(px[i]/255)+.7152*f(px[i+1]/255)+.0722*f(px[i+2]/255);
        const c=(Math.max(l,gl)+.05)/(Math.min(l,gl)+.05);
        if(c<min)min=c;count++;
      }
      return count?min:null;
    }catch{return null}
  });
}
function dressDoorLogo(sign,door,ground){
  const lw=$('.tpl-sign-light',sign),dw=$('.tpl-sign-dark',sign);
  const li=lw?$('img',lw):null,di=dw?$('img',dw):null,single=(!lw&&!dw)?$('img',sign):null;
  const plateGround=(()=>{const raw=(getComputedStyle(document.documentElement).getPropertyValue('--door-plate-ground')||'').trim();const m=/^#([0-9a-f]{6})/i.exec(raw);return m?'#'+m[1]:ground})();
  if(single){
    if(doorLogoDirect(null,ground))return;
    doorLogoScore(single,ground).then(score=>{if(score===null||score<1.25)sign.classList.add('plate')});
    return;
  }
  if(!li&&!di)return;
  const lDirect=doorLogoDirect('light',ground),dDirect=doorLogoDirect('dark',ground);
  const lPlateDirect=doorLogoDirect('light',plateGround),dPlateDirect=doorLogoDirect('dark',plateGround);
  Promise.all([doorLogoScore(li,ground),doorLogoScore(di,ground),doorLogoScore(li,plateGround),doorLogoScore(di,plateGround)]).then(([ls,ds,lps,dps])=>{
    const lHolds=lDirect||(ls!==null&&ls>=1.25),dHolds=dDirect||(ds!==null&&ds>=1.25);
    let dark;
    if(lHolds||dHolds){
      dark=doorLuminance(ground)<.3;
      if(dark){if(!dHolds&&lHolds)dark=false}
      else{if(!lHolds&&dHolds)dark=true}
      sign.classList.remove('plate');
    }else{
      sign.classList.add('plate');
      const lPlateHolds=lPlateDirect||(lps!==null&&lps>=1.25),dPlateHolds=dPlateDirect||(dps!==null&&dps>=1.25);
      if(lPlateHolds&&!dPlateHolds)dark=false;
      else if(dPlateHolds&&!lPlateHolds)dark=true;
      else if(lPlateHolds&&dPlateHolds)dark=(dps??0)>(lps??0);
      else dark=(dps??-1)>(lps??-1);
    }
    door.classList.toggle('on-dark',dark);
  });
}
const sheet=document.createElement('style');document.head.append(sheet);
if(doc){
  root.classList.add('has-doc');
  Object.assign(W, zh?{
    doc:'全文',deck:'幻灯片',home:'回到首页',docKind:'全文',prevDoc:'上一节',nextDoc:'下一节',
    openDeck:'看幻灯片',openDoc:'读全文',two:'可以看幻灯片，也可以读全文。',
    factSlides:'幻灯片',factSections:'章节',factTime:'阅读时长',factAppendix:'附录',
    time:n=>n<60?`约 ${n} 分钟`:`约 ${Math.round(n/30)/2} 小时`,docFind:'搜索全文',docHint:'搜索全文',docEmpty:'没有找到。换一个词试试。',
    cite:a=>a.length>1?`幻灯片第 ${a.join('、')} 页`:`幻灯片第 ${a[0]} 页`,copy:'复制',
    left:n=>n<1?'还剩不到 1 分钟':n<60?`还剩 ${n} 分钟`:(m=>m?`还剩 ${Math.floor(n/60)} 小时 ${m} 分钟`:`还剩 ${Math.floor(n/60)} 小时`)(Math.floor(n%60/5)*5),readAll:'已读完',fold:n=>`${n} 个小节`
  }:{
    doc:'Document',deck:'Slides',home:'Back to the start',docKind:'Full document',prevDoc:'Previous',nextDoc:'Next',
    openDeck:'Open the slides',openDoc:'Read the document',two:'Watch the slides, or read it in full.',
    factSlides:'Slides',factSections:'Sections',factTime:'Reading',factAppendix:'Appendix',
    time:n=>n<60?`about ${n} min`:`about ${Math.round(n/30)/2} hr`,docFind:'Search the document',docHint:'Search the document',docEmpty:'Nothing found. Try another word.',
    cite:a=>`${a.length>1?'Slides':'Slide'} ${a.join(', ')}`,copy:'Copy',
    left:n=>n<1?'under a minute left':n<60?`${n} min left`:`${Math.floor(n/60)} hr ${Math.floor(n%60/5)*5} min left`.replace(' 0 min',''),readAll:'read to the end',fold:n=>`${n} parts`
  });
  const facts=rows=>rows.map(([k,v])=>`<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');
  const lv=h=>+h.tagName[1],heads=$$(':scope>:is(h1,h2,h3,h4)',doc);
  const level=[1,2,3,4].find(n=>heads.filter(h=>lv(h)===n).length>1)??(heads[0]?lv(heads[0]):1);
  const tops=heads.filter(h=>lv(h)===level),outline=heads.filter(h=>lv(h)>=level&&lv(h)<=level+2);
  const name=new Map(heads.map(h=>[h,h.textContent.trim()]));
  const docRef=h=>'#/doc/'+encodeURIComponent(h.id.slice(4));
  // The tree: a heading's level places it, and a lettered section (2a) stands under its number (2) when that came first.
  const numOf=h=>name.get(h).match(/^(\d+)([a-z])?[.)、:：]?(?=\s)/i),depth=new Map,trunkOf=new Map,topOf=new Map;
  {let trunk=null,under=false,last=null,top=null;
    for(const h of outline){
      if(lv(h)===level){
        const m=numOf(h);under=!!(m&&m[2]&&last===m[1]);top=h;
        if(!under){trunk=h;last=m&&!m[2]?m[1]:null}
        depth.set(h,under?1:0);
      }else depth.set(h,(under?1:0)+lv(h)-level);
      trunkOf.set(h,trunk);topOf.set(h,top);
    }}
  // The appendix is what the build marked: its first main heading and all after it. It is looked up, not read through,
  // so the sections, the time and the share read count the text before it.
  const appendix=doc.dataset.appendix?document.getElementById('doc-'+doc.dataset.appendix):null;
  const textTops=appendix&&tops.indexOf(appendix)>0?tops.indexOf(appendix):tops.length;
  const kidsOf=t=>outline.filter(h=>trunkOf.get(h)===t&&h!==t).length;
  // One card a section. What stands before the first section is the opening card.
  const cards=[document.createElement('section')];cards[0].className='sec intro';
  for(const node of [...doc.childNodes]){
    if(tops.includes(node)){const c=document.createElement('section');c.className='sec'+(depth.get(node)?' branch':'');cards.push(c)}
    cards.at(-1).append(node);
  }
  if(!cards[0].textContent.trim()&&!cards[0].children.length)cards.shift();
  doc.replaceChildren(...cards);
  const cardOf=h=>h.closest('.sec');
  /*FORMS*/
  dress();
  const words=t=>{const han=(t.match(/[\u3400-\u9fff]/g)||[]).length,latin=(t.replace(/[\u3400-\u9fff]/g,' ').match(/[A-Za-z0-9][\w'.-]*/g)||[]).length;return han/400+latin/230};
  // Two sums of words: the text a reader is asked to read, and the appendix after it.
  const cardWords=set=>set.reduce((a,c)=>a+words(c.textContent),0),firstCard=textTops<tops.length?cards.indexOf(cardOf(tops[textTops])):cards.length;
  const minutes=Math.max(1,Math.ceil(textTops<tops.length?cardWords(cards.slice(0,firstCard)):words(doc.textContent))),aside=textTops<tops.length?Math.max(1,Math.ceil(cardWords(cards.slice(firstCard)))):0,size=tops.map(h=>cardOf(h).textContent.length),mins=tops.map(h=>Math.max(1,Math.round(words(cardOf(h).textContent))));
  for(const t of $$('table',doc)){
    const rows=$$('tr',t);
    $$('th',t).forEach((th,j)=>{const n=Math.max(...rows.map(r=>r.cells[j]?.textContent.length||0));th.style.minWidth=n>400?'clamp(12em,42cqw,24em)':n>140?'clamp(9em,28cqw,16em)':n>48?'clamp(7em,18cqw,11em)':n>16?'clamp(4.5em,11cqw,7em)':'';th.dataset.minw=th.style.minWidth;if(!j&&n<=30)t.classList.add('keyed')});
  }
  // A table that is wider than its column wraps its heads and long words before it scrolls: if it fits after wrapping, it takes no scroll.
  fitTables=()=>{for(const t of $$('table',doc)){const box=t.closest('.doc-table');if(!box)continue;box.classList.remove('wrap');for(const th of $$('th',t))th.style.minWidth=th.dataset.minw||'';if(t.getBoundingClientRect().width>box.clientWidth+.5){box.classList.add('wrap');for(const th of $$('th',t))th.style.minWidth=''}}};
  fitTables();addEventListener('resize',fitTables);if(document.fonts?.ready)document.fonts.ready.then(fitTables);
  // Words like "section 6" open the section they name, when the document numbers its sections.
  const numbered=new Map;
  for(const h of outline){const m=name.get(h).match(/^(\d+[a-z]?)[.)、:：]?(?=\s)/i);if(m&&!numbered.has(m[1].toLowerCase()))numbered.set(m[1].toLowerCase(),h)}
  if(numbered.size>=3){
    const walk=document.createTreeWalker(doc,NodeFilter.SHOW_TEXT,{acceptNode:t=>t.parentElement.closest('a,code,pre,h1,h2,h3,h4,h5,h6,[data-ui]')?NodeFilter.FILTER_REJECT:NodeFilter.FILTER_ACCEPT});
    const found=[],ref=/(?:\bsections?\s+|§\s?)(\d+[a-z]?(?:(?:\s*,\s*|\s+and\s+|\s+or\s+|\s+to\s+)\d+[a-z]?)*)|第\s?(\d+[a-z]?)(?=\s?[节章])/gi;
    for(let t;t=walk.nextNode();)if(/section|§|第/i.test(t.data))found.push(t);
    for(const t of found){
      const spots=[];
      for(const m of t.data.matchAll(ref)){
        const nums=m[1]||m[2],from=m.index+m[0].length-nums.length;
        for(const n of nums.matchAll(/\d+[a-z]?/gi))if(numbered.has(n[0].toLowerCase()))spots.push([from+n.index,n[0]]);
      }
      for(const [i,n] of spots.reverse()){
        const tail=t.splitText(i),rest=tail.splitText(n.length),a=document.createElement('a');
        a.className='ref';a.href=docRef(numbered.get(n.toLowerCase()));tail.before(a);a.append(tail);void rest;
      }
    }
  }
  const cited=new Map;
  slides.forEach((s,i)=>$$('a[href^="#/doc/"]',s).forEach(a=>{
    const id='doc-'+decodeURIComponent(a.getAttribute('href').slice(6));
    if(!cited.has(id))cited.set(id,new Set);cited.get(id).add(i);
  }));
  for(const [id,set] of cited){
    const h=document.getElementById(id);
    if(!h)continue;
    const chip=document.createElement('span');chip.className='cite';
    chip.innerHTML=W.cite([...set].sort((a,b)=>a-b).map(i=>`<a href="#${encodeURIComponent(slides[i].dataset.slideId)}" title="${esc(title(slides[i])).replace(/"/g,'&quot;')}">${slideNo(i)}</a>`));
    h.append(chip);
  }
  tops.forEach((h,i)=>{const k=document.createElement('p');k.className='sec-kicker';k.dataset.ui='';k.textContent=W.time(mins[i]);h.before(k)});
  if(textTops<tops.length)cardOf(tops[textTops]).classList.add('apart');
  const apart=aside?[[W.factAppendix,W.time(aside)]]:[];
  // The document opens on one tile: what it is, its title, its first words, and its facts, each a name with its value.
  {const intro=cards.find(c=>c.matches('.intro')),tile=document.createElement('header'),say=document.createElement('div');
    tile.className='doc-tile';say.className='words';
    say.innerHTML=`<p class="doc-kicker" data-ui><b>${W.docKind}</b>${doc.dataset.file==='article.md'?'':`<span>${esc(doc.dataset.file)}</span>`}</p>`;
    const h=intro&&$(':scope>h1',intro);
    if(h)say.append(h);else say.insertAdjacentHTML('beforeend',`<p class="h" data-ui>${esc(doc.dataset.title||man.name)}</p>`);
    const meta=intro&&$(':scope>.doc-meta',intro),first=intro&&[...intro.children].find(el=>!el.matches('.doc-meta'));
    if(first?.matches('p')&&first.textContent.length<520){first.classList.add('lede');say.append(first)}
    if(meta)say.append(meta);
    tile.append(say);
    tile.insertAdjacentHTML('beforeend',`<dl class="facts" data-ui>${facts([[W.factSections,textTops],[W.factTime,W.time(minutes)],[W.factSlides,main],...apart])}</dl>`);
    doc.prepend(tile);
    if(intro&&!intro.children.length){intro.remove();cards.splice(cards.indexOf(intro),1)}
  }
  for(const el of $$('.cite',doc))el.dataset.ui='';
  // What can be found: every block of words, under the heading it stands below.
  const blocks=$$('.doc-tile .words>:is(h1,.lede)',doc).map(el=>[el,el.textContent.toLowerCase(),-1]);
  {let sec=-1;
    for(const card of cards)for(const el of card.children){
      if(outline.includes(el))sec=outline.indexOf(el);
      if(el.matches('.fig')){blocks.push([el,(el.getAttribute('aria-label')||'').toLowerCase(),sec]);continue}
      if(el.matches('[data-ui]'))continue;
      for(const part of el.matches('.doc-table')?$$('tr',el):el.matches('ul,ol')?[...el.children]:el.matches('.doc-code')?$$('pre',el):[el])blocks.push([part,part.textContent.toLowerCase(),sec]);
    }}
  // Plain words in a row are one run. A run of a line or two stays as it is; a longer one is set in columns, cut between blocks so no piece is taller than a screen.
  const heft=el=>el.textContent.length+(el.textContent.match(/[\u3400-\u9fff]/g)||[]).length;
  function runs(box){
    let run=null,held=0;
    for(const el of [...box.children]){
      if(!el.matches('p,ul:not(.form),ol:not(.form)')){run=null;continue}
      const n=heft(el);
      if(!run||held+n>2600){run=document.createElement('div');run.className='run';el.before(run);held=0}
      run.append(el);held+=n;
    }
    // One block heavier than a screen of columns stays in one column: nobody scrolls back up to read on.
    for(const r of $$(':scope>.run',box)){const n=heft(r);r.classList.toggle('two',n>230&&n<=2600)}
  }
  // A section is a row: its heading at the start, what it says beside it.
  for(const card of cards){
    if(card.matches('.intro'))continue;
    const head=document.createElement('header'),body=document.createElement('div'),h=[...card.children].find(el=>tops.includes(el));
    head.className='sec-head';body.className='sec-body';
    for(const el of [...card.children])(el===h||el.matches('.sec-kicker')?head:body).append(el);
    card.append(head,body);
    runs(body);
  }
  {const intro=cards.find(c=>c.matches('.intro'));if(intro)runs(intro)}
  // What the reader has read stays read, and the document opens again where it was left.
  const readKey='deck-read:'+man.name+':'+doc.dataset.file,seen=new Set;let lastSeen='';
  try{const o=JSON.parse(localStorage.getItem(readKey)||'{}');(o.seen||[]).forEach(x=>seen.add(x));lastSeen=o.last||''}catch{}
  const keepRead=()=>{try{localStorage.setItem(readKey,JSON.stringify({seen:[...seen],last:lastSeen}))}catch{}};

  // How far the reader is, and how long is left: the share of the words that have been on the screen.
  const readOut=document.createElement('span');readOut.className='read';$('.pager',bar).append(readOut);
  const text=textTops<tops.length?cards.slice(0,cards.indexOf(cardOf(tops[textTops]))):cards;
  const weight=text.map(c=>words(c.textContent)),total=weight.reduce((a,b)=>a+b,0)||1;
  const current=()=>{let k=-1;for(let i=0;i<tops.length;i++){if(cardOf(tops[i]).getBoundingClientRect().top<=150)k=i;else break}return k};
  const here=()=>{let k=-1;for(let i=0;i<outline.length;i++){if(outline[i].getBoundingClientRect().top<=150)k=i;else break}return k};
  const open=new Set;let shown=-2,shownTop=-2;
  const folds=outline.length>60;
  function docTrack(){
    const k=current(),now=here(),max=root.scrollHeight-innerHeight,count=$('#count');
    count.textContent=!tops.length?'1 / 1':k<textTops?`${Math.max(1,k+1)} / ${textTops}`:`A${k-textTops+1} / A${tops.length-textTops}`;
    count.setAttribute('aria-label',count.textContent);
    const edge=innerHeight-bar.offsetHeight,end=max<=0||scrollY>=max-2;
    const part=text.map(c=>{const r=c.getBoundingClientRect();return end||r.bottom<=edge?1:r.top>=edge?0:(edge-r.top)/r.height});
    const share=end?1:part.reduce((a,p,i)=>a+p*weight[i],0)/total,pct=Math.round(share*100);
    trail(weight,part);
    readOut.innerHTML=k>=textTops&&tops.length?`<b>${W.factAppendix}</b><span>${W.time(aside)}</span>`:`<b>${pct}%</b><span>${pct>=100?W.readAll:W.left(Math.ceil(total*(1-share)))}</span>`;
    control('prev').setAttribute('aria-disabled',scrollY<2);
    control('next').setAttribute('aria-disabled',k>=tops.length-1);
    document.title=(k>=0?name.get(tops[k])+' · ':'')+man.doc.title;
    // The address follows the reading, and is written only when it changes: a browser closes its print preview when the page it prints changes address.
    const to=k>=0?docRef(tops[k]):'#/doc';
    if(location.hash.startsWith('#/doc')&&decodeURIComponent(location.hash)!==decodeURIComponent(to))try{history.replaceState(null,'',to)}catch{}
    if(k>=0){
      const id=tops[k].id,end=cardOf(tops[k]).getBoundingClientRect().bottom<=innerHeight-bar.offsetHeight+8;
      if(lastSeen!==id||(end&&!seen.has(id))){lastSeen=id;if(end)seen.add(id);keepRead();shown=-2}
    }
    if(now!==shown||k!==shownTop){shown=now;shownTop=k;if(!side.hidden&&tab==='contents'&&!query.trim())docDraw()}
  }
  function docStep(d){
    const k=current();
    if(d<0&&(k<0||(k===0&&cardOf(tops[0]).getBoundingClientRect().top>=-8))){scrollTo(0,0);return}
    const mid=d<0&&cardOf(tops[k]).getBoundingClientRect().top<-8;
    cardOf(tops[Math.max(0,Math.min(tops.length-1,mid?k:k+d))])?.scrollIntoView();
  }
  function docDraw(){
    const list=$('.matches',side);if(!list)return;
    const q=query.trim().toLowerCase(),now=here(),nowTrunk=now>=0?trunkOf.get(outline[now]):null,notes=R?.tally()||new Map;
    if(!q){
      list.className='matches tree';
      list.innerHTML=outline.map((h,i)=>{
        const d=depth.get(h),t=trunkOf.get(h),shut=folds&&d&&t!==nowTrunk&&!open.has(t);
        if(shut)return '';
        const kids=folds&&!d?kidsOf(h):0,n=notes.get(h.id),top=tops.includes(h);
        return `<button class="node d${Math.min(d,3)}${top&&seen.has(h.id)?' read':''}${kids&&h!==nowTrunk?' has-fold':''}${h===tops[textTops]?' apart':''}" data-sec="${i}" ${i===now?'aria-current="true"':''}><i></i><span>${esc(name.get(h))}</span>${n?`<em><b title="${W.items(n)}">${n}</b></em>`:''}</button>`
          +(kids&&h!==nowTrunk?`<button class="fold" data-fold="${i}" aria-expanded="${open.has(h)}" aria-label="${W.fold(kids)}">${open.has(h)?'&minus;':'+'+kids}</button>`:'');
      }).join('');
      $('[aria-current]',list)?.scrollIntoView({block:'nearest'});
      return;
    }
    list.className='matches';
    const found=new Map;
    blocks.forEach(([el,text,s],i)=>{
      const p=text.indexOf(q);if(p<0)return;
      if(found.has(s))found.get(s).n++;else found.set(s,{i,p,n:1,text:el.matches?.('.fig')?el.getAttribute('aria-label'):el.textContent});
    });
    list.innerHTML=[...found].slice(0,80).map(([s,f])=>{
      const a=Math.max(0,f.p-22),e=f.p+q.length;
      return `<button class="item" data-block="${f.i}"><span>${f.n}</span><span>${esc(s>=0?name.get(outline[s]):man.doc.title)}<small>${a?'…':''}${esc(f.text.slice(a,f.p))}<mark>${esc(f.text.slice(f.p,e))}</mark>${esc(f.text.slice(e,e+64))}…</small></span></button>`;
    }).join('')||`<p role="status">${W.docEmpty}</p>`;
    list.scrollTop=0;
  }
  function docJump(b){
    if(b.dataset.fold){const t=outline[+b.dataset.fold];open.has(t)?open.delete(t):open.add(t);docDraw();$(`[data-fold="${b.dataset.fold}"]`,side)?.focus();return}
    const el=b.dataset.sec?outline[+b.dataset.sec]:blocks[+b.dataset.block][0];
    if(modal())close(false);
    (b.dataset.sec&&tops.includes(el)?cardOf(el):el).scrollIntoView({block:b.dataset.sec?'start':'center'});docTrack();
    if(b.dataset.block){el.classList.add('hit');setTimeout(()=>el.classList.remove('hit'),1800)}
  }
  // A figure in the document is drawn for the width of its place, 1.6 times as wide, so its words reach the screen at 12, 15, 19 and 23:
  // the slide's form where there is room for it, and the form that runs down the page where there is not. Paper always has the room.
  // A document figure keeps the mark colour its slide draws when that colour holds 3:1 on the figure's ground.
  const figMark=(()=>{
    const cs=getComputedStyle(document.documentElement);
    let v=(cs.getPropertyValue('--fig-mark')||cs.getPropertyValue('--fig-main')||'').trim();
    const m=/^var\((--[A-Za-z0-9_-]+)\)$/.exec(v);if(m)v=(cs.getPropertyValue(m[1])||'').trim();
    const h=/^#([0-9a-f]{6})$/i.exec(v);
    if(h)return '#'+h[1];
    const r=/^rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/i.exec(v);
    return r?'#'+[r[1],r[2],r[3]].map(n=>(+n).toString(16).padStart(2,'0')).join(''):null;
  })();
  // The ground a figure stands on is the nearest opaque background, its own or an ancestor's; none means no test.
  const opaqueColour=s=>{
    const m=/^rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)(?:[,\s/]+([\d.]+%?))?\s*\)$/i.exec(s||'');if(!m)return null;
    const a=m[4]===undefined?1:m[4].endsWith('%')?parseFloat(m[4])/100:parseFloat(m[4]);
    if(!(a>=1))return null;
    return '#'+[m[1],m[2],m[3]].map(n=>(+n).toString(16).padStart(2,'0')).join('');
  };
  const figGround=el=>{
    for(let p=el;p;p=p.parentElement){const h=opaqueColour(getComputedStyle(p).backgroundColor);if(h)return h}
    return null;
  };
  function figures(paper){
    for(const g of $$('.doc-fig',doc)){
      const c=getComputedStyle(g),place=g.clientWidth-parseFloat(c.paddingLeft)-parseFloat(c.paddingRight);if(!(place>0))continue;
      if(figMark){
        const sheet=figGround(g);
        if(sheet){const a=doorLuminance(figMark),b=doorLuminance(sheet);
          if((Math.max(a,b)+.05)/(Math.min(a,b)+.05)>=3)g.style.setProperty('--fig-main',figMark)}
      }
      const down=!paper&&place<560,w=paper?1024:Math.round(place*1.6),key=(down?'d':'s')+w;if(g._key===key)continue;g._key=key;
      Fig.draw(g,down?{down:true,w}:{screen:true,w,h:Math.round(w*.48)});
      if(down&&!g._bad&&labels(g).length)$('svg',g)?.remove();
      g.toggleAttribute('data-says',!$('svg',g)||g._says);
      $('.bad',g)?.remove();if(g._bad)g.insertAdjacentHTML('afterbegin',`<p class="bad">${esc(g._bad)}</p>`);
    }
  }
  // The keyboard's own place in the text: one block at a time, so a remark needs no pointer.
  let cursor=-1;
  const marked=()=>cursor>=0?blocks[cursor][0]:null;
  const unmark=()=>{marked()?.classList.remove('cursor');cursor=-1};
  function docMove(d){
    const now=marked(),r=now?.getBoundingClientRect(),seen2=r&&r.bottom>0&&r.top<innerHeight-bar.offsetHeight;
    let i=seen2?cursor+d:blocks.findIndex(b=>b[0].offsetParent&&b[0].getBoundingClientRect().top>=96);
    for(;i>=0&&i<blocks.length&&!blocks[i][0].offsetParent;)i+=d||1;
    if(i<0||i>=blocks.length)return;
    unmark();cursor=i;blocks[i][0].classList.add('cursor');blocks[i][0].scrollIntoView({block:'nearest'});docTrack();
  }
  D={move:docMove,marked,unmark,tops,outline,name,current,track:docTrack,step:docStep,draw:docDraw,jump:docJump,figures,
    resume:()=>document.getElementById(lastSeen),nodeAt:r=>outline.filter(h=>h.compareDocumentPosition(r)&Node.DOCUMENT_POSITION_FOLLOWING).pop()};

  // The opening page is one tile. It says the point, offers the two ways in, and draws the talk as one line at its foot:
  // one piece a chapter, as long as its slides, each opening where it starts. The light stands where the reader is.
  const arrow=svg('next');
  const parts=chapters.map(c=>['#'+encodeURIComponent(slides[c.from].dataset.slideId),c.n,c.name,String(c.from+1).padStart(2,'0')]);
  // Slides that name no chapters leave the line to the document's own sections.
  const stops=named?parts:tops.slice(0,textTops).map((h,i)=>[docRef(h),size[i]||1,name.get(h),String(i+1).padStart(2,'0')]);
  // The pen takes 960 ms for the whole line, each piece its share, after the page has come in.
  const whole=stops.reduce((a,s)=>a+s[1],0)||1;let inked=0;
  const tracks=least=>stops.map(s=>`minmax(${least},${s[1]}fr)`).join(' ');
  const path=stops.length>1?`<nav class="path${stops.length>12?' close':''}" aria-label="${W.contents}" style="--down:${tracks('min-content')};--across:${tracks('0px')}">${stops.map(([href,w,text,no],k)=>{
    const d=Math.round(240+960*inked/whole);inked+=w;
    return `<a href="${href}" style="--n:${k+1}" title="${esc(text).replace(/"/g,'&quot;')}"><span>${no}</span><b>${esc(text)}</b></a><i style="--n:${k+1};--d:${d}ms;--t:${Math.round(960*w/whole)}ms"></i>`;
  }).join('')}<em aria-hidden="true">${light('d')}</em></nav>`:'';
  const point=$('.cover h1+p',slides[0])?.textContent.trim();
  const n=main;
  door=document.createElement('section');door.id='door';door.setAttribute('aria-label',man.name);
  door.innerHTML=`<div class="top"><p class="eyebrow"></p><dl class="facts">${facts([[W.factSlides,n],[W.factSections,textTops],[W.factTime,W.time(minutes)],...apart])}</dl></div>
<header><h1>${esc(man.name)}</h1><p class="lede">${point?esc(point):W.two}</p>
<p class="ways"><a class="way" href="#/doc">${W.openDoc}<kbd>D</kbd></a><a class="way way--deck" href="#${encodeURIComponent(slides[0].dataset.slideId)}">${W.openDeck}${arrow}<kbd>Enter</kbd></a></p></header>
${path}`;
  if(TEMPLATE_LOGO){
    const sign=$('.eyebrow',door);sign.innerHTML=TEMPLATE_LOGO;sign.classList.add('product-sign');
    if(document.documentElement.classList.contains('tpl-frame')){
      const ground=doorGroundHex(door);if(ground){door.classList.toggle('on-dark',doorLuminance(ground)<.3);dressDoorLogo(sign,door,ground)}
    }
  }
  // The opening title takes the cover title's own break when it does not fit on one line and each part then fits on one line.
  const titleParts=(()=>{
    const h=$('.cover>h1',slides[0]);if(!h)return null;
    const parts=[],buf=[];let hasBr=false;
    for(const n of h.childNodes){
      if(n.nodeType===1&&n.tagName==='BR'){hasBr=true;parts.push(buf.join(''));buf.length=0}
      else buf.push(n.textContent||'');
    }
    parts.push(buf.join(''));
    const clean=parts.map(s=>s.replace(/\s+/g,' ').trim()).filter(Boolean);
    return hasBr&&clean.length>1&&clean.join(' ')===man.name.replace(/\s+/g,' ').trim()?clean:null;
  })();
  const doorTitle=$('h1',door),lineTops=el=>{
    const r=document.createRange();r.selectNodeContents(el);const tops=new Set();
    for(const b of r.getClientRects())if(b.width>0&&b.height>0)tops.add(Math.round(b.top));
    return tops;
  };
  const titleFit=()=>{
    if(!doorTitle)return;
    doorTitle.textContent=man.name;
    if(!titleParts||lineTops(doorTitle).size<=1)return;
    doorTitle.innerHTML=titleParts.map((p,i)=>esc(p)+(i<titleParts.length-1?' <br>':'')).join('');
    const width=doorTitle.clientWidth;let ok=width>0;
    for(const n of doorTitle.childNodes){
      if(n.nodeType!==3||!n.textContent.trim())continue;
      const r=document.createRange();r.selectNodeContents(n);
      const rects=[...r.getClientRects()].filter(b=>b.width>0&&b.height>0);
      if(!rects.length)continue;
      if(new Set(rects.map(b=>Math.round(b.top))).size>1||rects.some(b=>b.width>width+0.5)){ok=false;break}
    }
    if(!ok)doorTitle.textContent=man.name;
  };
  document.body.append(door);
  // Opening the slides goes on from the slide last shown, and the light stands at it on the line.
  door.place=()=>{
    titleFit();
    $('.way--deck',door).href=slideHash();
    const lit=$('.path em',door);if(!lit)return;
    const down=matchMedia('(min-width:1000px)').matches;let k=0,share=0;
    if(stops===parts&&at>0){const now=Math.min(at,main-1);let from=0;k=parts.findIndex(c=>(from+=c[1])>now);share=(now+1-(from-parts[k][1]))/parts[k][1]}
    const p=$$('.path i',door)[k];
    lit.style.transform=down?`translateY(${p.offsetTop+p.offsetHeight*share}px)`:`translateX(${p.offsetLeft+p.offsetWidth*share}px)`;
  };
  addEventListener('resize',()=>{if(view==='door')door.place()});
  if(document.fonts?.ready)document.fonts.ready.then(()=>{if(view==='door')door.place()});
  copyLabel('doc','doc');control('home').title=W.home+' (Esc)';control('home').setAttribute('aria-label',W.home);
  control('home').insertAdjacentHTML('afterbegin',svg('prev'));
}
// The slides come back in the view they were left in: a phone's column stays a column after the document.
let left='slide';
function setView(v){
  if(v===view||!doc)return;
  if(view==='deck')left=mode;
  if(view==='doc'){docY=scrollY;D.unmark()}
  R?.leave();
  if(v!=='deck'){if(presenting())present(false);if(mode!=='slide')setMode('slide')}
  if(bar.contains(document.activeElement)||side.contains(document.activeElement))document.activeElement.blur();
  side.hidden=true;query='';
  view=v;root.classList.toggle('door',v==='door');root.classList.toggle('doc',v==='doc');
  stepLabel(v);
  sheet.textContent=v==='doc'?'@page{size:A4;margin:16mm 15mm}':'';
  door.inert=v!=='door';
  copyLabel('doc',v==='doc'?'deck':'doc');
  fit();
  if(v==='door'){scrollTo(0,0);document.title=man.name;door.place()}
  else{
    const p=v==='doc'?pref.doc??{open:true,tab:'contents'}:{open:false};
    if(p.open&&root.clientWidth>=1000){side.hidden=false;fit();panel(p.tab)}
    if(v==='doc'){fitTables();D.figures();scrollTo(0,docY);D.track()}
    else{
      mark(at,false);reveal();
      if(left==='reading'||!entered&&upright())setMode('reading',at);
      entered=true;drawFigures();
    }
  }
  pressed();
}
function route(){
  const h=decodeURIComponent(location.hash.slice(1)),i=hashIndex();
  if(doc&&/^\/doc(\/|$)/.test(h)){
    const first=view!=='doc'&&!docY;
    setView('doc');
    const el=h.length>5?document.getElementById('doc-'+h.slice(5)):first?D.resume():null;
    if(el&&el!==D.tops[D.current()]){(D.tops.includes(el)?el.closest('.sec'):el).scrollIntoView();D.track()}
  }else if(i>=0){
    const same=view==='deck'&&i===at;
    setView('deck');if(!same)show(i,false);
  }else if(doc)setView('door');
}
function open(hash){location.hash=hash;route()}
