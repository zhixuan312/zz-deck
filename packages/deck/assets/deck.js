(()=>{
if(/[?&]report\b/.test(location.search)){window.deckErrors=[];addEventListener('error',e=>deckErrors.push(e.message))}
// A picture for the check command is taken at once, so nothing may still be moving.
if(/[?&](report|shot)\b/.test(location.search)){const still=document.createElement('style');still.textContent='*,*::before,*::after{transition:none!important;animation:none!important}';document.head.append(still)}
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)];
const root=document.documentElement,stage=$('#stage'),slides=$$('.slide',stage);
if($('meta[name="zz-template-frame"]'))root.classList.add('tpl-frame');
for(const u of $$('.figure-no small',stage))u.classList.toggle('han',/^[\u2e80-\u9fff]/.test(u.textContent.trim()));
if(!slides.length)return;
const esc=s=>String(s??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
const doc=$('#doc'),man=JSON.parse($('#deck-manifest').textContent),entry=s=>man.slides.find(e=>e.id===s.dataset.slideId)||{};
// The backup slides stand after the talk: the slides before them are the talk, and only those are counted. A person reads 1, 2, 3 and then A1, A2.
const main=man.main||slides.length,slideNo=i=>i<main?String(i+1):'A'+(i-main+1),slideNo2=i=>slideNo(i).padStart(2,'0');
// The viewer's own words follow the slides' language: Chinese when the deck's lang starts with zh, English otherwise.
// Words only the maker reads (the Check tab, the guidebook) stay English in both.
const zh=document.documentElement.lang.startsWith('zh');
const words=zh?{
  contents:'目录',notes:'备注',remarks:'批注',guide:'Guide',code:'代码',check:'Check',find:'搜索幻灯片',overview:'Overview',present:'放映',none:'这一页没有备注。',more:'备注',prev:'上一页',next:'下一页',close:'关闭',ok:'Every slide passes.',
  menu:'更多',exit:'退出放映',empty:'没有找到。换一个页码或关键词试试。',hint:man.guide?'Number, layout or keyword':'页码或关键词',controls:'工具栏',expand:'放大这一页',
  menuSection:'上一节 / 下一节',menuScroll:'向下翻一屏',menuBlock:'下一段 / 上一段',menuRemarkBlock:'批注这一段或选中的文字',menuSave:'完成批注',
  menuSearchDoc:'搜索全文',menuRemarks:'查看批注',menuCopyRemarks:'复制全部批注',menuSlides:'看幻灯片',menuPresentDoc:'放映幻灯片',
  menuPrintHandout:'用 A4 纸打印讲义：幻灯片、全文、批注',menuPrintSlidesOnly:'只打印幻灯片，每页一张',menuBack:'回到首页',
  menuSlide:'上一页 / 下一页',menuFirstLast:'第一页 / 最后一页',menuRemarkSlide:'批注这一页或选中的文字',menuSearchSlides:'搜索幻灯片',
  menuOverview:'幻灯片总览',menuColumn:'排成一列看',menuDoc:'读全文',menuPresent:'全屏放映',menuPrintSlides:'打印幻灯片，每页一张'
}:{
  contents:'Contents',notes:'Notes',remarks:'Remarks',guide:'Guide',code:'Code',check:'Check',find:'Find a slide',overview:'Overview',present:'Present',none:'This slide has no notes.',more:'Notes',prev:'Previous',next:'Next',close:'Close',ok:'Every slide passes.',
  menu:'More',exit:'Exit',empty:'No matching slides. Try a slide number or another word.',hint:man.guide?'Number, layout or keyword':'Slide number or keyword',controls:'Controls',expand:'Open slide',
  menuSection:'Previous or next section',menuScroll:'Scroll',menuBlock:'Step through the text, block by block',menuRemarkBlock:'Remark on that block, or on the words you selected',menuSave:'Save the remark you are writing',
  menuSearchDoc:'Search the document',menuRemarks:'Remarks',menuCopyRemarks:'Copy remarks',menuSlides:'Slides',menuPresentDoc:'Present the slides',
  menuPrintHandout:'Print the handout on A4: slides, document, remarks',menuPrintSlidesOnly:'Print the slides alone, one a page',menuBack:'Back to the start',
  menuSlide:'Previous or next slide',menuFirstLast:'First or last slide',menuRemarkSlide:'Remark on this slide, or on the words you selected',menuSearchSlides:'Search the slides',
  menuOverview:'Overview of every slide',menuColumn:'View the slides as one column',menuDoc:'The full document',menuPresent:'Present, full screen',menuPrintSlides:'Print the slides, one a page'
};
const title=s=>s.getAttribute('aria-label')||'',NS='http://www.w3.org/2000/svg';
const TPL=JSON.parse($('#zz-template-pairs')?.textContent||'{}');
const TPLX=JSON.parse($('#zz-template-theirs')?.textContent||'{}');
const slideKind=s=>{const m=s.getAttribute('data-zz-kind');return m==='closing'?'closing':m==='statement-section'?'section':s.querySelector('.cover')?'cover':s.querySelector('.section')?'section':s.getAttribute('data-ground')==='night'?'dark':'content'};
const viewerIcons=/*ICONS*/{},TEMPLATE_LOGO=/*TEMPLATE_LOGO*/"",LIGHT=/*LIGHT*/"";
// The light is drawn once in each place it stands, each drawing with its own names.
const light=k=>LIGHT.replace(/(id="|url\(#)/g,'$1'+k);
const markup=man.guide?new Map(slides.map(s=>[s,s.outerHTML])):null;
const hasSource=new Set(slides.filter(s=>$('.source',s)?.textContent.trim())),last0=main-1;
// Quoted words as a person searches for them: a line break is one space, or none between two Chinese characters.
const CJK_CHAR=/[\u2e80-\u9fff\uf900-\ufaff\u3000-\u303f\uff00-\uffef]/,BLOCK_TAGS=new Set(['ADDRESS','ARTICLE','ASIDE','BLOCKQUOTE','DIV','DL','DT','DD','FIGCAPTION','FIGURE','FOOTER','H1','H2','H3','H4','H5','H6','HEADER','LI','MAIN','NAV','OL','P','PRE','SECTION','TABLE','TBODY','TD','TFOOT','TH','THEAD','TR','UL']);
const normalizeQuote=raw=>{
  const BR='\u0000';
  let out='',pending=false,pendingBreak=false;
  for(let i=0;i<raw.length;){
    const ch=raw[i];
    if(ch===BR||/\s/.test(ch)){
      let br=ch===BR;
      while(i<raw.length&&(raw[i]===BR||/\s/.test(raw[i]))){if(raw[i]===BR||raw[i]==='\n'||raw[i]==='\r')br=true;i++}
      pending=true;pendingBreak=pendingBreak||br;
      continue;
    }
    if(pending){
      if(out&&!(pendingBreak&&CJK_CHAR.test(out[out.length-1])&&CJK_CHAR.test(ch)))out+=' ';
      pending=false;pendingBreak=false;
    }
    out+=ch;i++;
  }
  return out;
};
const quoteText=(source,skip)=>{
  const BR='\u0000';let raw='';
  if(typeof source==='string')raw=source;
  else if(source){
    const walk=n=>{
      if(n.nodeType===3){raw+=n.textContent;return}
      if(n.nodeType!==1||(skip&&skip(n)))return;
      if(n.tagName==='BR'){raw+=BR;return}
      const block=BLOCK_TAGS.has(n.tagName);
      if(block)raw+=BR;
      for(const c of n.childNodes)walk(c);
      if(block)raw+=BR;
    };
    walk(source);
  }
  return normalizeQuote(raw);
};
const quoteWords=(source,max,skip)=>{const s=quoteText(source,skip);return max?s.slice(0,max):s};
// The talk's chapters, in order: a run of slides that name the same chapter.
const chapters=[];
slides.slice(0,main).forEach((s,i)=>{const c=s.dataset.chapter||'',l=chapters.at(-1);if(l&&l.name===c)l.n++;else chapters.push({name:c,from:i,n:1})});
// A cover and a closing sentence are not chapters of their own: each joins the chapter beside it.
if(chapters.length>1&&chapters[0].n===1&&$('.cover',slides[0])){chapters[1].from=0;chapters[1].n++;chapters.shift()}
const closing=chapters.length>1&&chapters.at(-1).n===1&&$('.statement',slides[last0])&&!$(':scope>.head',slides[last0]);
if(closing){chapters.at(-2).n++;chapters.pop()}
const named=chapters.length>1&&chapters.every(c=>c.name);
const chapterOf=i=>i<main?chapters.find(c=>i<c.from+c.n).name:slides[i].dataset.chapter;
slides.forEach((s,i)=>{
  const frame=document.createElement('div');frame.className='frame';frame.tabIndex=-1;s.before(frame);frame.append(s);
  if(TEMPLATE_LOGO)for(const host of $$('[data-sign]',s)){const words=quoteWords(host);if(words)host.dataset.signWords=words;host.innerHTML=TEMPLATE_LOGO;host.classList.add('product-sign')}
  const foot=document.createElement('div'),src=s.querySelector(':scope>.source');foot.className='foot';
  if(src)foot.append(src);else{const c=document.createElement('p');c.className='source';c.setAttribute('data-foot-chapter','');c.textContent=closing&&i===last0?'':chapterOf(i);foot.append(c)}
  const n=document.createElement('p');n.className='no';n.textContent=slideNo2(i);
  foot.append(n);s.append(foot);
  // The chapter stands over the title. A slide with no title of its own says it in the foot, where a source would stand.
  const head=$(':scope>.head',s);
  if(head&&named&&chapterOf(i).trim()!==title(s).trim()){const k=document.createElement('p');k.className='kicker';k.textContent=chapterOf(i);head.prepend(k)}
  if(head&&!src)foot.firstElementChild.textContent='';
  // A slide that opens the talk or opens a chapter draws the whole line, with each chapter's name.
  const opens=i===0&&$('.cover',s)&&!s.matches('.bleed'),turns=i<main&&!!$('.section',s);
  if(named&&(opens||turns)){
    const at=chapters.findIndex(c=>i<c.from+c.n);
    s.insertAdjacentHTML('beforeend',`<div class="talk" aria-hidden="true">${chapters.map((c,k)=>`<span class="${k<at?'read':turns&&k===at?'now':''}${k>chapters.length/2?' end':''}" style="flex:${c.n} 1 0"><i></i><b>${esc(c.name)}</b></span>`).join('')}</div>`);
  }
  // Rows, table rows, layers and dates stand at their own height: the count chooses it.
  for(const el of $$('.rows,.layers,.timeline,.table,.metrics',s)){
    const count=el.matches('.table')?$$('tbody tr',el).length:el.matches('.metrics')?(el.children.length<4?1:Math.ceil(el.children.length/2)):el.children.length;
    for(const t of [el,el.matches('.rows')&&el.parentElement.matches('.split')?el.parentElement:null])if(t){t.dataset.rows=count;t.style.setProperty('--n',count)}
  }
  const notes=$('.notes',s);if(notes){notes.hidden=true;const d=document.createElement('details');d.innerHTML=`<summary>${words.more}</summary>${notes.innerHTML}`;frame.append(d)}
});
/* Checks. Each returns [name, what is wrong]. */
const textRects=el=>{const out=[],w=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);let n;while(n=w.nextNode()){const p=n.parentElement;if(!n.textContent.trim()||p.closest('script,style,.notes,svg'))continue;if(getComputedStyle(p).visibility!=='visible')continue;const r=document.createRange();r.selectNodeContents(n);const b=r.getBoundingClientRect();if(b.width)out.push([p,b])}return out};
const rgb=c=>{const m=c.match(/[\d.]+/g);return m?[+m[0],+m[1],+m[2],m[3]===undefined?1:+m[3]]:[0,0,0,0]};
const lum=c=>{const a=c.slice(0,3).map(v=>(v/=255)<=.03928?v/12.92:((v+.055)/1.055)**2.4);return .2126*a[0]+.7152*a[1]+.0722*a[2]};
const picData=new WeakMap();
const over=(acc,c)=>{const a=c[3];return a<=0?acc.slice(0,3):[0,1,2].map(i=>c[i]*a+acc[i]*(1-a))};
function picPixel(img,cx,cy){
  const iw=img.naturalWidth||0,ih=img.naturalHeight||0;if(!iw||!ih)return null;
  const b=img.getBoundingClientRect();if(!b.width||!b.height)return null;
  const fit=getComputedStyle(img).objectFit;
  const s=fit==='contain'?Math.min(b.width/iw,b.height/ih):Math.max(b.width/iw,b.height/ih);
  const dw=iw*s,dh=ih*s,ox=b.left+(b.width-dw)/2,oy=b.top+(b.height-dh)/2;
  const px=(cx-ox)/s,py=(cy-oy)/s;if(px<0||py<0||px>=iw||py>=ih)return null;
  let rec=picData.get(img);
  if(!rec){
    try{
      const k=Math.min(1,512/Math.max(iw,ih)),cw=Math.max(1,Math.round(iw*k)),ch=Math.max(1,Math.round(ih*k));
      const cv=document.createElement('canvas');cv.width=cw;cv.height=ch;const ctx=cv.getContext('2d',{willReadFrequently:true});ctx.drawImage(img,0,0,cw,ch);
      rec={ctx,cw,ch};picData.set(img,rec);
    }catch{return null}
  }
  try{
    const sx=px*rec.cw/iw,sy=py*rec.ch/ih;
    const x0=Math.max(0,Math.min(rec.cw-1,Math.round(sx))),y0=Math.max(0,Math.min(rec.ch-1,Math.round(sy)));
    const x1=Math.max(0,x0-1),y1=Math.max(0,y0-1),w=Math.min(rec.cw-x1,3),h=Math.min(rec.ch-y1,3);
    const d=rec.ctx.getImageData(x1,y1,w,h).data;let r=0,g=0,bl=0,a=0,n=0;
    for(let i=0;i<d.length;i+=4){const al=d[i+3]/255;r+=d[i]*al;g+=d[i+1]*al;bl+=d[i+2]*al;a+=al;n++}
    if(!n||a<=0)return [0,0,0,0];
    return [r/a,g/a,bl/a,a/n];
  }catch{return null}
}
function inShape(sh,cx,cy){
  const b=sh.getBoundingClientRect();if(cx<b.left||cx>b.right||cy<b.top||cy>b.bottom)return false;
  const cs=getComputedStyle(sh),br=cs.borderTopLeftRadius||'';
  if(br.endsWith('%')){const p=parseFloat(br);if(p>=50){const rx=b.width/2,ry=b.height/2;if(rx<=0||ry<=0)return false;return ((cx-(b.left+rx))/rx)**2+((cy-(b.top+ry))/ry)**2<=1}}
  const r=parseFloat(br)||0;
  if(r>0){const rr=Math.min(r,b.width/2,b.height/2);const nx=Math.max(b.left+rr,Math.min(cx,b.right-rr)),ny=Math.max(b.top+rr,Math.min(cy,b.bottom-rr));if((cx-nx)**2+(cy-ny)**2>rr*rr)return false}
  return true;
}
// A gradient shape's colour at one point, kept with its opacity so words on a scrim are measured on what is drawn.
const parseCol=s=>{s=s.trim();if(s[0]==='#'){let h=s.slice(1);if(h.length===3||h.length===4)h=[...h].map(c=>c+c).join('');if(h.length===6||h.length===8)return [parseInt(h.slice(0,2),16),parseInt(h.slice(2,4),16),parseInt(h.slice(4,6),16),h.length===8?parseInt(h.slice(6,8),16)/255:1]}return rgb(s)};
function shapeColorAt(f,cx,cy){
  const bg=getComputedStyle(f).backgroundImage;
  if(!bg||!bg.startsWith('linear-gradient('))return rgb(getComputedStyle(f).backgroundColor);
  const inner=bg.slice(16,bg.lastIndexOf(')'));
  const parts=[];let d=0,st=0;
  for(let i=0;i<inner.length;i++){const ch=inner[i];if(ch==='(')d++;else if(ch===')')d--;else if(ch===','&&d===0){parts.push(inner.slice(st,i));st=i+1}}
  parts.push(inner.slice(st));
  let idx=0,ang=180;
  const angS=parts[0]?.trim()||'';
  const am=/^(-?[\d.]+)(deg|rad|grad|turn)$/.exec(angS);
  if(am){ang=parseFloat(am[1])*(am[2]==='deg'?1:am[2]==='rad'?180/Math.PI:am[2]==='grad'?0.9:360);idx=1}
  else if(/^to\s/.test(angS)){const d=angS.slice(2).trim().split(/\s+/).reduce((a,x)=>a+(x==='top'?-1:x==='bottom'?1:0),0),h=angS.slice(2).trim().split(/\s+/).reduce((a,x)=>a+(x==='right'?1:x==='left'?-1:0),0);ang=(Math.atan2(h,-d)*180/Math.PI+360)%360;idx=1}
  const stops=[];
  for(;idx<parts.length;idx++){
    let text=parts[idx].trim();let p1=null,p2=null;
    const pm=/\s+(-?[\d.]+)%(?:\s+(-?[\d.]+)%)?\s*$/.exec(text);
    if(pm){p1=+pm[1];if(pm[2]!==undefined)p2=+pm[2];text=text.slice(0,pm.index).trim()}
    if(!text)continue;
    const col=parseCol(text);
    if(p1===null)stops.push({c:col,p:null});
    else if(p2!==null){stops.push({c:col,p:p1},{c:col,p:p2})}
    else stops.push({c:col,p:p1});
  }
  if(!stops.length)return rgb(getComputedStyle(f).backgroundColor);
  if(stops[0].p===null)stops[0].p=0;
  if(stops[stops.length-1].p===null)stops[stops.length-1].p=100;
  let prev=stops[0];
  for(let i=1;i<stops.length-1;i++){if(stops[i].p===null)stops[i].p=prev.p+(100-prev.p)/(stops.length-i);prev=stops[i]}
  const box=f.getBoundingClientRect(),a=ang*Math.PI/180;
  const dx=cx-(box.left+box.width/2),dy=cy-(box.top+box.height/2);
  const L=Math.abs(box.width*Math.sin(a))+Math.abs(box.height*Math.cos(a));
  const t=L>0?Math.max(0,Math.min(1,0.5+(dx*Math.sin(a)-dy*Math.cos(a))/L)):0.5;
  const p=t*100;
  let lo=stops[0],hi=stops[stops.length-1];
  for(let i=0;i<stops.length-1;i++)if(p>=stops[i].p&&p<=stops[i+1].p){lo=stops[i];hi=stops[i+1];break}
  if(p<=lo.p)return lo.c.slice();
  if(p>=hi.p)return hi.c.slice();
  const k=hi.p===lo.p?0:(p-lo.p)/(hi.p-lo.p);
  return [0,1,2,3].map(i=>lo.c[i]+(hi.c[i]-lo.c[i])*k);
}
// The ground a word stands on is what is drawn under it: the slide, then their pictures and shapes in their order, then our panels.
function ground(el,rect){
  const chain=[];let top=null;
  for(let n=el;n&&n!==stage;n=n.parentElement){const c=rgb(getComputedStyle(n).backgroundColor);if(c[3]>0)chain.push(c);if(c[3]===1){top=n;break}}
  if(top&&top.classList?.contains('slide')){
    const slideBg=chain.pop()||[255,255,255,1];
    const b=rect||el.getBoundingClientRect(),cx=b.left+b.width/2,cy=b.top+b.height/2;
    const layers=$$(':scope>.tpl-picture,:scope>.tpl-shape',top),upper=[];
    for(let i=layers.length-1;i>=0;i--){
      const f=layers[i];let c=null;
      if(f.classList.contains('tpl-picture')){
        const fb=f.getBoundingClientRect();if(cx<fb.left||cx>fb.right||cy<fb.top||cy>fb.bottom)continue;
        const px=picPixel(f,cx,cy);if(px&&px[3]>0)c=px;
      }else if(inShape(f,cx,cy)){
        const cc=shapeColorAt(f,cx,cy);if(cc[3]>0)c=cc;
      }
      if(!c)continue;
      if(c[3]>=1){let acc=c.slice(0,3);for(let j=upper.length-1;j>=0;j--)acc=over(acc,upper[j]);for(const ac of chain.reverse())acc=over(acc,ac);return acc}
      upper.push(c);
    }
    let acc=over([255,255,255],slideBg);
    for(let j=upper.length-1;j>=0;j--)acc=over(acc,upper[j]);
    for(const ac of chain.reverse())acc=over(acc,ac);
    return acc;
  }
  let acc=[255,255,255];
  for(const c of chain.reverse())acc=over(acc,c);
  return acc;
}
// What can be wrong inside a drawn figure: a label outside it, or two labels on each other. k is one drawn unit on the screen.
function labels(g){
  const pic=$('svg',g),out=[];if(!pic)return out;
  const gb=pic.getBoundingClientRect(),k=gb.width/pic.viewBox.baseVal.width,t=$$('text',pic).filter(x=>x.textContent).map(x=>[x,x.getBoundingClientRect()]);
  const o=t.find(([,b])=>b.left<gb.left-4*k||b.right>gb.right+4*k||b.top<gb.top-6*k||b.bottom>gb.bottom+6*k);if(o)out.push('A label leaves the figure: "'+quoteWords(o[0])+'".');
  const p=4*k;
  const crosses=(ln,b)=>{
    const m=ln.getScreenCTM();if(!m)return false;
    const q=pic.createSVGPoint();q.x=ln.x1.baseVal.value;q.y=ln.y1.baseVal.value;const a=q.matrixTransform(m);
    q.x=ln.x2.baseVal.value;q.y=ln.y2.baseVal.value;const c=q.matrixTransform(m);
    let t0=0,t1=1,dx=c.x-a.x,dy=c.y-a.y;const ps=[-dx,dx,-dy,dy],qs=[a.x-b.left,b.right-a.x,a.y-b.top,b.bottom-a.y];
    for(let i=0;i<4;i++){if(ps[i]===0){if(qs[i]<0)return false}else{const u=qs[i]/ps[i];if(ps[i]<0){if(u>t1)return false;if(u>t0)t0=u}else{if(u<t0)return false;if(u<t1)t1=u}}}
    return true;
  };
  const lines=$$('line',pic).filter(ln=>!ln.classList.contains('grid'));
  outer:for(const [el,b] of t)for(const ln of lines)if(crosses(ln,b)){out.push(`A line crosses the label: "${quoteWords(el)}".`);break outer}
  outer2:for(let i=0;i<t.length;i++)for(let j=i+1;j<t.length;j++){const a=t[i][1],b=t[j][1];if(Math.min(a.right,b.right)-Math.max(a.left,b.left)>p&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>a.height*.32){out.push(`Two labels touch: "${quoteWords(t[i][0])}" and "${quoteWords(t[j][0])}".`);break outer2}}
  return out;
}
// Text of ours laid over their frame: their shape, their logo or their words. A text in its own frame slot may sit on their shape.
function frameOverlap(root,prefix){
  const slide=root.matches?.('.slide')?root:root.closest?.('.slide');if(!slide)return [];
  const slotsData=JSON.parse($('#zz-template-slots')?.textContent||'null');if(!slotsData)return [];
  const kind=$('.cover',slide)?'cover':$('.section',slide)?'section':slide.getAttribute('data-ground')==='night'?'dark':'content';
  const slots=slotsData.kinds?.[kind]||{},sr=slide.getBoundingClientRect(),k=sr.width/1440,reading=document.documentElement.classList.contains('reading');
  const inSlot=b=>{if(reading)return false;const cx=(b.left+b.right)/2,cy=(b.top+b.bottom)/2;return ['title','body','label','page','source'].some(name=>{const s=slots[name];if(!s)return false;const l=sr.left+s[0]*k,t=sr.top+s[1]*k;return cx>=l&&cx<=l+s[2]*k&&cy>=t&&cy<=t+s[3]*k})};
  const ours=textLines(slide).filter(([p,b,tx])=>b.width&&b.height&&getComputedStyle(p).visibility!=='hidden'&&!p.closest('.tpl-label,.tpl-fixed,.tpl-logo,.notes,details'));
  const sbg=rgb(getComputedStyle(slide).backgroundColor);
  const shapes=$$(':scope>.tpl-shape',slide).map(sh=>{const c=rgb(getComputedStyle(sh).backgroundColor),b=sh.getBoundingClientRect();return {c,b}}).filter(s=>s.c[3]>0&&s.b.width&&s.b.height&&(Math.abs(s.c[0]-sbg[0])+Math.abs(s.c[1]-sbg[1])+Math.abs(s.c[2]-sbg[2])>2));
  const logos=$$(':scope>.tpl-logo',slide).map(el=>{const inner=$(':scope>img,:scope>svg,:scope>span',el);const b=(inner||el).getBoundingClientRect();return {b}}).filter(x=>x.b.width&&x.b.height);
  const frameWords=$$(':scope>.tpl-label,:scope>.tpl-fixed',slide).flatMap(el=>textLines(el).map(([p,b,tx])=>({b,tx})));
  const pre=prefix?prefix+', ':'',out=[];let shapeHit=false,logoHit=false,wordsHit=false;
  const ov=(a,b)=>{const w=Math.min(a.right,b.right)-Math.max(a.left,b.left),h=Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top);return w>2&&h>2?[w,h]:null};
  for(const [p,b,tx] of ours){
    if(!logoHit)for(const l of logos){const o=ov(b,l.b);if(o){logoHit=true;out.push(['Overlap',`${pre}text overlaps their logo by ${Math.round(o[0])} x ${Math.round(o[1])} px: "${quoteWords(tx,30)}".`]);break}}
    if(!shapeHit&&!inSlot(b))for(const sh of shapes){const o=ov(b,sh.b);if(o){shapeHit=true;out.push(['Overlap',`${pre}text overlaps their shape ${hex(sh.c)} by ${Math.round(o[0])} x ${Math.round(o[1])} px: "${quoteWords(tx,30)}".`]);break}}
    if(!wordsHit)for(const fw of frameWords){const o=ov(b,fw.b);if(o){wordsHit=true;out.push(['Overlap',`${pre}text overlaps their text "${quoteWords(fw.tx,30)}" by ${Math.round(o[0])} x ${Math.round(o[1])} px: "${quoteWords(tx,30)}".`]);break}}
  }
  return out;
}
// A look's closing card: the frame shape of the closing kind that lies behind the closing words (its box holds the closing body box).
function closingCard(slide){
  if(slide.getAttribute('data-zz-kind')!=='closing'||root.classList.contains('reading'))return null;
  const data=JSON.parse($('#zz-template-slots')?.textContent||'null');const slot=data?.kinds?.closing;if(!slot?.body)return null;
  const sr=slide.getBoundingClientRect(),k=(sr.width||1440)/1440;
  const [bx,by,bw,bh]=slot.body,tol=2*k,L=sr.left+bx*k,T=sr.top+by*k,R=L+bw*k,B=T+bh*k;
  let card=null,area=Infinity;
  for(const sh of $$(':scope>.tpl-shape',slide)){
    const cs=getComputedStyle(sh);if(cs.display==='none'||cs.opacity==='0'||rgb(cs.backgroundColor)[3]<=0)continue;
    const b=sh.getBoundingClientRect();if(!b.width||!b.height)continue;
    if(b.left<=L+tol&&b.top<=T+tol&&b.right>=R-tol&&b.bottom>=B-tol&&b.width*b.height<area){card=b;area=b.width*b.height}
  }
  return card?{bottom:card.bottom,k}:null;
}
// Words on a closing page end at least 24 px above the bottom edge of the card they stand on (the look's own box).
function closingCardFindings(root,prefix){
  const slide=root.matches?.('.slide')?root:root.closest?.('.slide');if(!slide)return [];
  const card=closingCard(slide);if(!card)return [];
  const pre=prefix?prefix+', ':'',limit=card.bottom-24*card.k+0.5*card.k,cand=[];
  const h1=$('.statement h1',slide);
  if(h1&&getComputedStyle(h1).visibility!=='hidden')for(const [,b,tx] of textLines(h1))cand.push({b,tx});
  const lede=$('.statement .lede',slide);
  if(lede&&getComputedStyle(lede).visibility!=='hidden')for(const [,b,tx] of textLines(lede))cand.push({b,tx});
  const src=$(':scope>.foot .source',slide);
  if(src&&getComputedStyle(src).display!=='none'&&getComputedStyle(src).visibility!=='hidden'&&src.textContent.trim()){const b=src.getBoundingClientRect();if(b.width&&b.height)cand.push({b,tx:quoteWords(src)})}
  const hit=cand.find(({b})=>b.bottom>limit);
  return hit?[['Fit',`${pre}the closing words end less than 24 px above the bottom of their card: "${quoteWords(hit.tx,50)}".`]]:[];
}
// Lede words on a closing page keep 12 px clear of their logo, screen and print, in every look.
function nearLogoFinding(root,prefix){
  const slide=root.matches?.('.slide')?root:root.closest?.('.slide');if(!slide)return null;
  if(slide.getAttribute('data-zz-kind')!=='closing'||document.documentElement.classList.contains('reading'))return null;
  const lede=$('.statement .lede',slide);if(!lede||getComputedStyle(lede).visibility==='hidden')return null;
  const k=(slide.getBoundingClientRect().width||1440)/1440,pre=prefix?prefix+', ':'';
  const lines=textLines(lede).filter(([p,b])=>b.width&&b.height&&getComputedStyle(p).visibility!=='hidden');if(!lines.length)return null;
  for(const lg of $$(':scope>.tpl-logo',slide)){
    const cs=getComputedStyle(lg);if(cs.display==='none'||cs.position!=='absolute')continue;
    const inner=$(':scope>img,:scope>svg,:scope>span',lg)||lg,b=inner.getBoundingClientRect();if(!b.width||!b.height)continue;
    let best=null;
    for(const [,r,tx] of lines){
      const dx=Math.max(0,r.left-b.right,b.left-r.right),dy=Math.max(0,r.top-b.bottom,b.top-r.bottom),d=Math.hypot(dx,dy)/k;
      if(!best||d<best.d)best={d,tx};
    }
    if(best&&best.d<12-0.5)return ['Overlap',`${pre}the lede words stand ${best.d<=0?0:Math.round(best.d)} px from their logo, closer than 12 px: "${quoteWords(best.tx,30)}".`];
  }
  return null;
}
// Words the author wrote on a slide that the look hides at the slide's size: a cover label the logo replaces, facts the cover has no place for, or any other hidden author words.
function notDrawn(s){
  const clean=t=>String(t||'').replace(/\s+/g,' ').trim();
  const skipped=el=>!!el.closest('.notes,details,script,style,template,.talk,.no,figcaption,[data-foot-chapter],.kicker,.tpl-label,.tpl-fixed,.tpl-logo,.tpl-shape,.tpl-title-mark,.tpl-picture,.tpl-label-above,.tpl-sign-light,.tpl-sign-dark');
  const hidden=el=>{const cs=getComputedStyle(el);return cs.display==='none'||cs.visibility==='hidden'||cs.opacity==='0'};
  const wordsOf=el=>{
    if(el.matches('.meta'))return [...el.children].map(c=>quoteWords(c)).filter(Boolean);
    if(el.matches('[data-sign],.eyebrow')){const w=quoteWords(el.dataset.signWords||el);return w?[w]:[]}
    const w=quoteWords(el,0,skipped);
    return w?[w]:[];
  };
  let raw='';const BR='\u0000';
  const walk=n=>{
    if(n.nodeType===3){const p=n.parentElement;if(!p||p.closest('script,style,.notes,details,figcaption,.talk,.no'))return;const cs=getComputedStyle(p);if(cs.display==='none'||cs.visibility!=='visible')return;const r=document.createRange();r.selectNodeContents(n);const b=r.getBoundingClientRect();if(!b.width&&!b.height)return;raw+=n.textContent;return}
    if(n.nodeType!==1)return;
    if(n.tagName==='BR'){raw+=BR;return}
    const block=BLOCK_TAGS.has(n.tagName);if(block)raw+=BR;
    for(const c of n.childNodes)walk(c);
    if(block)raw+=BR;
  };
  walk(s);
  const drawn=normalizeQuote(raw);
  const out=[];
  const emit=(el,words,reason)=>{const missing=words.filter(x=>!drawn.includes(x));if(!missing.length)return;const q=missing.map(x=>`"${x}"`).join(', ');out.push(`Not drawn in this look: ${q} (${reason}).${el.matches('.cover>.meta')?` Put what the room must know in the title or the line under it.`:''}`)};
  for(const el of s.querySelectorAll('.cover :is(.eyebrow,[data-sign]),.cover>.meta')){
    if(!hidden(el))continue;
    if(el.matches('.meta'))emit(el,wordsOf(el),'this cover has no place for them');
    else emit(el,wordsOf(el),el.classList.contains('product-sign')||el.querySelector('img')||$('.cover img',s)?'the logo stands in its place':'this look does not draw it');
  }
  for(const el of s.querySelectorAll('*')){
    if(el.closest('.cover')&&(el.matches('.eyebrow,[data-sign],.meta')||el.closest('.meta,.eyebrow,[data-sign]')))continue;
    if(skipped(el)||!hidden(el))continue;
    const parent=el.parentElement;if(parent&&!skipped(parent)&&hidden(parent)&&wordsOf(parent).length)continue;
    const words=wordsOf(el);if(words.length)emit(el,words,'this look does not draw it');
  }
  // A section page of theirs with no number of its own does not draw ours: one note for the whole deck.
  const firstSec=slides.find(x=>$('.section',x));
  if(s===firstSec){
    const nums=[];let hid=false;
    for(const x of slides){const n=$('.section .no',x);if(!n||getComputedStyle(n).display!=='none')continue;hid=true;const t=clean(n.textContent);if(t&&!nums.includes(t))nums.push(t)}
    if(hid&&nums.length)out.push(`Not drawn in this look: ${nums.map(t=>`"${t}"`).join(', ')} (this look does not draw the section number).`);
  }
  return out;
}
// In a learned look a night slide is their statement page: a figure or a marked layout there runs into their logo and shapes.
function nightMarkFinding(root,prefix){
  if(!document.documentElement.classList.contains('tpl-frame'))return null;
  const slide=root.matches?.('.slide')?root:root.closest?.('.slide');if(!slide)return null;
  if(slide.getAttribute('data-ground')!=='night')return null;
  if(!$('.fig,.timeline,.step.on,.layer.on,.ring.on,.quad>.cell.on,.table .on,.tag--on,.row--on,.option.on,.panel--deep,.figure-no,.app .line.on,.choices [aria-pressed=true]',slide))return null;
  const pre=prefix?prefix+', ':'';
  return ['Overlap',`${pre}A figure or marked layout stands on their statement page: put it on a content slide.`];
}
// Which part of a cover has to be cut: the title alone when it is too long, the subtitle when the title fits by itself
// and the subtitle makes the stack too tall (or is too long alone), and both when each is too long by itself.
function coverPartBad(s){
  const cover=$('.cover',s);if(!cover)return null;
  const t=$('.cover>h1',s),l=$('.cover>.lede',s);
  const tMark=!!(t&&t.dataset.tplFit),lMark=!!(l&&l.dataset.tplFit);
  if(tplLayout&&tplLayout.boxed)return {t,l,tFails:tMark,sFails:!!l&&lMark};
  if(!t)return {t,l,tFails:false,sFails:false};
  const sr=s.getBoundingClientRect(),k=(sr.width||1440)/1440,tol=0.5*k;
  const st=$('.stage',s)||cover,sb=st.getBoundingClientRect();
  const scs=getComputedStyle(s),padB=parseFloat(scs.paddingBottom)||0;
  const bottomLimit=Math.min(sb.bottom,sr.bottom-padB*k);
  const tr=t.getBoundingClientRect(),lr=l?l.getBoundingClientRect():null;
  const all=textRects(s),stTexts=textRects(st);
  const leaves=el=>{
    if(!el)return false;
    for(const [e,b] of all){
      if(!(e===el||el.contains(e)))continue;
      const c=e.closest('.panel,.app,.cell,.layer,.core,.step,td,th')?.getBoundingClientRect()||sr;
      if(b.left<c.left-2*k||b.right>c.right+2*k||b.top<c.top-2*k||b.bottom>c.bottom+2*k||b.bottom>sr.bottom-12*k)return true;
    }
    for(const [e,b] of stTexts)if((e===el||el.contains(e))&&(b.bottom>sb.bottom+3*k||b.top<sb.top-3*k))return true;
    return false;
  };
  const learned=!!tplLayout,tOut=leaves(t),lOut=leaves(l);
  const tFails=learned?tMark:(tOut&&tr.height>(bottomLimit-sb.top)+tol);
  const lH=lr?lr.height:0;
  const subAlone=!!lr&&(tr.top+lH>bottomLimit+tol);
  const sFails=!!l&&(lMark||(lOut&&(subAlone||!tFails)));
  return {t,l,tFails,sFails};
}
// A learned look's fixed box could not hold the author's words at any size of our scale: they stay drawn at the smallest
// step and the check flags them by name.
function fitBoxFindings(s){
  const out=[];
  const add=(el,label)=>{const tx=quoteWords(el,50);if(tx)out.push(['Fit',`${label} does not fit its box: "${tx}". Cut words.`])};
  for(const el of $$('[data-tpl-fit]',s)){
    if(el.matches('.section'))add($('h1',el)||el,'The section opener');
    else if(el.matches('.section .no'))add($('h1',el.closest('.section'))||el,'The section opener');
    else if(el.matches('.section h1'))add(el,'The section opener');
    else if(el.matches('.statement'))add($('h1',el)||el,'The statement');
    else if(el.matches('.cover>h1'))add(el,'The cover title');
    else if(el.matches('.cover>.lede'))add(el,'The cover subtitle');
    else if(el.matches('.head h2'))add(el,'The slide title');
    else if(el.matches('.statement h1'))add(el,slideKind(s)==='closing'?'The closing title':'The statement title');
    else if(el.matches('.statement .lede'))add(el,slideKind(s)==='closing'?'The closing subtitle':'The statement subtitle');
    else add(el,'The text');
  }
  // A flow cover's subtitle and a flow section opener have no frame box to step into: running past the slide is flagged the same way.
  const box=s.getBoundingClientRect(),k=box.width/1440;
  const flow=(el,label)=>{if(!el||el.dataset.tplFit)return;const cs=getComputedStyle(el);if(cs.display==='none'||cs.visibility==='hidden'||parseFloat(cs.opacity)===0)return;
    const b=el.getBoundingClientRect();if(!(b.width>0&&b.height>0))return;
    if(b.left<box.left-0.5*k||b.right>box.right+0.5*k||b.top<box.top-0.5*k||b.bottom>box.bottom+0.5*k)add(el,label)};
  const cp=coverPartBad(s);
  if(cp){
    if(cp.tFails&&cp.t&&!cp.t.dataset.tplFit)add(cp.t,'The cover title');
    if(cp.sFails&&cp.l&&!cp.l.dataset.tplFit)add(cp.l,'The cover subtitle');
    else if(!cp.tFails&&!cp.sFails)flow(cp.l,'The cover subtitle');
  }else flow($('.cover>.lede',s),'The cover subtitle');
  const sec=$('.section',s);if(sec&&!sec.querySelector('[data-tpl-fit]'))flow($('h1',sec)||sec,'The section opener');
  return out;
}
function check(s){
  // A slide off screen inherits visibility:hidden from the stage; show it for measuring so only its own hidden parts stay hidden.
  const sVis=s.style.visibility,sTrans=s.style.transition;if(getComputedStyle(s).visibility!=='visible'){s.style.transition='none';s.style.visibility='visible';}
  const bad=[],box=s.getBoundingClientRect(),k=box.width/1440,st=$('.stage',s),sb=st.getBoundingClientRect(),texts=textRects(s);
  if(!$('h1,h2,h3,blockquote',s))bad.push(['Title','The slide has no heading.']);
  for(const img of $$('img',s))if(img.complete&&!img.naturalWidth)bad.push(['Image','An embedded picture could not be displayed.']);
  const h=$('.head h2',s);if(h&&h.getBoundingClientRect().height/k>parseFloat(getComputedStyle(h).lineHeight)*2.3)bad.push(['Title','The title runs past two lines. Shorten it.']);
  const cov=$('.cover h1',s),cwords=cov?cov.textContent.trim().split(/\s+/).filter(Boolean).length:0;if(cov&&((!zh&&cwords>9)||cov.classList.contains('long')))bad.push(['Title',!zh&&cwords>9?`The cover title runs to ${cwords} words, and a cover holds nine. Shorten it.`:'The cover title runs past three lines. Shorten it.']);
  const om=overMark(s);if(om)bad.push(['Overlap',om]);
  for(const f of frameOverlap(s,''))bad.push(f);
  {const nm=nightMarkFinding(s,'');if(nm&&!bad.some(x=>x[0]===nm[0]&&x[1]===nm[1]))bad.push(nm)}
  {const nl=nearLogoFinding(s,'');if(nl&&!bad.some(x=>x[0]==='Overlap'&&/their logo|picture or figure/.test(x[1])))bad.push(nl)}
  for(const f of closingCardFindings(s,''))if(!bad.some(x=>x[0]===f[0]&&x[1]===f[1]))bad.push(f);
  const tall=(e,n)=>{const c=getComputedStyle(e);return e.getBoundingClientRect().height/k>(parseFloat(c.lineHeight)||parseFloat(c.fontSize)*1.2)*n};
  const big=$$('.figure-no',s).find(e=>tall(e,1.5));if(big)bad.push(['Fit','A large number runs past one line: "'+quoteWords(big,30)+'". Shorten it, or set its unit in <small>.']);
  const say=$('.statement h1',s);if(say&&tall(say,4.4))bad.push(['Fit','The statement runs past four lines. Keep it to 14 words.']);
  for(const f of fitBoxFindings(s))bad.push(f);
  const out=texts.filter(([e,b])=>{const c=e.closest('.panel,.app,.cell,.layer,.core,.step,td,th')?.getBoundingClientRect()||box;return b.left<c.left-2*k||b.right>c.right+2*k||b.top<c.top-2*k||b.bottom>c.bottom+2*k||b.bottom>box.bottom-12*k});
  // A cover label above the title stands above the body box in some looks, so it is measured against the slide instead:
  // it fails where it leaves the slide's edge margin, or stands closer than 12 px to their logo or plate, or to any fixed shape or words.
  const labAbove=$$('.cover>.tpl-label-above',s),inLab=e=>labAbove.some(l=>l.contains(e));
  const inStage=textRects(st).filter(([e,b])=>!inLab(e)&&(b.bottom>sb.bottom+3*k||b.top<sb.top-3*k));
  if(labAbove.length){
    const obs=[],add=r=>{if(r&&r.width>0&&r.height>0)obs.push(r)};
    for(const lg of $$(':scope>.tpl-logo',s)){
      const cs=getComputedStyle(lg);if(cs.display==='none'||cs.visibility==='hidden')continue;
      const inner=$(':scope>img,:scope>svg,:scope>span',lg)||lg,ics=getComputedStyle(inner);
      if(ics.display!=='none'&&ics.visibility!=='hidden')add(inner.getBoundingClientRect());
      const ps=getComputedStyle(lg,'::before');
      if(ps&&ps.content&&ps.content!=='none'&&ps.display!=='none'){
        const w=parseFloat(ps.width),h=parseFloat(ps.height),top=parseFloat(ps.top);
        if(w>0&&h>0&&Number.isFinite(w)&&Number.isFinite(h)&&Number.isFinite(top)){
          const lr=lg.getBoundingClientRect();let left=NaN;
          if(ps.left&&ps.left!=='auto')left=lr.left+parseFloat(ps.left);
          else if(ps.right&&ps.right!=='auto')left=lr.right-parseFloat(ps.right)-w;
          if(Number.isFinite(left))obs.push({left,top:lr.top+top,right:left+w,bottom:lr.top+top+h,width:w,height:h});
        }
      }
    }
    for(const el of $$(':scope>.tpl-shape,:scope>.tpl-picture,:scope>.tpl-label,:scope>.tpl-fixed',s)){
      if(el.closest('.tpl-label-above'))continue;
      const cs=getComputedStyle(el);if(cs.display==='none'||cs.visibility==='hidden'||cs.opacity==='0')continue;
      add(el.getBoundingClientRect());
    }
    const edge=12*k;
    for(const lab of labAbove){
      const cs=getComputedStyle(lab);if(cs.display==='none'||cs.visibility==='hidden')continue;
      const b=lab.getBoundingClientRect();if(!(b.width>0&&b.height>0))continue;
      let wrong=b.left<box.left+edge||b.right>box.right-edge||b.top<box.top+edge||b.bottom>box.bottom-edge;
      if(!wrong)for(const o of obs){
        const dx=Math.max(0,b.left-o.right,o.left-b.right),dy=Math.max(0,b.top-o.bottom,o.top-b.bottom);
        if(Math.hypot(dx,dy)/k<12-0.5){wrong=true;break}
      }
      if(wrong)inStage.push([lab,b]);
    }
  }
  {
    const seenLab=new Set(),seenSrc=new Set();
    for(const [e] of [...out,...inStage]){
      const lab=e.closest?.('.cover>.tpl-label-above,.cover>.eyebrow,.cover>[data-sign]');
      if(lab&&!seenLab.has(lab)){seenLab.add(lab);const tx=quoteWords(lab,50);if(tx)bad.push(['Fit',`The cover label does not fit its box: "${tx}". Cut words.`])}
      const src=e.closest?.('.source');
      if(src&&!src.hasAttribute('data-foot-chapter')&&!seenSrc.has(src)){seenSrc.add(src);const tx=quoteWords(src,50);const kd=slideKind(s),label=kd==='closing'?'The closing source':$('.statement',s)?'The statement source':kd==='cover'?'The cover source':(kd==='section'||$('.section',s))?'The section source':'';if(tx&&label)bad.push(['Fit',`${label} does not fit its box: "${tx}". Cut words.`])}
    }
  }
  if(out.length||inStage.length){
    const first=(out[0]||inStage[0])[0],cp=coverPartBad(s);let quote=first;
    if(cp){
      if(cp.sFails&&!cp.tFails&&cp.l)quote=cp.l;
      else if(cp.tFails&&!cp.sFails&&cp.t)quote=cp.t;
      else if(cp.tFails&&cp.sFails)quote=[...out,...inStage].map(x=>x[0]).find(e=>(cp.t&&(e===cp.t||cp.t.contains(e)))||(cp.l&&(e===cp.l||cp.l.contains(e))))||first;
    }
    bad.push(['Fit','Text leaves its box: "'+quoteWords(quote,50)+'". Cut words or split the slide.']);
  }
  const small=texts.filter(([e])=>parseFloat(getComputedStyle(e).fontSize)<18);if(small.length)bad.push(['Size','Text is under 18: "'+quoteWords(small[0][0],40)+'".']);
  if(!$('.cover,.statement,.section,.quote',s)&&!s.matches('.bleed,.full')){
    const bs=[...textRects(st).map(x=>x[1]),...$$('svg,img,.panel,.cell,.layer,.ring,.app,.step,.swatches>div',st).map(e=>e.getBoundingClientRect())],top=Math.min(...bs.map(b=>b.top)),bot=Math.max(...bs.map(b=>b.bottom));
    if(!bs.length){if(!$('.fig',st))bad.push(['Stage','The stage is empty. Give the slide a layout.'])}
    else if((bot-top)/sb.height<($('.steps,.metrics[data-rows="1"]',st)?.45:.6))bad.push(['Fill','The content uses '+Math.round((bot-top)/sb.height*100)+'% of the stage height. Add what is missing, or take a layout made for fewer points.']);
  }
  for(const [e,tr] of texts){const css=getComputedStyle(e),bg=ground(e,tr),c=rgb(css.color),fg=c.slice(0,3).map((v,i)=>v*c[3]+bg[i]*(1-c[3])),a=lum(fg),b=lum(bg),r=(Math.max(a,b)+.05)/(Math.min(a,b)+.05),need=roleOf(e)==='title'&&parseFloat(css.fontSize)>=60?3:4.5;if(!e.closest('.visual')&&r+1e-9<need){const theirs=pairTheirsAt(e,s,fg,bg);if(theirs)bad.push(['Contrast note',`Their pair: words are ${hex(fg)} on ${hex(bg)}, ${r.toFixed(1)}:1, under ${need}:1: "${quoteWords(e,40)}" (read from their file; a person decides).`]);else{bad.push(['Contrast',`Words are ${hex(fg)} on ${hex(bg)}, ${r.toFixed(1)}:1, under ${need}:1: "${quoteWords(e,40)}".`]);break}}}
  // A marked table cell is checked on its own: its fill and its words are our pairing, whatever the row around it holds.
  for(const cell of $$('.table :is(td,th).on,.table tr.on>:is(td,th)',s)){
    let done=false;
    for(const [e,tr] of textRects(cell)){
      const css=getComputedStyle(e),bg=ground(e,tr),c=rgb(css.color),fg=c.slice(0,3).map((v,i)=>v*c[3]+bg[i]*(1-c[3])),a=lum(fg),b=lum(bg),r=(Math.max(a,b)+.05)/(Math.min(a,b)+.05),need=4.5;
      if(r+1e-9>=need)continue;
      const theirs=pairTheirsAt(e,s,fg,bg),label=quoteWords(e,40);
      if(theirs)bad.push(['Contrast note',`Their pair in a marked table cell: words are ${hex(fg)} on ${hex(bg)}, ${r.toFixed(1)}:1, under ${need}:1: "${label}" (read from their file; a person decides).`]);
      else if(!bad.some(x=>x[0]==='Contrast'&&x[1].includes(label)))bad.push(['Contrast',`The marked table cell is ${hex(fg)} on ${hex(bg)}, ${r.toFixed(1)}:1, under ${need}:1: "${label}".`]);
      done=true;break;
    }
    if(done)break;
  }
  for(const g of $$('.fig',s)){
    if(g._bad||!$('svg',g)){bad.push(['Figure','The figure could not be drawn: '+(g._bad||'no data')+'.']);continue}
    if(!g.getAttribute('aria-label'))bad.push(['Figure','The figure needs an aria-label that says what it shows, with its numbers.']);
    if(/(?:NaN|Infinity)/.test($('svg',g).innerHTML))bad.push(['Figure','A chart value has no valid position.']);
    for(const m of labels(g))bad.push(['Figure',m]);
    const fc=figContrast(g,'canvas');if(fc&&!bad.some(x=>x[0]==='Contrast'&&x[1].startsWith('Words in the figure'))&&!bad.some(x=>x[0]==='Contrast note'&&x[1].includes('words in the figure'))){if(fc.theirs)bad.push(['Contrast note',`Their pair: words in the figure are ${hex(fc.fg)} on ${hex(fc.bg)}, ${fc.r.toFixed(1)}:1, under ${fc.need}:1: "${quoteWords(fc.text,30)}" (read from their file; a person decides).`]);else bad.push(['Contrast',`Words in the figure are ${hex(fc.fg)} on ${hex(fc.bg)}, ${fc.r.toFixed(1)}:1, under ${fc.need}:1: "${quoteWords(fc.text,30)}".`])}
  }
  if($('.fig:not([data-fig=map],[data-fig=loop],[data-fig=sequence],[data-fig=venn]),.table--data',s)&&!hasSource.has(s))bad.push(['Source','Say where the figures come from in a .source line.']);
  const sl=$('.foot .source',s);if(sl&&hasSource.has(s)&&!$('.cover',s)&&sl.getBoundingClientRect().height/k>parseFloat(getComputedStyle(sl).lineHeight)*1.6)bad.push(['Source','The source line runs past one line. Shorten it.']);
  for(const f of sourceFindings(s,''))bad.push(f);
  if($$('img',s).some(i=>!i.hasAttribute('alt')))bad.push(['Image','An image has no alt text.']);
  const left=[...s.childNodes].filter(n=>!(n.nodeType===1&&n.matches('style,script'))).map(n=>n.textContent).join(' ').match(/\{\{?[a-z][^{}"]{1,40}\}\}?/i);if(left&&!$('.fig',s))bad.push(['Draft','An authoring field is left: '+left[0]]);
  const lb=cssLabels(s);if(lb)bad.push(['Content',lb]);const allLines=textLines(s,true),it=italicHan(s,allLines);if(it)bad.push(['Italic',it]);
  const marked=$('.on,.em,.panel--deep,.tag--on,.row--on',s)||$$('.fig script',s).some(x=>/,\s*1\s*\]|"focus"|"on"/.test(x.textContent));// notes do not fail the check
  if(!marked&&!$('.figure-no',st)&&$('.table,.fig[data-fig=columns],.fig[data-fig=bars],.fig[data-fig=line]',st))bad.push(['Mark','Nothing in the table or chart is marked. When the claim rests on one row, cell, bar or line, mark it.']);
  // What the build found when it looked for this slide's numbers in the sections it cites.
  for(const f of man.numbers||[])if(f.id===s.dataset.slideId)bad.push(['Number',f.say]);
  for(const f of man.labels||[])if(f.id===s.dataset.slideId)bad.push(['Label',f.say]);
  for(const m of notDrawn(s))bad.push(['Not drawn',m]);
  if(sVis)s.style.visibility=sVis;else s.style.removeProperty('visibility');
  if(sTrans)s.style.transition=sTrans;else s.style.removeProperty('transition');
  return bad;
}

// Checks shared by the slides, the phone's column, the document and paper. They measure layout, not looks.
const col=c=>{if(!c)return null;c=c.trim();if(c==='none'||c==='transparent')return [0,0,0,0];let m=/^rgba?\(([^)]+)\)$/.exec(c);if(m){const p=m[1].split(/[\s,\/]+/).filter(Boolean).map(x=>x.endsWith('%')?+x.slice(0,-1)*2.55:+x);return [p[0],p[1],p[2],p[3]===undefined?1:p[3]]}m=/^color\(srgb ([^)]+)\)$/.exec(c);if(m){const p=m[1].trim().split(/\s+/).map(Number);return [p[0]*255,p[1]*255,p[2]*255,p[3]===undefined?1:p[3]]}m=/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c);if(m){const h=m[1];return h.length===3?[parseInt(h[0]+h[0],16),parseInt(h[1]+h[1],16),parseInt(h[2]+h[2],16),1]:[parseInt(h.slice(0,2),16),parseInt(h.slice(2,4),16),parseInt(h.slice(4,6),16),1]}const cv=col.cv||(col.cv=document.createElement('canvas').getContext('2d'));cv.fillStyle='#000';cv.fillStyle=c;const v=cv.fillStyle;if(v!==c)return col(v);return null};
const bgOf=el=>{const st=[];for(let n=el;n;n=n.parentElement){const c=col(getComputedStyle(n).backgroundColor);if(c&&c[3]>0){st.push(c);if(c[3]===1)break}}let a=[255,255,255];for(const c of st.reverse())a=a.map((v,i)=>c[i]*c[3]+v*(1-c[3]));return a};const hex=c=>'#'+c.slice(0,3).map(v=>Math.round(v).toString(16).padStart(2,'0')).join('');// colour as #rrggbb in a finding
const roleOf=e=>e.closest('.foot .no')?'page':e.closest('.foot,.tpl-label,.talk,.cover>.meta')?'footer':e.closest('h1,h2,h3,blockquote,.head')?'title':'body';
const pairMatch=(p,F,G)=>!!(p&&p.c===F&&p.g===G);
const pairFor=(e,s)=>{const kind=slideKind(s),p=TPL[kind],role=roleOf(e);if(role==='page'&&TPLX.page?.[kind])return TPLX.page[kind];return p?.[role]||(role==='page'?p?.footer:undefined)};
const KEYCARD='.panel--deep,.metric,.tag--on,.quad>.cell.on,.layer.on,.ring>.core,.app .go,.pin,.choices [aria-pressed=true],.option.on,.table tfoot .on';
// A pair whose colour and ground are both from their file is a note wherever the engine draws it; a chosen or ours side stays judged.
const pairTheirsAt=(e,s,fg,bg)=>{
  const F=hex(fg),G=hex(bg);
  if(e){
    const th=e.closest('.table thead th');
    if(th&&TPLX.tableHead&&TPLX.tableHead.c===F&&(!TPLX.tableHead.g||TPLX.tableHead.g===G))return !!TPLX.tableHead.t;
    if(e.closest(KEYCARD)){const kc=TPLX.keyCard||{};for(const p of [kc.ink,kc.em])if(p&&p.c===F)return !!p.t}
    if(e.closest('.tpl-fixed')){for(const p of TPLX.fixed?.[slideKind(s)]||[])if(p.c===F)return !!p.t}
    if(e.closest('.em')){const p=TPLX.emphasis?.[slideKind(s)];if(p&&p.c===F)return !!p.t}
  }
  const p=pairFor(e,s);
  if(pairMatch(p,F,G))return !!p.t;
  return false;
};
const pairTheirs=(s,fg,bg)=>{if(!s)return false;const F=hex(fg),G=hex(bg),kind=slideKind(s),p=TPL[kind];if(p&&Object.values(p).some(x=>x.t&&pairMatch(x,F,G)))return true;if(pairMatch(TPLX.page?.[kind],F,G))return !!TPLX.page[kind].t;return false};
function figContrast(g,surface){
  const svg=$('svg',g);if(!svg)return null;const base=bgOf(g),shapes=$$('rect,circle,ellipse,polygon,path',svg).map(e=>{const c=col(getComputedStyle(e).fill);return c&&c[3]?[e,e.getBoundingClientRect(),c,parseFloat(getComputedStyle(e).opacity)||1]:null}).filter(Boolean);
  for(const t of $$('text',svg)){if(!t.textContent.trim())continue;const r=t.getBoundingClientRect();if(!r.width)continue;const cx=r.left+r.width/2,cy=r.top+r.height/2;let bg=base;
    for(const [e,b,c,op] of shapes){if(!(e.compareDocumentPosition(t)&Node.DOCUMENT_POSITION_FOLLOWING))continue;if(cx<Math.min(b.left,b.right)||cx>Math.max(b.left,b.right)||cy<Math.min(b.top,b.bottom)||cy>Math.max(b.top,b.bottom))continue;const cc=[c[0],c[1],c[2],c[3]*op];bg=bg.map((v,i)=>cc[i]*cc[3]+v*(1-cc[3]))}
    const tc=col(getComputedStyle(t).fill);if(!tc)continue;const fg=tc.slice(0,3).map((v,i)=>v*tc[3]+bg[i]*(1-tc[3])),a=lum(fg),b=lum(bg),ratio=(Math.max(a,b)+.05)/(Math.min(a,b)+.05),need=surface==='canvas'&&parseFloat(getComputedStyle(t).fontSize)>=60?3:4.5;
    if(ratio<need)return {r:ratio,need,text:quoteWords(t),fg,bg,theirs:pairTheirs(g.closest('.slide'),fg,bg)}}
  return null;
}
// One line of text with its parent and the rectangle it actually paints in.
function textLines(root,svg=false){
  const out=[],w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);let n;
  while(n=w.nextNode()){const p=n.parentElement;if(!p||!n.textContent.trim()||p.closest('script,style,.notes,summary,.sr'))continue;
    if(!svg&&p.closest('svg'))continue;if(p.closest('thead')&&getComputedStyle(p.closest('thead')).position==='absolute')continue;
    let cut=false;for(let a=p;a&&a!==root;a=a.parentElement)if(getComputedStyle(a).clipPath!=='none'){cut=true;break}if(cut)continue;
    const range=document.createRange();range.selectNodeContents(n);
    for(const b of range.getClientRects())if(b.width>0&&b.height>0)out.push([p,b,n.textContent.trim()])}
  return out;
}
const hits=(a,b,m=2)=>Math.min(a.right,b.right)-Math.max(a.left,b.left)>m&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>m;
const collide=(a,b)=>{const w=Math.min(a.right,b.right)-Math.max(a.left,b.left),h=Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top);return w>3&&h>3&&w*h>.1*Math.min(a.width*a.height,b.width*b.height)};
// A source line is read even where a learned look clips it to its one-line box.
function sourceTextLines(root){
  const out=[],w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);let n;
  while(n=w.nextNode()){const p=n.parentElement;if(!p||!n.textContent.trim()||p.closest('script,style,.notes,summary,.sr'))continue;
    const range=document.createRange();range.selectNodeContents(n);
    for(const b of range.getClientRects())if(b.width>0&&b.height>0)out.push([p,b,n.textContent.trim()])}
  return out;
}
// Whether a painted box is stacked above the source line in the slide's painting order.
function paintedAbove(el,src){
  const cs=getComputedStyle(el),sc=getComputedStyle(src),ez=cs.zIndex==='auto'?null:parseInt(cs.zIndex),sz=sc.zIndex==='auto'?0:parseInt(sc.zIndex)||0;
  if(ez!==null&&!Number.isNaN(ez)){if(ez<0)return false;if(ez>sz)return true;if(ez<sz)return false}
  const positioned=n=>{for(let a=n;a&&!a.matches?.('.slide');a=a.parentElement)if(getComputedStyle(a).position!=='static')return a;return null};
  const pe=positioned(el),ps=positioned(src);
  if(pe&&!ps)return true;if(!pe&&ps)return false;
  const ea=pe||el,sa=ps||src;if(ea===sa)return false;
  return !!(sa.compareDocumentPosition(ea)&Node.DOCUMENT_POSITION_FOLLOWING);
}
// What is wrong with a source line: it runs across other words, or a shape covers it or hides it.
// Whether a source line the author wrote is hidden by a style, in its own element or an ancestor up to the slide.
function sourceHidden(slide,src){
  const was=slide.classList.contains('active'),prev=slide.style.getPropertyValue('transition'),prio=slide.style.getPropertyPriority('transition');
  slide.style.setProperty('transition','none','important');if(!was)slide.classList.add('active');
  let hidden=false;
  try{
    for(let el=src;el;el=el.parentElement){
      const cs=getComputedStyle(el);
      if(cs.display==='none'||cs.opacity==='0'){hidden=true;break}
      if(cs.visibility==='hidden'||cs.visibility==='collapse'){
        if(el===slide){if(was){hidden=true;break}}
        else{const ps=el.parentElement?getComputedStyle(el.parentElement).visibility:'visible';if(ps!=='hidden'&&ps!=='collapse'){hidden=true;break}}
      }
      if(el===slide)break;
    }
  }finally{
    if(!was)slide.classList.remove('active');
    if(prev)slide.style.setProperty('transition',prev,prio);else slide.style.removeProperty('transition');
  }
  if(!hidden&&!sourceTextLines(src).length)hidden=true;
  return hidden;
}
function sourceFindings(root,prefix){
  const pre=prefix?prefix+', ':'',out=[];let note=null;
  const slide=root.matches?.('.slide')?root:root.closest?.('.slide');if(!slide)return out;
  for(const src of $$('.source',slide)){
    if(src.hasAttribute('data-foot-chapter'))continue;
    if(!src.textContent.trim()||src.closest('script,style,.notes,details,summary,.sr'))continue;
    if(sourceHidden(slide,src)){out.push(['Source',`${pre}the source line is not shown: "${quoteWords(src,30)}".`]);continue}
    const cs=getComputedStyle(src);
    const sLines=sourceTextLines(src);if(!sLines.length)continue;
    const other=textLines(slide).filter(([p])=>!src.contains(p)&&!p.contains(src));
    if(!note){let hit=null;
      for(const [,a] of sLines)for(const [,b,tb] of other){
        const w=Math.min(a.right,b.right)-Math.max(a.left,b.left),h=Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top);
        if(w>3&&h>3&&w*h>.1*Math.min(a.width*a.height,b.width*b.height)&&(!hit||w*h>hit.area))hit={area:w*h,w,h,tb};
      }
      if(hit)note=['Overlap',`${pre}the source line overlaps text "${quoteWords(hit.tb,30)}" by ${Math.round(hit.w)} x ${Math.round(hit.h)} px: "${quoteWords(src,30)}".`];
    }
    if(note)break;
    // A logo of theirs that covers the source line, even when the words are painted above it.
    const logoHit=(()=>{
      for(const lg of $$('.tpl-logo',slide)){
        if(lg.contains(src)||src.contains(lg))continue;
        const inner=$(':scope>img,:scope>svg,:scope>span',lg)||lg,b=inner.getBoundingClientRect();
        if(!b.width||!b.height)continue;
        for(const [,a] of sLines){
          const w=Math.min(a.right,b.right)-Math.max(a.left,b.left),h=Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top);
          if(w>3&&h>3&&w*h>.05*Math.min(a.width*a.height,b.width*b.height))return {w,h};
        }
      }
      return null;
    })();
    if(logoHit){note=['Overlap',`${pre}the source line overlaps their logo by ${Math.round(logoHit.w)} x ${Math.round(logoHit.h)} px: "${quoteWords(src,30)}".`];break}
    const srcColor=rgb(cs.color),slideBg=rgb(getComputedStyle(slide).backgroundColor);
    let covered=null;
    for(const el of $$('*',slide)){
      if(el===slide||el===src||el.contains(src)||src.contains(el))continue;
      if(el.closest('script,style,.notes,details,summary,.sr'))continue;
      const ecs=getComputedStyle(el),bgc=rgb(ecs.backgroundColor),pic=el.matches('img,svg,canvas,video');
      const hasBg=bgc[3]>0,hasImage=ecs.backgroundImage!=='none';
      if(!hasBg&&!hasImage&&!pic)continue;
      const b=el.getBoundingClientRect();if(!b.width||!b.height)continue;
      for(const [,a] of sLines){
        const w=Math.min(a.right,b.right)-Math.max(a.left,b.left),h=Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top);
        if(!(w>3&&h>3))continue;
        const name=hasBg?`shape ${hex(bgc)}`:pic&&el.tagName==='IMG'?'picture':'shape';
        if(paintedAbove(el,src)){if(!covered||w*h>covered.area)covered={area:w*h,w,h,name};}
        else if(hasBg&&!el.matches('.tpl-shape,.tpl-picture')){
          // A content shape below the source can still hide it: compare the source's ink with what sits under that part of the line.
          const base=slideBg[3]>=1?slideBg.slice(0,3):[255,255,255];
          const bg=bgc[3]>=1?bgc.slice(0,3):bgc.slice(0,3).map((v,i)=>v*bgc[3]+base[i]*(1-bgc[3]));
          const fg=srcColor.slice(0,3).map((v,i)=>v*srcColor[3]+bg[i]*(1-srcColor[3]));
          const la=lum(fg),lb=lum(bg),ratio=(Math.max(la,lb)+.05)/(Math.min(la,lb)+.05);
          if(ratio+1e-9<4.5&&(!covered||w*h>covered.area))covered={area:w*h,w,h,name};
        }
      }
    }
    if(covered){out.push(['Overlap',`${pre}the source line is covered by a ${covered.name} by ${Math.round(covered.w)} x ${Math.round(covered.h)} px: "${quoteWords(src,30)}".`]);break}
  }
  if(note)out.push(note);
  return out;
}
// A mark or label laid over a title, or text painted over another run of text.
function overMark(root,prefix=''){
  const pre=prefix?prefix+', ':'';
  const titles=$$('.head h2,.cover h1,.statement h1,.section h1,.quote blockquote',root),lines=textLines(root).filter(([p])=>getComputedStyle(p).visibility!=='hidden');
  for(const t of titles){const tr=textLines(t).map(x=>x[1]),tt=quoteWords(t);if(!tr.length)continue;
    for(const [p,b,tx] of lines)if(!t.contains(p)&&!p.contains(t)&&tr.some(a=>collide(a,b)))return `${pre}A mark or label sits over the title "${quoteWords(tt,40)}": "${quoteWords(tx,30)}".`;
    for(const el of $$('svg,img,.tag,.pin,.figure-no,.kicker,.chip,.chips span',root)){if(t.contains(el)||el.contains(t)||el.closest('.visual,.tpl-picture'))continue;const cs=getComputedStyle(el);if(cs.visibility==='hidden'||cs.display==='none')continue;const b=el.getBoundingClientRect();if(b.width&&b.height&&tr.some(a=>collide(a,b)))return `${pre}A mark or label sits over the title "${quoteWords(tt,40)}"${el.textContent.trim()?': "'+quoteWords(el,30)+'"':''}.`}}
  return '';
}
// A printed rule or border that crosses a word: a line whose box runs through the middle of a text line.
function ruleCrossesWords(root,prefix=''){
  const pre=prefix?prefix+', ':'',lines=textLines(root),k=(root.getBoundingClientRect().width||1440)/1440;
  for(const el of $$('*',root)){
    if(el.closest('script,style,.notes,details,summary,.sr'))continue;
    const cs=getComputedStyle(el);if(cs.display==='none'||cs.visibility==='hidden'||cs.opacity==='0')continue;
    const b=el.getBoundingClientRect();if(!b.width||!b.height)continue;
    const edges=[];
    const add=(l,t,r,bo,axis)=>{if(r-l>.5&&bo-t>.5)edges.push({l,t,r,bo,axis})};
    const bw=[parseFloat(cs.borderTopWidth)||0,parseFloat(cs.borderRightWidth)||0,parseFloat(cs.borderBottomWidth)||0,parseFloat(cs.borderLeftWidth)||0];
    const bc=[col(cs.borderTopColor),col(cs.borderRightColor),col(cs.borderBottomColor),col(cs.borderLeftColor)];
    const bs=[cs.borderTopStyle,cs.borderRightStyle,cs.borderBottomStyle,cs.borderLeftStyle];
    const solid=i=>bw[i]>0&&bc[i]&&bc[i][3]>0&&bs[i]!=='none'&&bs[i]!=='hidden';
    if(solid(0))add(b.left,b.top,b.right,b.top+bw[0]*k,'h');
    if(solid(2))add(b.left,b.bottom-bw[2]*k,b.right,b.bottom,'h');
    if(solid(3))add(b.left,b.top,b.left+bw[3]*k,b.bottom,'v');
    if(solid(1))add(b.right-bw[1]*k,b.top,b.right,b.bottom,'v');
    const bgc=col(cs.backgroundColor);
    if(bgc&&bgc[3]>0){if(b.height<=5&&b.width>=12)add(b.left,b.top,b.right,b.bottom,'h');if(b.width<=5&&b.height>=12)add(b.left,b.top,b.right,b.bottom,'v')}
    for(const e of edges)for(const [,tr,tx] of lines){
      if(e.axis==='h'){const y=(e.t+e.bo)/2,w=Math.min(e.r,tr.right)-Math.max(e.l,tr.left);if(y>tr.top+1&&y<tr.bottom-1&&w>4)return `${pre}a rule crosses words: "${quoteWords(tx,30)}".`}
      else{const x=(e.l+e.r)/2,h=Math.min(e.bo,tr.bottom)-Math.max(e.t,tr.top);if(x>tr.left+1&&x<tr.right-1&&h>4)return `${pre}a rule crosses words: "${quoteWords(tx,30)}".`}
    }
  }
  return '';
}
// CSS content writes a label where the check cannot read it: only the deck's own style sheets are at fault; the engine's labels are known.
const engineStyle=$$('head style').find(s=>s.id!=='zz-offline-fonts');
function cssLabels(root){
  for(const sheet of document.styleSheets){if(sheet.ownerNode===engineStyle||['zz-offline-fonts','zz-print-check'].includes(sheet.ownerNode?.id))continue;
    const rules=[];try{const walk=rs=>{for(const r of rs){if(r.type===4)walk(r.cssRules);else if(r.type===1&&r.style&&r.style.content)rules.push(r)}};walk(sheet.cssRules)}catch{continue}
    for(const r of rules){const c=r.style.content.trim();if(!c||['none','normal','""',"''"].includes(c))continue;const sel=r.selectorText.replace(/::?(?:before|after)\b/gi,'').trim();if(!sel)continue;try{if(root.querySelector(sel))return `A label is written by CSS content, which the check cannot read: "${quoteWords(c.replace(/^["']|["']$/g,''),40)}".`}catch{}}}
  return '';
}
function italicHan(root,lines){for(const [p,,tx] of lines)if(/[\u3400-\u9fff]/.test(tx)&&/italic|oblique/i.test(getComputedStyle(p).fontStyle))return `Chinese text is set in italic: "${quoteWords(tx,40)}".`;return ''}
// A document table wider than its box is a false fault on screen only when its box really scrolls and can take the keyboard focus.
function tableScrolls(box,o){
  if(!box||o.surface==='print')return false;
  const cs=getComputedStyle(box);
  if(!/(auto|scroll)/.test(cs.overflowX)||box.scrollWidth<=box.clientWidth+1)return false;
  if(!(box.tabIndex>=0)||cs.display==='none'||cs.visibility==='hidden'||box.closest('[inert]'))return false;
  const table=$('table',box);
  return !!(table&&table.getBoundingClientRect().width>box.clientWidth+.5);
}
// What is wrong with one block of a surface: anything leaving its box or overlapping, figure labels, contrast, CSS labels and italic Chinese.
function surfaceBad(root,prefix,o){
  const bad=[],box=root.getBoundingClientRect(),lines=textLines(root),say=m=>bad.push(m),scrollBoxes=new Set();
  if(o.kind==='doc')for(const tb of $$('.doc-table',root))if(tableScrolls(tb,o)){
    scrollBoxes.add(tb);say(['Fit note',`${prefix}, the table scrolls sideways; every column can be reached.`]);
  }
  for(const [p,r,tx] of lines){const c=(o.kind==='slide'?p.closest('.panel,.app,.cell,.layer,.core,.step,td,th,.row,.metric,.option,.shot,.quad>.cell,.ring'):p.closest('.callout,.doc-table,.doc-code,.doc-fig,pre,.form-cards>li,.form-rows>li,.form-steps>li'))?.getBoundingClientRect()||box;
    const over=r.left<c.left-2||r.right>c.right+2||r.top<c.top-2||r.bottom>c.bottom+2||r.left<box.left-2||r.right>box.right+2||r.top<box.top-2||r.bottom>box.bottom+2;
    if(over){const tb=o.kind==='doc'?p.closest('.doc-table'):null;if(tb&&scrollBoxes.has(tb)&&r.top>=c.top-2&&r.bottom<=c.bottom+2&&r.top>=box.top-2&&r.bottom<=box.bottom+2)continue;
      say(['Fit',`${prefix}, text leaves its box: "${quoteWords(tx,50)}".`]);break}}
  for(const el of $$('svg,img',root)){if(el.closest('.notes,details'))continue;const r=el.getBoundingClientRect();if(!r.width||!r.height)continue;const c=el.closest('.doc-fig,.fig,.shot,.panel,.app,.cell')?.getBoundingClientRect()||box;
    if(r.left<c.left-2||r.right>c.right+2||r.top<c.top-2||r.bottom>c.bottom+2){say(['Fit',`${prefix}, a ${el.tagName==='IMG'?'picture':'figure'} leaves its box.`]);break}}
  const blocks=lines.map(([p])=>p.closest('h1,h2,h3,h4,h5,h6,p,li,td,th,blockquote,figcaption'));
  outer:for(let i=0;i<lines.length;i++)for(let j=i+1;j<lines.length;j++){const [p,a,ta]=lines[i],[q,b,tb]=lines[j];if(p===q||(blocks[i]&&blocks[i]===blocks[j]))continue;const w=Math.min(a.right,b.right)-Math.max(a.left,b.left),h=Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top);
    if(w>3&&h>3&&w*h>(o.surface==='print'?.1:.25)*Math.min(a.width*a.height,b.width*b.height)){say(['Overlap',`${prefix}, two pieces of text overlap: "${quoteWords(ta,30)}" and "${quoteWords(tb,30)}".`]);break outer}}
  if(o.surface==='print'){
    const om=overMark(root,prefix);if(om&&!bad.some(x=>x[0]==='Overlap'&&x[1]===om))say(['Overlap',om]);
    const rc=ruleCrossesWords(root,prefix);if(rc&&!bad.some(x=>x[0]==='Overlap'&&x[1]===rc))say(['Overlap',rc]);
  }
  if(!bad.some(x=>x[0]==='Overlap'))outer2:for(const [,a,ta] of lines)for(const el of $$('svg,img',root)){if(el.closest('.notes,details,.tpl-picture')||(o.kind==='slide'&&el.closest('.slide.full>.visual')))continue;const b=el.getBoundingClientRect();if(!b.width||!b.height||!hits(a,b,3))continue;say(['Overlap',`${prefix}, text overlaps a picture or figure: "${quoteWords(ta,30)}".`]);break outer2}
  if(o.kind==='slide')for(const f of frameOverlap(root,prefix))if(!bad.some(x=>x[0]===f[0]&&x[1]===f[1]))bad.push(f);
  if(o.kind==='slide'){const nm=nightMarkFinding(root,prefix);if(nm&&!bad.some(x=>x[0]===nm[0]&&x[1]===nm[1]))bad.push(nm)}
  if(o.kind==='slide'){const nl=nearLogoFinding(root,prefix);if(nl&&!bad.some(x=>x[0]==='Overlap'&&/their logo|picture or figure/.test(x[1])))bad.push(nl)}
  if(o.kind==='slide')for(const f of closingCardFindings(root,prefix))if(!bad.some(x=>x[0]===f[0]&&x[1]===f[1]))bad.push(f);
  if(o.kind==='slide')for(const f of sourceFindings(root,prefix))if(!bad.some(x=>x[0]===f[0]&&x[1]===f[1]))bad.push(f);
  for(const g of $$('.fig,.doc-fig',root)){if(!$('svg',g))continue;const m=labels(g)[0];if(m){say(['Figure',`${prefix}, ${m.charAt(0).toLowerCase()+m.slice(1)}`]);break}}
  let figNote=false;for(const g of $$('.fig,.doc-fig',root)){const c=figContrast(g,o.surface);if(!c)continue;if(c.theirs){if(!figNote){say(['Contrast note',`Their pair: ${prefix.charAt(0).toLowerCase()+prefix.slice(1)}, words in the figure are ${hex(c.fg)} on ${hex(c.bg)}, ${c.r.toFixed(1)}:1, under ${c.need}:1: "${quoteWords(c.text,30)}" (read from their file; a person decides).`]);figNote=true}continue}say(['Contrast',`${prefix}, words in the figure are ${hex(c.fg)} on ${hex(c.bg)}, ${c.r.toFixed(1)}:1, under ${c.need}:1: "${quoteWords(c.text,30)}".`]);break}
  const lb=cssLabels(root);if(lb)say(['Content',`${prefix}, ${lb.charAt(0).toLowerCase()+lb.slice(1)}`]);
  const it=italicHan(root,lines.concat(textLines(root,true)));if(it)say(['Italic',`${prefix}, ${it}`]);
  return bad;
}
const SURF={canvas:{w:1440,h:810},phone:{w:390,h:844},doc1180:{w:1180,h:1000},doc820:{w:820,h:1000},printHandout:{w:680,h:1000},printSlides:{w:1440,h:810}};
const secInfo=r=>{const h=r.matches('.doc-tile')?null:$(':scope>.sec-head :is(h1,h2,h3,h4,h5,h6)',r)||$('h1,h2,h3,h4,h5,h6',r),hc=h?h.cloneNode(true):null;hc?.querySelectorAll('.cite').forEach(x=>x.remove());return {name:hc?hc.textContent.trim():(doc?.dataset.title||man.doc?.title||man.name),anchor:h&&h.id&&h.id.startsWith('doc-')?h.id.slice(4):null}};
function printCss(on){
  let s=$('#zz-print-check');if(!on){s?.remove();return}if(s)return;let css='';const walk=rs=>{for(const r of rs)if(r.type===4&&/print/i.test(r.media.mediaText))for(const x of r.cssRules)css+=x.cssText+'\n'};
  for(const sh of document.styleSheets){if(sh.ownerNode?.id==='zz-print-check')continue;try{walk(sh.cssRules)}catch{}}
  s=document.createElement('style');s.id='zz-print-check';s.textContent=css;document.body.append(s);
}
function runSurface(id){
  const out={deckSurface:id,slides:[],sections:[]},rows=()=>slides.map((s,i)=>({n:i+1,id:s.dataset.slideId,title:title(s),bad:[]}));
  if(id==='canvas'){if(view!=='deck')open(slideHash());if(mode!=='slide')setMode('slide');out.slides=slides.map((s,i)=>({n:i+1,id:s.dataset.slideId,title:title(s),bad:check(s)}));
    const repeat=repetitionFindings(slides,slides.map(s=>compositionOf(s)));
    repeat.forEach((list,i)=>{if(list.length)out.slides[i].bad.push(...list)});
    return out}
  if(id==='phone'){if(view!=='deck')open(slideHash());if(mode!=='reading')setMode('reading',0);out.slides=slides.map((s,i)=>({n:i+1,id:s.dataset.slideId,title:title(s),bad:surfaceBad(s,'In the phone column',{kind:'slide',surface:'phone'})}));return out}
  if(id==='doc1180'||id==='doc820'){if(!doc)return out;if(view!=='doc')open('#/doc');const label=`In the document at ${SURF[id].w} wide`;for(const r of $$('#doc>.doc-tile,#doc>.sec',doc)){const bad=surfaceBad(r,label,{kind:'doc',surface:'doc'});if(bad.length)out.sections.push({...secInfo(r),bad})}return out}
  if(id==='printSlides'){if(view!=='deck')open(slideHash());if(mode!=='slide')setMode('slide');printCss(true);drawFigures();out.slides=slides.map((s,i)=>({n:i+1,id:s.dataset.slideId,title:title(s),bad:surfaceBad(s,'In the printed slides',{kind:'slide',surface:'print'})}));printCss(false);return out}
  if(id==='printHandout'){if(!doc)return out;if(view!=='doc')open('#/doc');printCss(true);drawFigures();D.figures(true);out.slides=slides.map((s,i)=>({n:i+1,id:s.dataset.slideId,title:title(s),bad:surfaceBad(s,'In the print handout',{kind:'slide',surface:'print'})}));for(const r of $$('#doc>.doc-tile,#doc>.sec',doc)){const bad=surfaceBad(r,'In the print handout',{kind:'doc',surface:'print'});if(bad.length)out.sections.push({...secInfo(r),bad})}printCss(false);return out}
  return out;
}
// A slide's composition: the layout it takes, named by the layout or figure type the layouts command prints.
function compositionOf(s){
  const st=$('.stage',s);if(!st)return 'empty';
  if($('.cover',s))return 'cover';
  if(s.matches('.bleed'))return 'cover-picture';
  if(s.matches('.full'))return 'picture-full';
  if($('.section',st))return 'section';
  if($('.statement',st))return 'statement';
  if($('.quote',st))return 'quote';
  if($('.finding',st))return 'finding';
  if($('.verdict',st))return 'verdict';
  if($('.options',st))return 'options';
  if($('.quad',st))return 'quadrant';
  if($('.layers',st))return 'layers';
  if($('.rings',st))return 'rings';
  if($('.timeline',st))return 'timeline';
  if($('.steps',st))return $('.steps--stages',st)?'roadmap':'process';
  if($('.shots',st))return 'shots';
  if($('.rows',st))return 'reasons';
  if($('.metrics',st))return 'figures';
  if($('table',st)){
    if($('.table--data',st)&&!$('.table--fill',st))return 'scorecard';
    if($('.table--data',st))return $$('thead th.c',st).length>=2?'coverage':'records';
    return $$('thead th.c',st).length?'owners':'risks';
  }
  const fig=$('.fig',st);
  if(fig){
    const type=fig.getAttribute('data-fig')||'';
    if($('.split',st)){
      if(type==='radar')return 'profiles';
      if(type==='dots')return 'dots';
      if($('.app',st))return 'screen';
      return 'split';
    }
    const map={columns:'columns',bars:'ranking',grouped:'groups',stacked:'shares',waterfall:'bridge',line:'trend',scatter:'scatter',heat:'heat',dots:'dots',funnel:'funnel',radar:'profiles',gantt:'gantt',map:'lanes',sequence:'sequence',loop:'loop',venn:'overlap'};
    return map[type]||type||'figure';
  }
  if($('.split',st)){
    if($('.panel--deep',st))return 'answer';
    if($('.app',st))return 'screen';
    if($('.figure-no',st))return 'one-figure';
    if($('.rings',st)||$('.ring',st))return 'rings';
    return 'split';
  }
  const first=st.firstElementChild;
  return first?(first.classList[0]||first.tagName.toLowerCase()):'empty';
}
function joinNumbers(nums){return nums.length<2?String(nums[0]??''):nums.slice(0,-1).join(', ')+' and '+nums[nums.length-1]}
function repetitionFindings(all,comps){
  // The backup slides are looked up one at a time, so their compositions are not compared.
  const out=all.map(()=>[]),slides=all.slice(0,main),n=slides.length;
  if(n<3)return out;
  const excluded=slides.map((_,i)=>{
    const c=comps[i];
    const closing=i===n-1&&(c==='statement'||c==='verdict'||c==='closing');
    return i===0||c==='cover'||c==='cover-picture'||c==='section'||closing;
  });
  const body=slides.map((_,i)=>i).filter(i=>!excluded[i]);
  const limit=Math.max(2,Math.ceil(body.length/3));
  const by=new Map();
  for(const i of body){const c=comps[i];if(!c)continue;(by.get(c)||by.set(c,[]).get(c)).push(i)}
  for(const [c,list] of by){
    if(list.length>limit){
      const msg=`Slides ${joinNumbers(list.map(i=>i+1))} use the same composition (${c}) on ${list.length} of ${body.length} content slides. Run npx zz-deck layouts and give each claim the layout it needs; merge slides that say the same thing.`;
      for(const i of list)out[i].push(['Repeat',msg]);
    }
  }
  for(let i=0;i<n;){
    if(excluded[i]){i++;continue}
    const c=comps[i];let j=i+1;
    while(j<n&&!excluded[j]&&comps[j]===c)j++;
    const len=j-i;
    if(c&&len>=3){
      const nums=slides.slice(i,j).map((_,k)=>i+k+1);
      const msg=`Slides ${joinNumbers(nums)} use the same composition (${c}) on ${len===3?'three slides':len+' slides'} in a row. Run npx zz-deck layouts and vary the layout where the claim asks for another.`;
      for(let k=i;k<j;k++)if(!out[k].some(x=>x[0]==='Repeat'&&x[1].includes('in a row')))out[k].push(['Repeat',msg]);
    }
    i=j;
  }
  return out;
}
const surfaceCache=new Map();
function surfaceResults(){
  if(surfaceCache.has('all'))return surfaceCache.get('all');const ids=Object.keys(SURF).filter(id=>doc||!['doc1180','doc820','printHandout'].includes(id));
  const p=new Promise(resolve=>{
    const got={},list=[];let left=ids.length;
    const on=e=>{const d=e.data;if(!d||typeof d!=='object'||!d.deckSurface||!ids.includes(d.deckSurface)||got[d.deckSurface])return;got[d.deckSurface]=d;if(--left===0){removeEventListener('message',on);for(const f of list)f.remove();resolve(got)}};
    addEventListener('message',on);const u=new URL(location.href);u.hash='';
    for(const id of ids){const s=SURF[id];u.search='?surface='+id;const f=document.createElement('iframe');f.setAttribute('aria-hidden','true');f.tabIndex=-1;f.style.cssText=`position:fixed;left:-20000px;top:0;border:0;pointer-events:none;opacity:0;width:${s.w}px;height:${s.h}px`;f.src=u.href;document.body.append(f);list.push(f)}
  });
  surfaceCache.set('all',p);return p;
}
let checkPromise=null;
function checkResults(){
  if(checkPromise)return checkPromise;
  return checkPromise=surfaceResults().then(surfs=>{const rows=surfs.canvas.slides.map((s,i)=>({i,bad:[...s.bad]}));
    for(const id of ['phone','printHandout','printSlides'])for(const sl of surfs[id]?.slides||[])for(const x of sl.bad||[]){const t=rows[sl.n-1];if(t&&!t.bad.some(y=>y[0]===x[0]&&y[1]===x[1]))t.bad.push(x)}
    const sections=[],map=new Map();
    for(const id of ['doc1180','doc820','printHandout'])for(const sec of surfs[id]?.sections||[]){const k=sec.anchor||sec.name;let e=map.get(k);if(!e){e={name:sec.name,anchor:sec.anchor,bad:[]};map.set(k,e);sections.push(e)}for(const x of sec.bad)if(!e.bad.some(y=>y[0]===x[0]&&y[1]===x[1]))e.bad.push(x)}
    return {slides:rows,sections}});
}
const W=words;
if(man.guide)W.overview='Layouts';
const frames=slides.map(s=>s.parentElement), last=slides.length-1;
const svg=k=>viewerIcons[k];
const keys={menu:'?',prev:'ArrowLeft',next:'ArrowRight',overview:'O',read:'V',present:'P',notes:'N',contents:'M',guide:'G',doc:'D',remarks:'R',home:'Escape',close:'Escape'};
// A hint names its key as the ? list does: arrows and Esc, the same in both languages.
const keyName=k=>({ArrowLeft:'\u2190',ArrowRight:'\u2192',Escape:'Esc'})[k]||k;
// A control carries its key on its face, so nobody looks a key up for what is already on the screen.
const cap=a=>({contents:'M',notes:'N',remarks:'R',guide:'G',doc:'D',present:'P',overview:'O',menu:'?'})[a];
const face=(act,label)=>svg(label)+(['prev','next','close'].includes(act)?'':`<span>${W[label]}</span>`)+(cap(act)?`<kbd>${cap(act)}</kbd>`:'');
const btn=(act,label=act)=>`<button data-do="${act}" aria-keyshortcuts="${keys[act]}" aria-label="${W[label]}" title="${W[label]} (${keyName(keys[act])})">${face(act,label)}</button>`;
const bar=document.createElement('nav'),side=document.createElement('aside');
bar.id='bar';bar.setAttribute('aria-label',W.controls);
const helper=man.guide?'guide':slides.some(s=>$('.notes',s))?'notes':null;
// The bar holds what the view needs. At its start, the panel's tabs and the way back; in the middle, moving;
// at its end, the other view and the show. Everything else is behind ?.
bar.innerHTML=`<div class="identity">${btn('contents')}${helper?btn(helper):''}${man.guide?'':`<button data-do="remarks" aria-keyshortcuts="R" aria-label="${W.remarks}" title="${W.remarks} (R)">${svg('remarks')}<span></span><kbd>R</kbd></button>`}${doc?`<button data-do="home"><strong>${esc(man.name)}</strong></button>`:`<strong>${esc(man.name)}</strong>`}</div>
<div class="pager">${btn('prev')}<span id="count"></span>${btn('next')}</div>
<div class="tools">${man.guide?btn('overview'):''}${doc?btn('doc'):''}${btn('present')}${btn('menu')}</div>`;
side.id='side';side.hidden=true;
// The line at the head of the bar is the whole talk or the whole document, one piece a slide or a section. The light stands where the reader is.
bar.insertAdjacentHTML('afterbegin','<span id="trail" aria-hidden="true"></span>');
const trailEl=bar.firstElementChild;let trailNow=null;
function trail(weights,done){
  trailNow=[weights,done];
  if(trailEl.children.length!==weights.length+1){
    trailEl.innerHTML=weights.map(w=>`<i style="flex-grow:${Math.max(w,.001)}"></i>`).join('')+`<b>${light('t')}</b>`;
    trailEl.dataset.pieces=weights.length>120?'many':weights.length>48?'more':'few';
  }
  let k=0;
  weights.forEach((w,i)=>{trailEl.children[i].style.setProperty('--f',done[i]);if(done[i]>0)k=i});
  const p=trailEl.children[k];
  trailEl.lastElementChild.style.transform=`translateX(${p.offsetLeft+p.offsetWidth*done[k]}px)`;
}
addEventListener('resize',()=>{if(trailNow)trail(...trailNow)});
document.body.append(bar,side);
const control=a=>$(`button[data-do="${a}"]`,bar);
const live=document.createElement('span');live.className='sr';live.setAttribute('aria-live','polite');bar.append(live);
const copyLabel=(act,name)=>{
  const b=control(act);
  if(b.getAttribute('aria-label')===W[name])return;
  b.setAttribute('aria-label',W[name]);b.title=W[name]+' ('+keyName(keys[act])+')';
  b.innerHTML=face(act,name);
};
// Previous and Next name the step in the view they are in: slides or the document.
// W.prev and W.next stay the slide words; the document view uses its own words instead of overwriting them.
const stepLabel=v=>{
  for(const a of ['prev','next']){
    const w=v==='doc'?W[a+'Doc']:W[a],b=control(a);
    b.setAttribute('aria-label',w);b.title=`${w} (${keyName(keys[a])})`;
  }
};
let at=0,mode='slide',tab='contents',opener=null,query='',pending=false,measured=false;
// A panel opened by a key takes the focus and gives it back when it closes. One opened by a pointer does neither.
let keyed=false;
addEventListener('keydown',()=>{keyed=true},true);addEventListener('pointerdown',()=>{keyed=false},true);
/*DOOR*/
const library=document.createElement('nav');
let subset=null;
if(man.guide){
  const names=['All',...new Set(slides.map(s=>s.dataset.chapter))];
  library.id='library';library.setAttribute('aria-label','Choose a layout by purpose');
  library.innerHTML=names.map((name,i)=>`<button aria-pressed="${i===0}">${esc(name)}</button>`).join('');
  stage.before(library);
  library.onclick=e=>{
    const k=[...library.children].indexOf(e.target);if(k<0)return;
    subset=k?slides.map((s,i)=>s.dataset.chapter===names[k]?i:-1).filter(i=>i>=0):null;
    [...library.children].forEach((b,i)=>b.setAttribute('aria-pressed',k===i));
    frames.forEach((f,i)=>f.hidden=!!subset&&!subset.includes(i));
    fit();mark(subset?.[0]??0);scrollTo(0,0);
  };
}
const placeNo=i=>i<main?`${i+1} / ${main}`:`${slideNo(i)} / ${slideNo(last)}`;
const bound=(i)=>subset?subset[Math.max(0,Math.min(subset.length-1,i))]:i;
const move=(i,step)=>show(bound((subset?subset.indexOf(i):i)+step));
const presenting=()=>root.classList.contains('presenting');
const narrow=()=>matchMedia('(max-width: 743px)').matches,upright=()=>narrow()&&innerHeight>root.clientWidth;
// The view one slide is read in: the slide itself, and on a phone held upright the column, where its words are large enough to read.
const home=()=>upright()?'reading':'slide';
const modal=()=>!side.hidden&&root.clientWidth<1000;
const hashIndex=()=>slides.findIndex(s=>'#'+s.dataset.slideId===location.hash||'#'+encodeURIComponent(s.dataset.slideId)===location.hash);
const label=(s,i)=>`${slideNo(i)} · ${man.guide?entry(s).layout:title(s)}`;
frames.forEach((f,i)=>{
  const s=slides[i],tag=document.createElement('div');
  // Where the slides stand together, one line with the chapter's name parts the talk from its backup slides.
  if(i===main){const part=document.createElement('p');part.className='apart';part.textContent=s.dataset.chapter;f.before(part)}
  tag.className='caption';tag.innerHTML=`<span>${slideNo2(i)}</span><strong>${esc(man.guide?entry(s).layout:title(s))}</strong>`;
  f.append(tag);
  if(!hasSource.has(s))$('.foot .source',s).classList.add('only-chapter');
  for(const table of $$('table',s)){
    const names=$$('thead th',table).map(h=>h.textContent);
    for(const row of $$('tbody tr,tfoot tr',table)){
      // A cell's words are kept as one run, so they stay together beside the column's name on a phone.
      [...row.cells].forEach((c,j)=>{if(!j||!names[j])return;c.dataset.column=names[j];if(c.childNodes.length>1){const run=document.createElement('span');run.append(...c.childNodes);c.append(run)}});
    }
  }
  const readHead=document.createElement('div');readHead.className='readhead';
  readHead.innerHTML=`<span>${slideNo2(i)}　${esc(man.guide?entry(s).layout:s.dataset.chapter)}</span><button data-to="${i}">${W.expand}</button>`;
  f.prepend(readHead);
});
function fit(){
  const w=!side.hidden&&!modal()?side.offsetWidth:0;
  root.style.setProperty('--dock',w+'px');
  stage.inert=modal();bar.inert=modal()||view==='door';
  if(mode!=='slide'){
    frames.forEach(f=>{if(!f.hidden)f.style.setProperty('--z',f.clientWidth/1440)});
    return;
  }
  const margin=presenting()?0:root.clientWidth<740?8:16;
  const h=root.clientHeight-(presenting()?0:bar.offsetHeight);
  const k=Math.min((root.clientWidth-w-2*margin)/1440,Math.max(1,h-2*margin)/810);
  stage.style.transform=`translate(-50%,-50%) scale(${k})`;
  stage.style.top=h/2+'px';
}
function mark(i,hash=true){
  at=Math.max(0,Math.min(last,i));
  slides.forEach((s,k)=>{
    s.classList.toggle('active',k===at);frames[k].classList.toggle('on',k===at);
    s.inert=mode==='overview'||(mode==='slide'&&k!==at);
    if(mode==='overview'&&at===k)frames[k].setAttribute('aria-current','page');else frames[k].removeAttribute('aria-current');
  });
  if(view==='doc')return;
  const count=$('#count');count.textContent=placeNo(at);
  count.setAttribute('aria-label',W.find+' · '+count.textContent);
  trail(Array.from({length:main},()=>1),Array.from({length:main},(x,i)=>+(i<=at)));
  control('prev').setAttribute('aria-disabled',at===bound(0)&&!(doc&&mode==='slide'&&!presenting()));
  control('next').setAttribute('aria-disabled',at===bound(last));
  document.title=view==='door'?man.name:title(slides[at])+' · '+man.name;
  live.textContent=label(slides[at],at);
  if(hash&&view==='deck'&&hashIndex()!==at&&!(doc&&location.hash.startsWith('#/')))try{history.replaceState(null,'','#'+encodeURIComponent(slides[at].dataset.slideId))}catch{}
}
function reveal(){
  if(mode==='slide')scrollTo(0,0);
  else frames[at].scrollIntoView({block:mode==='reading'?'start':'center'});
}
function show(i,hash=true){
  if(subset&&!subset.includes(i))library.firstChild.click();
  mark(i,hash);reveal();
  if(!side.hidden)panel(tab);
}
function readingIndex(){
  const guide=Math.min(innerHeight*.2,140);
  const i=frames.findIndex(f=>f.getBoundingClientRect().bottom>guide);
  return scrollY>0&&innerHeight+scrollY>=root.scrollHeight-2?last:i<0?last:i;
}
// While the browser lays the page out for paper it resizes and scrolls it. None of that is the reader moving, so nothing follows it.
let printing=false,printed=0;
// Paper takes the slide's own figures, and the document's at the width of a page.
addEventListener('beforeprint',()=>{printing=true;clearTimeout(printed);const st=$('#stage'),laid=st.offsetWidth>0;if(!laid){st.style.setProperty('display','block','important');st.style.visibility='hidden'}try{measureFigures(true);drawFigures(true)}finally{if(!laid){st.style.removeProperty('display');st.style.removeProperty('visibility')}}if(doc)D.figures(true)});
addEventListener('afterprint',()=>{printed=setTimeout(()=>{printing=false;drawFigures();if(doc&&view==='doc')D.figures()},600)});
addEventListener('scroll',()=>{
  if(printing||(mode!=='reading'&&view!=='doc')||pending)return;
  pending=true;requestAnimationFrame(()=>{
    pending=false;if(view==='doc'){D.track();return}
    if(mode!=='reading')return;
    const i=readingIndex();if(i!==at)mark(i);
  });
},{passive:true});
function pressed(){
  for(const b of $$('.identity button,.tools button',bar)){
    const a=b.dataset.do;
    if(!['present','menu','doc','home'].includes(a))b.setAttribute('aria-pressed',a==='overview'?mode==='overview':!side.hidden&&tab===a);
  }
}
// A closed panel leaves nothing marked: the focus goes back to the page, not to the button that opened it.
function close(){
  if(side.hidden)return;
  if(side.contains(document.activeElement))document.activeElement.blur();
  side.hidden=true;
  fit();pressed();
}
/* A figure is drawn for where it stands: on the slide at the size of its place, and in a phone's column in the form that runs
   down the page. Where that form cannot be drawn in the column, or its labels would touch, the figure's sentence stands alone. */
const figs=$$('.fig',stage);
function measureFigures(fresh=false){
  const reading=root.classList.contains('reading');root.classList.remove('reading');
  for(const g of figs){
    const w=g.clientWidth,h=g.clientHeight;
    if(fresh&&g._box&&(g._box[0]!==w||g._box[1]!==h))g._key=null;
    if(fresh||!g._box)g._box=[w,h];
    if(!g._cap){g._cap=document.createElement('figcaption');g._cap.textContent=g.getAttribute('aria-label')}
  }
  root.classList.toggle('reading',reading);
}
function drawFigures(force=false){
  if(!measured&&!force)return;
  const down=narrow()&&mode==='reading'&&view==='deck'&&!printing;
  for(const g of figs){
    if(!g._box)continue;
    const w=down?Math.round(g.clientWidth*1.6):0,key=down?'d'+w:'c';
    if(down&&!w||g._key===key)continue;
    g._key=key;
    Fig.draw(g,down?{down:true,w}:{w:g._box[0],h:g._box[1]});g.append(g._cap);
    const plain=down&&(!!g._bad||labels(g).length>0);if(plain)$('svg',g)?.remove();
    g.toggleAttribute('data-says',down&&(plain||g._says));
  }
}
function setMode(m,i){
  if(mode===m&&m!=='slide')m='slide';
  const from=mode;
  if(i==null&&from==='reading')at=readingIndex();
  if(presenting()&&m!=='slide')present(false);
  close(false);mode=m;
  if(subset&&m!=='overview'){
    subset=null;frames.forEach(f=>f.hidden=false);
    [...library.children].forEach((b,k)=>b.setAttribute('aria-pressed',k===0));
  }
  root.classList.toggle('reading',m==='reading');root.classList.toggle('overview',m==='overview');
  frames.forEach((f,k)=>{
    if(m==='overview'){
      f.tabIndex=0;f.setAttribute('role','button');f.setAttribute('aria-label',label(slides[k],k));
    }else{f.tabIndex=-1;f.removeAttribute('role');f.removeAttribute('aria-label')}
  });
  drawFigures();fit();pressed();show(i??at);
  if(m==='overview')frames[at].focus({preventScroll:true});
}
function present(on=!presenting()){
  close(false);if(on&&mode!=='slide')setMode('slide');
  root.classList.toggle('presenting',on);root.classList.remove('awake');
  copyLabel('present',on?'exit':'present');fit();
  if(on){
    if(bar.contains(document.activeElement))document.activeElement.blur();
    root.requestFullscreen?.().catch(()=>{});
  }else{if(document.fullscreenElement)document.exitFullscreen().catch(()=>{});if(mode!==home())setMode(home(),at)}
}
const asked=new URLSearchParams(location.search),qa=asked.has('qa'),probe=asked.has('report')||asked.has('shot');
// The tabs stand in one order in every view. Check is the author's own, and shows only when asked for with ?qa.
const tabsNow=()=>view==='doc'?['contents','remarks']:['contents',...(helper==='notes'?['notes']:[]),...(man.guide?['guide','code']:['remarks']),...(qa?['check']:[])];
const drawList=()=>view==='doc'?D.draw():results();
const searchIndex=slides.map(s=>[title(s),s.dataset.chapter,s.dataset.slideId,entry(s).layout,entry(s).use,
  ...$$('p,h1,h2,h3,blockquote,th,td,figcaption',s).filter(n=>!n.closest('.notes')).map(n=>n.textContent),
  ...$$('.fig',s).map(n=>n.getAttribute('aria-label'))].join(' ').toLowerCase());
// The slides as the same tree the document has: a chapter on the line, its slides beside it.
function results(){
  const list=$('.matches',side);if(!list)return;
  const q=query.trim().toLowerCase(),notes=R?.tally()||new Map;
  if(!q&&!man.guide){
    let chapter=null,out='';
    slides.forEach((s,i)=>{
      const c=s.dataset.chapter||'',n=notes.get('slide:'+s.dataset.slideId);
      if(c!==chapter){chapter=c;out+=`<button class="node d0${i<=at?' read':''}${i===main?' apart':''}" data-to="${i}"><i></i><span>${esc(c||title(s))}</span></button>`}
      out+=`<button class="node d1" data-to="${i}" ${i===at?'aria-current="page"':''}><i></i><span><small>${slideNo2(i)}</small>${esc(title(s))}</span>${n?`<em><b title="${W.items(n)}">${n}</b></em>`:''}</button>`;
    });
    list.className='matches tree';list.innerHTML=out;
    $('[aria-current]',list)?.scrollIntoView({block:'nearest'});
    return;
  }
  list.className='matches';
  const byNumber=/^a?\d+$/.test(q)?slides.findIndex((s,i)=>slideNo(i).toLowerCase()===q.replace(/^(a?)0+/,'$1')):-1;
  const ids=slides.map((s,i)=>i).filter(i=>byNumber>=0?i===byNumber:searchIndex[i].includes(q));
  list.innerHTML=ids.map(i=>{
    const s=slides[i],e=entry(s);
    return `<button class="item" data-to="${i}" ${i===at?'aria-current="page"':''}><span>${slideNo2(i)}</span><span>${man.guide?`<strong>${esc(e.layout)}</strong><br>`:''}${esc(title(s))}</span></button>`;
  }).join('')||`<p role="status">${W.empty}</p>`;
  if(!q)$('[aria-current]',list)?.scrollIntoView({block:'nearest'});else list.scrollTop=0;
}
function panel(name){
  const s=slides[at],e=entry(s),names=tabsNow();
  if(!names.includes(name))name=names[0];
  tab=name;pressed();side.setAttribute('aria-label',W[name]);
  side.innerHTML=`<nav>${names.map(t=>`<button data-tab="${t}" aria-pressed="${t===name}">${W[t]}${t==='remarks'&&R.size()?` <b>${R.size()}</b>`:''}</button>`).join('')}${btn('close')}</nav><div class="body"></div>`;
  const b=$('.body',side);
  if(name==='remarks'){R.show(b);return}
  if(name==='contents'){
    const inDoc=view==='doc';
    b.classList.add('finder');b.innerHTML=`<input type="search" placeholder="${inDoc?W.docHint:W.hint}" aria-label="${inDoc?W.docFind:W.find}" aria-keyshortcuts="Control+k Meta+k"><div class="matches"></div>`;
    const input=$('input',b);input.value=query;input.oninput=()=>{query=input.value;drawList()};drawList();
    return;
  }
  if(name==='notes')b.classList.add('script');
  if(name==='notes')b.innerHTML=`<span class="kicker">${placeNo(at)}　${esc(e.chapter)}</span><h4>${esc(title(s))}</h4>${$('.notes',s)?.innerHTML||`<p>${W.none}</p>`}`;
  if(name==='guide')b.innerHTML=`<span class="kicker">${esc(e.chapter)}　/　${esc(e.id)}</span><h4>${esc(e.layout)}</h4>`+
    [['Use it when',e.use],['Choose another layout when',e.avoid],['Limits',e.limits]].filter(x=>x[1]).map(x=>`<h5>${x[0]}</h5><p>${esc(x[1])}</p>`).join('')+'<button data-tab="code" class="use">View HTML</button>';
  if(name==='code'){
    b.innerHTML='<button data-do="copy">Copy HTML</button><pre tabindex="0"></pre>';
    $('pre',b).textContent=markup.get(s);
  }
  if(name==='check'){
    const draw=res=>{
      if(!side.contains(b)||tab!=='check')return;
      const flagged=res.slides.filter(x=>x.bad.length),secs=res.sections||[];
      b.innerHTML=flagged.length||secs.length
        ? flagged.map(({i,bad})=>`<button class="item" data-to="${i}"><span>${slideNo(i)}</span><span>${bad.map(x=>`<b>${x[0]}</b> ${esc(x[1])}`).join('<br>')}</span></button>`).join('')
          +secs.map(sec=>`<div class="item"><span></span><span><b>${esc(sec.name)}</b><br>${sec.bad.map(x=>`<b>${x[0]}</b> ${esc(x[1])}`).join('<br>')}</span></div>`).join('')
        :`<p>${W.ok}</p>`;
    };
    b.innerHTML='';checkResults().then(draw).catch(()=>{});
  }
}
function toggle(t,source,find){
  if(!side.hidden&&tab===t&&!find){close();remember();return}
  if(view==='deck'&&mode!==home())setMode(home());
  if(side.hidden){opener=source||control(t);if(t==='contents')query=''}
  side.hidden=false;fit();panel(t);remember();
  if(find)$('input',side)?.select();
  else if(keyed)($('input',side)||$('[aria-pressed=true]',side)).focus({preventScroll:true});
}
function jump(i){
  if(modal())close(false);
  if(mode===home())show(i);else setMode(home(),i);
}
// Esc in the search gives the search up first, and leaves the keys to the page.
function clearFind(){const input=$('input',side);if(query){query=input.value='';drawList()}input.blur()}
const go={
  prev:()=>view==='doc'?D.step(-1):doc&&mode==='slide'&&at===0&&!presenting()?open('#/'):move(at,-1),next:()=>view==='doc'?D.step(1):move(at,1),contents:b=>toggle('contents',b),
  doc:()=>open(view==='doc'?slideHash():'#/doc'),home:()=>open('#/'),remarks:b=>toggle('remarks',b),
  guide:b=>toggle('guide',b),notes:b=>toggle('notes',b),overview:()=>setMode('overview'),
  read:()=>setMode('reading'),present:()=>{if(view!=='deck')open(slideHash());present()},close:()=>{close();remember()},
  copy:async b=>{
    const pre=$('pre',side);
    try{await navigator.clipboard.writeText(pre.textContent);b.textContent='Copied'}
    catch{const r=document.createRange();r.selectNodeContents(pre);getSelection().removeAllRanges();getSelection().addRange(r);b.textContent='Selected · press Ctrl+C or ⌘C'}
  }
};
/*REMARKS*/
// Everything a view can do, with its key, one press away. A line that names an action does it when pressed.
const keysBox=document.createElement('dialog');keysBox.id='keys';keysBox.setAttribute('aria-label',W.menu);document.body.append(keysBox);
go.menu=()=>{
  if(keysBox.open){keysBox.close();return}
  const cmd=/Mac|iPhone|iPad/.test(navigator.platform)?'\u2318':'Ctrl',find=()=>toggle('contents',null,true);
  const hand=R?.size()?[['Shift C',W.menuCopyRemarks,()=>{R.hand();live.textContent=W.copied}]]:[],start=doc?[['Esc',W.menuBack,go.home]]:[];
  const rows=view==='doc'?[
    ['\u2190 \u2192',W.menuSection],['Space',W.menuScroll],['J K',W.menuBlock],
    ['C',W.menuRemarkBlock],[cmd+' Enter',W.menuSave],
    ['M',W.contents,()=>toggle('contents')],['/',W.menuSearchDoc,find],['R',W.menuRemarks,()=>toggle('remarks')],...hand,
    ['D',W.menuSlides,go.doc],['P',W.menuPresentDoc,go.present],[cmd+' P',W.menuPrintHandout,()=>setTimeout(print,60)],['',W.menuPrintSlidesOnly,()=>{open(slideHash());setTimeout(print,160)}],...start
  ]:[
    ['\u2190 \u2192',W.menuSlide],['Home End',W.menuFirstLast],
    ...(R?[['C',W.menuRemarkSlide],[cmd+' Enter',W.menuSave]]:[]),
    ['M',W.contents,()=>toggle('contents')],['/',W.menuSearchSlides,find],
    ...(helper==='notes'?[['N',W.notes,()=>toggle('notes')]]:[]),...(man.guide?[['G','Guide to this layout',()=>toggle('guide')]]:[['R',W.menuRemarks,()=>toggle('remarks')]]),...hand,
    ['O',man.guide?'Layouts by purpose':W.menuOverview,()=>setMode('overview')],...(upright()&&mode==='reading'?[]:[['V',W.menuColumn,()=>setMode('reading')]]),
    ...(doc?[['D',W.menuDoc,go.doc]]:[]),['P',W.menuPresent,()=>present()],[cmd+' P',W.menuPrintSlides,()=>setTimeout(print,60)],...(doc?[['',W.menuPrintHandout,()=>{open('#/doc');setTimeout(print,160)}]]:[]),...start
  ];
  const caps=k=>k?`<span>${k.split(' ').map(x=>`<kbd>${x}</kbd>`).join('')}</span>`:'';
  keysBox.innerHTML=`<form method="dialog"><header><strong>${W.menu}</strong><button aria-label="${W.close}">${svg('close')}</button></header><div class="rows" tabindex="-1" autofocus>${rows.map(([k,w,act],i)=>act?`<button type="button" data-run="${i}">${w}${caps(k)}</button>`:`<div>${w}${caps(k)}</div>`).join('')}</div></form>`;
  keysBox.onclick=e=>{
    const b=e.target.closest('[data-run]');
    if(b){keysBox.close();rows[+b.dataset.run][2]()}else if(e.target===keysBox)keysBox.close();
  };
  keysBox.showModal();
};
addEventListener('click',e=>{
  const part=e.target.closest('[data-sec],[data-block],[data-fold]'),note=e.target.closest('[data-remark]'),copy=e.target.closest('[data-copy]');
  if(copy){
    const pre=$('pre',copy.closest('.doc-code'));
    navigator.clipboard.writeText(pre.textContent).then(()=>{copy.textContent=W.copied;setTimeout(()=>copy.textContent=W.copy,1600)},()=>{const r=document.createRange();r.selectNodeContents(pre);getSelection().removeAllRanges();getSelection().addRange(r)});
    return;
  }
  if(note){R.open(note.dataset.remark);return}
  if(part){D.jump(part);return}
  const b=e.target.closest('[data-do],[data-tab],[data-to]');
  if(b){
    if(b.dataset.do){
      const a=b.dataset.do,inside=side.contains(b);
      if(b.getAttribute('aria-disabled')!=='true')go[a](b);
      if(!keyed&&bar.contains(b))b.blur();
      if(inside&&['prev','next'].includes(a))($(`[data-do="${a}"]:enabled`,side)||$('[aria-pressed=true]',side)).focus({preventScroll:true});
    }else if(b.dataset.tab){
      panel(b.dataset.tab);remember();if(keyed)($('input',side)||$('[aria-pressed=true]',side)).focus();
    }else jump(+b.dataset.to);
    return;
  }
  const f=e.target.closest('.frame');if(mode==='overview'&&f){setMode(home(),frames.indexOf(f));return}
  if(presenting()&&!e.target.closest('a,button,summary,input,#side,#bar')&&matchMedia('(any-pointer:coarse)').matches)root.classList.toggle('awake');
});
addEventListener('pointermove',e=>{if(e.pointerType==='mouse'&&presenting())root.classList.toggle('awake',e.clientY>innerHeight-bar.offsetHeight-14)});
addEventListener('keydown',e=>{
  if(keysBox.open){if(e.key==='?'){e.preventDefault();keysBox.close()}return}
  if(R?.busy()){
    if(e.key==='Escape'){e.preventDefault();R.cancel()}
    else if(e.key==='Enter'&&(e.metaKey||e.ctrlKey)){e.preventDefault();R.save()}
    return;
  }
  if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'&&!e.isComposing&&view!=='door'){
    e.preventDefault();
    toggle('contents',null,true);
    return;
  }
  if(e.metaKey||e.ctrlKey||e.altKey||e.isComposing)return;
  const k=e.key,l=k.toLowerCase();
  if(view==='door'){
    const way=e.target.closest?.('.way');
    if(l==='d')open('#/doc');
    else if(l==='p'){open(slideHash());present(true)}
    else if(way&&k===' '){e.preventDefault();way.click()}
    else if(!(way&&k==='Enter')&&['Enter','ArrowRight','ArrowDown','PageDown',' '].includes(k)){e.preventDefault();open(slideHash())}
    return;
  }
  if(k==='Escape'){
    if(modal()){e.preventDefault();close()}
    else if(e.target.matches?.('#side input')){e.preventDefault();clearFind()}
    else if(view==='doc'&&D.marked()){e.preventDefault();D.unmark()}
    else if(presenting())present(false);else if(mode!=='slide')setMode('slide');else if(doc)open('#/');
    return;
  }
  if(e.target.closest('#library')&&['ArrowLeft','ArrowRight'].includes(k)){
    e.preventDefault();(k==='ArrowRight'?e.target.nextElementSibling:e.target.previousElementSibling)?.focus();return;
  }
  const host=e.target.closest?.('#side');
  if(e.target.matches?.('input,textarea,[contenteditable=true]')){
    if(host&&k==='Enter'){e.preventDefault();$('.matches button',host)?.click()}
    if(host&&k==='ArrowDown'){e.preventDefault();$('.matches button',host)?.focus()}
    return;
  }
  if(e.target.closest('.matches')&&['ArrowDown','ArrowUp'].includes(k)){
    e.preventDefault();(k==='ArrowDown'?e.target.nextElementSibling:e.target.previousElementSibling||$('input',host))?.focus();return;
  }
  if(k==='?'){e.preventDefault();go.menu();return}
  if(view==='doc'){
    if(l==='c'&&e.shiftKey){if(R.size()){R.hand();live.textContent=W.copied}}
    else if(l==='c'||(k==='Enter'&&D.marked()&&!e.target.closest?.('a,button,summary,#side,#map'))){if(!R.fromSelection()&&D.marked()){e.preventDefault();R.start(D.marked())}else e.preventDefault()}
    else if(l==='j'||l==='k'){e.preventDefault();D.move(l==='j'?1:-1)}
    else if(l==='d')go.doc();else if(l==='p')go.present();
    else if(l==='m'||k==='/'){e.preventDefault();toggle('contents',null,k==='/')}
    else if(l==='r')toggle('remarks');
    else if(['ArrowLeft','ArrowRight'].includes(k)&&!e.target.closest?.('.doc-table,pre,#side')){e.preventDefault();D.step(k==='ArrowRight'?1:-1)}
    return;
  }
  if(mode==='overview'&&e.target.matches('.frame')&&['Enter',' '].includes(k)){
    e.preventDefault();setMode(home(),frames.indexOf(e.target));return;
  }
  if(l==='o')setMode('overview');else if(l==='v')setMode('reading');else if(l==='p')present();
  else if(l==='m'||k==='/'){e.preventDefault();toggle('contents',null,k==='/')}
  else if(l==='c'&&e.shiftKey&&R){if(R.size()){R.hand();live.textContent=W.copied}}
  else if(l==='c'&&R&&mode==='slide'&&!presenting()){e.preventDefault();if(!R.fromSelection())R.start($('h1,h2,blockquote,h3',slides[at])||slides[at])}
  else if(l==='r'&&R)toggle('remarks');
  else if(l==='n'&&helper==='notes')toggle('notes');else if(l==='g'&&man.guide)toggle('guide');else if(l==='d'&&doc)go.doc();
  else if(mode!=='reading'){
    if(k===' '&&e.target.closest?.('button,summary,a'))return;
    const delta={ArrowRight:1,PageDown:1,' ':1,ArrowDown:1,ArrowLeft:-1,PageUp:-1,ArrowUp:-1}[k];
    if(delta||k==='Home'||k==='End'){
      e.preventDefault();const i=mode==='overview'&&e.target.matches('.frame')?frames.indexOf(e.target):at;
      const focus=side.contains(e.target);if(delta<0&&doc&&mode==='slide'&&i===0&&!presenting())open('#/');else if(delta)move(i,delta);else show(bound(k==='Home'?0:i<main-1?main-1:last));
      if(mode==='overview')frames[at].focus({preventScroll:true});
      else if(focus)$('[aria-pressed=true]',side).focus({preventScroll:true});
    }
  }
});
let touch=null;
stage.addEventListener('touchstart',e=>touch=e.touches.length===1&&!e.target.closest('button,a,input')?e.touches[0]:null,{passive:true});
stage.addEventListener('touchend',e=>{
  if(!touch||mode!=='slide'||view!=='deck'||(visualViewport?.scale||1)>1)return;
  const t=e.changedTouches[0],dx=t.clientX-touch.clientX,dy=t.clientY-touch.clientY;touch=null;
  if(Math.abs(dx)>Math.max(55,Math.abs(dy)*1.5))show(at+(dx<0?1:-1));
},{passive:true});
document.addEventListener('fullscreenchange',()=>{if(!document.fullscreenElement&&presenting())present(false)});
let previousWidth=innerWidth,redraw=0;
addEventListener('resize',()=>{
  if(printing)return;
  const widthChanged=previousWidth!==innerWidth;previousWidth=innerWidth;
  if(widthChanged&&view==='deck'&&mode==='slide'&&upright()&&!presenting())setMode('reading',at);
  fit();if(widthChanged&&mode!=='slide')reveal();
  if(widthChanged){clearTimeout(redraw);redraw=setTimeout(()=>{if(!measured)return;drawFigures();if(doc&&view==='doc')D.figures()},120)}
});
addEventListener('hashchange',()=>{if(!measured)return;if(doc)route();else{const i=hashIndex();if(i>=0)show(i,false)}});

fit();mark(Math.max(0,hashIndex()),false);
// A learned look's frame has fixed boxes: our titles, subtitles and section openers step down our own type scale to fit them.
const tplLayout=JSON.parse($('#zz-template-layout')?.textContent||'null');
// Each part of a chapter row is at least as wide as its name plus 12 px; the rest of the line is shared by the slides.
// Every name is measured in the bold cut it has when it is the current one. The row is kept or left out once for the
// whole deck, on the cover and every section page alike; a line without a name is never drawn.
let talkFitChoice=null;
function fitTalkRows(){
  if(talkFitChoice)return;
  // A look with no chapter slot on the section pages still leaves hidden row markup there; only drawn rows take part.
  const lines=$$('.talk',stage).filter(line=>getComputedStyle(line).display!=='none'&&line.clientWidth>0);
  if(!lines.length)return;
  const rows=[];
  let allFit=true;
  for(const line of lines){
    const spans=$$(':scope>span',line),slide=line.closest('.slide');
    const scale=slide?(slide.getBoundingClientRect().width||1440)/1440:1;
    const gap=parseFloat(getComputedStyle(line).columnGap)||0,widths=[];
    let need=gap*Math.max(0,spans.length-1);
    for(const sp of spans){
      const b=$('b',sp),old=b.style.fontWeight,r=document.createRange();
      b.style.fontWeight='600';r.selectNodeContents(b);
      const w=r.getBoundingClientRect().width/(scale||1);
      if(old)b.style.fontWeight=old;else b.style.removeProperty('font-weight');
      widths.push(w);need+=w+12;
    }
    const lineW=line.clientWidth||parseFloat(getComputedStyle(line).width)||0;
    if(need>lineW+0.5)allFit=false;
    rows.push({line,spans,widths});
  }
  if(!allFit){
    for(const {line} of rows)line.remove();
    talkFitChoice='none';
    return;
  }
  for(const {line,spans,widths} of rows){
    spans.forEach((sp,i)=>{sp.style.minWidth=(widths[i]+12).toFixed(2)+'px'});
    line.dataset.tplRow='fit';
  }
  talkFitChoice='fit';
}
// The chapter row on a cover or section page ends at least 24 px above their footer words, their logo and
// the page number where one of these lies below it, and stands at least 24 px under the title block.
// It moves up as a whole; when there is no room for both, it is removed from the whole deck, as when its names are too wide.
function placeTalkRows(isPrint=false){
  if(!tplLayout)return;
  const boxOf=(r,sr,k)=>({left:(r.left-sr.left)/k,right:(r.right-sr.left)/k,top:(r.top-sr.top)/k,bottom:(r.bottom-sr.top)/k});
  const lines=[];
  for(const s of slides){
    const line=$(':scope>.talk',s);
    if(!line)continue;
    const cover=$('.cover',s),sec=$('.section',s);
    if(!cover&&!sec)continue;
    if(getComputedStyle(line).display==='none')continue;
    if(isPrint&&line.dataset.tplPlace==='fit')continue;
    const sr=s.getBoundingClientRect(),k=(sr.width||1440)/1440;
    const lb=boxOf(line.getBoundingClientRect(),sr,k);
    if(!(lb.bottom>lb.top))continue;
    // A slide that is not the one on screen is hidden by visibility, not display: its boxes still measure.
    const slideVis=getComputedStyle(s).visibility;
    const shows=(el)=>{const cs=getComputedStyle(el);if(cs.display==='none')return false;if(cs.visibility==='hidden'&&slideVis!=='hidden')return false;const r=el.getBoundingClientRect();return r.width>0&&r.height>0};
    let blockTop=Infinity,blockBottom=0;
    const kids=cover?$$(':scope>h1,:scope>.lede,:scope>.meta',cover):$$(':scope>h1,:scope>.no',sec);
    for(const el of kids){
      if(!shows(el))continue;
      const kb=boxOf(el.getBoundingClientRect(),sr,k);
      blockTop=Math.min(blockTop,kb.top);
      blockBottom=Math.max(blockBottom,kb.bottom);
    }
    const titleTop=blockTop===Infinity?0:blockTop,minTop=blockBottom+24;
    let maxBottom=Infinity;
    for(const sel of [':scope>.tpl-label',':scope>.tpl-logo',':scope>.foot .no'])for(const el of $$(sel,s)){
      if(!shows(el))continue;
      if(el.matches('.tpl-label')&&!(el.textContent||'').trim())continue;
      const ob=boxOf(el.getBoundingClientRect(),sr,k);
      if(ob.right<=lb.left+0.5||ob.left>=lb.right-0.5)continue;
      // Under the row's width, footer words and the page number ask only when they stand below the title block: a box
      // above it, such as a footer placeholder at the top, constrains nothing, while a long title that pushes the row
      // past them still counts them. A logo asks only when it lies below the row or runs into it.
      const asks=el.matches('.tpl-logo')?ob.bottom>lb.top+0.5:ob.bottom>titleTop+0.5;
      if(asks)maxBottom=Math.min(maxBottom,ob.top-24);
    }
    lines.push({line,s,lb,minTop,maxBottom,static:getComputedStyle(line).position==='static'});
  }
  if(!lines.length)return;
  let noRoom=false;
  const plans=[];
  for(const it of lines){
    if(it.static){
      if(it.lb.top<it.minTop-0.5||it.lb.bottom>it.maxBottom+0.5){noRoom=true;break}
      plans.push({it,top:null});
      continue;
    }
    const h=it.lb.bottom-it.lb.top;
    const top=Math.min(it.lb.top,it.maxBottom-h);
    if(top<it.minTop-0.5){noRoom=true;break}
    plans.push({it,top});
  }
  if(noRoom){
    // Removed as the width leave-out removes it, so a section page says its chapter in the foot on screen and in print.
    for(const it of lines)it.line.remove();
    talkFitChoice='none';
    return;
  }
  for(const {it,top} of plans){
    if(top!==null)it.line.style.top=top.toFixed(2)+'px';
    it.line.dataset.tplPlace='fit';
  }
}
// The block's facts stand side by side in equal columns when each fits its column on one line; otherwise they stand under one another.
function layoutFacts(){
  for(const meta of $$('.cover>.meta',stage)){
    const spans=$$(':scope>span',meta);if(!spans.length)continue;
    meta.classList.remove('stacked');
    if(!meta.clientWidth)continue;
    const cs=getComputedStyle(meta),inner=meta.clientWidth-(parseFloat(cs.paddingLeft)||0)-(parseFloat(cs.paddingRight)||0),col=inner/spans.length;
    const slide=meta.closest('.slide'),k=slide?(slide.getBoundingClientRect().width||1440)/1440:1;
    let fits=true;
    for(const sp of spans){const r=document.createRange();r.selectNodeContents(sp);if(r.getBoundingClientRect().width/(k||1)>col+0.5){fits=false;break}}
    meta.classList.toggle('stacked',!fits);
  }
}
function fitTpl(isPrint=false){
  if(!tplLayout)return;
  const wasReading=root.classList.contains('reading');if(wasReading)root.classList.remove('reading');
  // No word the author wrote is hidden for room: when no step fits it stays drawn at the smallest step and the check flags it.
  const pick=(el,steps,ok)=>{if(!el)return;let fit=false;for(const px of steps){el.style.fontSize=px+'px';if(ok(el,px)){fit=true;break}}if(fit)delete el.dataset.tplFit;else{el.style.fontSize=(steps[steps.length-1]??18)+'px';el.dataset.tplFit='smallest'}};
  // A closing page flows its stack, so its title and lede fit the page (card, slide, logo, footer words) rather than a fixed box.
  const closingFits=(s,el)=>{
    if(!el)return false;
    const cs=getComputedStyle(el);if(cs.display==='none'||parseFloat(cs.opacity)===0)return false;
    const b=el.getBoundingClientRect();if(!(b.width>0&&b.height>0))return false;
    const sr=s.getBoundingClientRect(),k=(sr.width||1440)/1440;
    if(b.left<sr.left+0.5*k||b.right>sr.right-0.5*k||b.top<sr.top+0.5*k||b.bottom>sr.bottom-0.5*k)return false;
    const card=closingCard(s);if(card&&b.bottom>card.bottom-24*k+0.5*k)return false;
    for(const lg of $$(':scope>.tpl-logo',s)){
      const lcs=getComputedStyle(lg);if(lcs.display==='none'||lcs.position!=='absolute')continue;
      const inner=$(':scope>img,:scope>svg,:scope>span',lg)||lg,lb=inner.getBoundingClientRect();if(!lb.width||!lb.height)continue;
      const dx=Math.max(0,b.left-lb.right,lb.left-b.right),dy=Math.max(0,b.top-lb.bottom,lb.top-b.bottom);
      if(Math.hypot(dx,dy)/k<12-0.5)return false;
    }
    for(const fw of $$(':scope>.tpl-label,:scope>.tpl-fixed',s)){
      const fcs=getComputedStyle(fw);if(fcs.display==='none'||fcs.opacity==='0'||!(fw.textContent||'').trim())continue;
      const fb=fw.getBoundingClientRect();if(!fb.width||!fb.height)continue;
      if(Math.min(b.right,fb.right)-Math.max(b.left,fb.left)>2.5&&Math.min(b.bottom,fb.bottom)-Math.max(b.top,fb.top)>2.5)return false;
    }
    return true;
  };
  const overRects=(a,b)=>{if(!a||!b)return false;const w=Math.min(a.right,b.right)-Math.max(a.left,b.left),h=Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top);return w>2.5&&h>2.5};
  for(const s of slides){
    const mark=s.getAttribute('data-zz-kind'),kind=mark==='closing'?'closing':mark==='statement-section'?'section':$('.cover',s)?'cover':$('.section',s)?'section':s.getAttribute('data-ground')==='night'?'dark':'content';
    const spec=tplLayout.kinds[kind];if(!spec)continue;
    if(mark==='statement-section'){
      const st=$('.statement',s),t=$('.statement h1',s),l=$('.statement .lede',s);
      if(st&&t){
        const H=st.clientHeight,gap=parseFloat(getComputedStyle(st).rowGap)||16,t0=parseFloat(getComputedStyle(t).fontSize)||18;
        const tSteps=[108,86,69,44,34,28,24,18].filter(v=>v<=t0+0.5);let done=false;
        outer:for(const ts of tSteps){
          t.style.fontSize=ts+'px';
          if(l){
            const cap=Math.max(12,Math.floor(ts*0.6));
            const lSteps=[28,24,18,16,14,12].filter(v=>v<=cap);
            for(const ls of lSteps){l.style.fontSize=ls+'px';if(t.offsetHeight+gap+l.offsetHeight<=H+1){done=true;break outer}}
          }else if(t.offsetHeight<=H+1){done=true;break}
        }
        delete st.dataset.tplFit;delete t.dataset.tplFit;if(l)delete l.dataset.tplFit;
        if(!done&&tSteps.length){
          t.style.fontSize=tSteps[tSteps.length-1]+'px';if(l)l.style.fontSize='12px';
          const lim=H+1,th=t.offsetHeight,lh=l?l.offsetHeight:0;
          const sT=th>lim,sL=!!l&&lh>lim;
          if(sT)t.dataset.tplFit='smallest';
          if(sL)l.dataset.tplFit='smallest';
          if(!sT&&!sL){
            // Neither part alone overfills the box, but the pair does: name each part that takes more than half the room.
            const half=(H+1-gap)/2;
            if(th>half)t.dataset.tplFit='smallest';
            if(l&&lh>half)l.dataset.tplFit='smallest';
            if(!t.dataset.tplFit&&!(l&&l.dataset.tplFit)){if(!l||th>=lh)t.dataset.tplFit='smallest';else l.dataset.tplFit='smallest'}
          }
        }
      }
    }else if(kind==='content'&&spec.titleFit){
      const head=$('.head',s),t=$('.head h2',s);
      if(t){
        let rest=0;if(!spec.kickerBody){const kk=$('.kicker',head);if(kk)rest=kk.offsetHeight+(parseFloat(getComputedStyle(head).rowGap)||10);}
        const maxH=Math.max(18,spec.titleFit.maxH-rest);
        pick(t,spec.titleFit.steps,el=>{const lh=parseFloat(getComputedStyle(el).lineHeight)||parseFloat(el.style.fontSize)*1.2;const h=el.offsetHeight;return h<=maxH+1&&h<=lh*spec.titleFit.maxLines+1});
      }
    }else if(kind==='closing'&&spec.titleFit){
      const t=$('.statement h1',s),l=$('.statement .lede',s);
      let titleSize=null;
      if(t){for(const px of spec.titleFit.steps){t.style.fontSize=px+'px';const lh=parseFloat(getComputedStyle(t).lineHeight)||px*1.2;const h=t.offsetHeight;if(h<=spec.titleFit.maxH+1&&h<=lh*spec.titleFit.maxLines+1){titleSize=px;break}}if(titleSize===null){titleSize=spec.titleFit.steps[spec.titleFit.steps.length-1]??18;t.style.fontSize=titleSize+'px';const lb=l?.getBoundingClientRect();if(!closingFits(s,t)||overRects(t.getBoundingClientRect(),lb))t.dataset.tplFit='smallest';else delete t.dataset.tplFit}else delete t.dataset.tplFit}
      if(l&&spec.ledeFit){const maxH=spec.ledeFit.maxH;const base=titleSize??18;const cap=Math.min(28,Math.max(18,Math.floor(base*0.6)));const steps=spec.ledeFit.steps.filter(v=>v>=18&&v<=cap);const list=steps.length?steps:[18];let done=false;for(const px of list){l.style.fontSize=px+'px';if(l.offsetHeight<=maxH+1){done=true;break}}if(!done){l.style.fontSize=list[list.length-1]+'px';const tb=t?.getBoundingClientRect();if(!closingFits(s,l)||overRects(tb,l.getBoundingClientRect()))l.dataset.tplFit='smallest';else delete l.dataset.tplFit}else delete l.dataset.tplFit}
      // A closing page's chapter line (no source of its own) is left out first when the stack leaves the room
      // (24 px above the look's closing card, or the slide when the look has no card); a source line stays in the
      // stack, and the check flags it where it cannot fit.
      const ch=$(':scope>.foot .source[data-foot-chapter]',s);
      if(ch){
        if(ch.dataset.tplOut){ch.style.display='';ch.removeAttribute('data-tpl-out')}
        const card=closingCard(s),sr=s.getBoundingClientRect(),k=card?card.k:(sr.width||1440)/1440,b=ch.getBoundingClientRect();
        let limit=card?card.bottom-24*k+0.5*k:sr.bottom-12*k+0.5;
        // The chapter line also leaves before it reaches the frame's footer words.
        const lab=$(':scope>.tpl-label',s);
        if(lab&&lab.textContent.trim()&&getComputedStyle(lab).display!=='none'){const lb=lab.getBoundingClientRect();if(lb.height>0)limit=Math.min(limit,lb.top-2*k)}
        if(b.height>0&&b.bottom>limit){ch.style.display='none';ch.dataset.tplOut='1'}
      }
    }else if(kind==='cover'||kind==='dark'){
      const t=kind==='cover'?$('.cover>h1',s):$('.statement h1',s);
      if(t&&spec.titleFit){const {maxH,maxLines}=spec.titleFit;pick(t,spec.titleFit.steps,el=>{const lh=parseFloat(getComputedStyle(el).lineHeight)||parseFloat(el.style.fontSize)*1.2;const h=el.offsetHeight;return h<=maxH+1&&h<=lh*maxLines+1})}
      const l=kind==='cover'?$('.cover>.lede',s):$('.statement .lede',s);
      if(l&&spec.ledeFit){
        // A cover keeps the room for a source line only when that cover shows one.
        const src=kind==='cover'?$(':scope>.foot>.source:not([data-foot-chapter])',s):null,srcShown=!!(src&&src.textContent.trim()&&getComputedStyle(src).display!=='none'&&getComputedStyle(src).visibility!=='hidden');
        const maxH=kind==='cover'&&!srcShown?spec.ledeFit.maxH:(spec.ledeFit.sourceMaxH??spec.ledeFit.maxH);
        pick(l,spec.ledeFit.steps,el=>el.offsetHeight<=maxH+1)
      }
    }else if(kind==='section'&&spec.section){
      const sec=$('.section',s);if(!sec)continue;
      const no=$('.no',sec),h1=$('h1',sec);
      const gap=parseFloat(getComputedStyle(sec).rowGap)||20;
      const fits=()=>((no?no.offsetHeight:0)+(no&&h1?gap:0)+(h1?h1.offsetHeight:0))<=spec.section.height+1;
      let done=false;
      outer:for(const ns of spec.section.noSteps){if(no)no.style.fontSize=ns+'px';for(const hs of spec.section.hSteps){if(h1)h1.style.fontSize=hs+'px';if(fits()){done=true;break outer}}}
      delete sec.dataset.tplFit;if(no)delete no.dataset.tplFit;if(h1)delete h1.dataset.tplFit;
      // The number is fixed, so the opener's title is the part to name whenever the page does not fit.
      if(!done&&h1)h1.dataset.tplFit='smallest';
    }
    // A section page with no chapter row names its chapter under the title. The line follows the title it is measured against.
    if(mark==='section'){
      const h1=$('.section h1',s),line=$(':scope>.foot .source.only-chapter',s);
      if(h1&&line){
        const sr=s.getBoundingClientRect(),hr=h1.getBoundingClientRect(),k=(sr.width||1440)/1440;
        if(hr.width>0&&hr.height>0){
          let top=(hr.bottom-sr.top)/k+14;
          // A rule under the title keeps 12 px above the chapter line (Eskerlune and Hadrevin have one).
          for(const sh of $$(':scope>.tpl-shape',s)){
            if(!(sh.className||'').includes('tpl-shape-section-'))continue;
            const cs=getComputedStyle(sh);if(cs.display==='none')continue;
            const b=sh.getBoundingClientRect(),bh=b.height/k,bw=b.width/k;
            if(bh>0&&bh<=12&&bw>=8&&b.right>hr.left&&b.left<hr.right&&b.top>=hr.bottom-2*k)top=Math.max(top,(b.bottom-sr.top)/k+12);
          }
          line.style.left=((hr.left-sr.left)/k).toFixed(2)+'px';
          line.style.top=top.toFixed(2)+'px';
          line.style.width=(hr.width/k).toFixed(2)+'px';
        }
      }
    }
  }
  placeTalkRows(isPrint);
  if(wasReading)root.classList.add('reading');
}
// Printing a file that has been opened freshly (the handout PDF) lays it out with the fitted sizes before the print snapshot.
addEventListener('beforeprint',()=>{if(!tplLayout)return;const st=$('#stage'),laid=st.offsetWidth>0;if(!laid){st.style.setProperty('display','block','important');st.style.visibility='hidden'}try{fitTalkRows();fitTpl(true);layoutFacts()}finally{if(!laid){st.style.removeProperty('display');st.style.removeProperty('visibility')}}});
// Every face the file declares is loaded before anything is measured, so no figure or line is laid out in a fallback face.
// The same layout also settles synchronously at load, so a printed page waits for neither image decode nor a promise turn.
let settling=null;
function settle(){
  if(measured)return settling;
  measured=true;
  if(doc&&!qa&&!probe){route();entered=view==='deck';}
  if(view==='doc')D.figures();
  // A chart reads its box. While the opening page or the document hides the stage, it is laid out, out of sight, for the drawing.
  const laid=stage.offsetWidth>0;
  if(!laid){stage.style.setProperty('display','block','important');stage.style.visibility='hidden'}
  // A figure's place on the slide is measured once, since the canvas never changes. Its sentence is kept beside it.
  measureFigures();
  drawFigures();
  fitTalkRows();
  fitTpl();
  layoutFacts();
  // A cover title past three lines steps down a size.
  for(const h of $$('.cover>h1',stage))h.classList.toggle('long',h.offsetHeight>parseFloat(getComputedStyle(h).lineHeight)*3.2);
  if(!laid){stage.style.removeProperty('display');stage.style.visibility=''}
  if(asked.has('surface')){const res=runSurface(asked.get('surface'));parent.postMessage(res,'*');return}
  if(probe){
    // What the check command reads: every slide's own findings, and a slide alone on the screen for its picture.
    const what=asked.get('shot');
    if(what==='door'||what==='doc'){if(doc)open(what==='doc'?'#/doc':'#/')}
    else if(asked.has('shot')){root.requestFullscreen=null;present(true);show(Math.max(0,Math.min(last,(+what||1)-1)),false)}
    else{
      if(doc)open('#/doc');
      return settling=surfaceResults().then(surfs=>{
        const found=surfs.canvas.slides.map(s=>({n:s.n,id:s.id,title:s.title,bad:[...s.bad]}));
        for(const id of ['phone','printHandout','printSlides'])for(const sl of surfs[id]?.slides||[])for(const x of sl.bad||[]){const t=found[sl.n-1];if(t&&!t.bad.some(y=>y[0]===x[0]&&y[1]===x[1]))t.bad.push(x)}
        const sections=[],map=new Map();
        for(const id of ['doc1180','doc820','printHandout'])for(const sec of surfs[id]?.sections||[]){const k=sec.anchor||sec.name;let e=map.get(k);if(!e){e={name:sec.name,anchor:sec.anchor,bad:[]};map.set(k,e);sections.push(e)}for(const x of sec.bad)if(!e.bad.some(y=>y[0]===x[0]&&y[1]===x[1]))e.bad.push(x)}
        const r=document.createElement('script');r.type='application/json';r.id='deck-report';
        r.textContent=JSON.stringify({version:man.version,errors:window.deckErrors||[],document:!!doc,figures:doc?$$('.doc-fig',doc).filter(g=>g._bad).map(g=>({say:g.getAttribute('aria-label'),bad:g._bad})):[],sections,slides:found}).replace(/</g,'\\u003c');document.body.append(r);
      });
    }
  }else if(qa)toggle('check');else if(view==='deck'&&upright()&&mode==='slide'&&!presenting()&&side.hidden)setMode('reading',at);
  root.dataset.deckReady='1';
  return settling;
}
const ready=Promise.all([...[...document.fonts].map(f=>f.load().catch(()=>{})),
  ...$$('img',stage).map(i=>i.complete?Promise.resolve():new Promise(r=>{i.addEventListener('load',r,{once:true});i.addEventListener('error',r,{once:true})}))]).then(settle);
addEventListener('load',settle,{once:true});
window.deck={slides,show,present,setMode,check,ready,open,view:()=>view};
})();
