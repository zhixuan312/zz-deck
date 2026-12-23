/* Figures. A <figure class="fig" data-fig="TYPE" aria-label="SENTENCE"> holds one JSON script and is drawn here.
   Coordinates are computed, so an author writes values and names, never positions. */
const Fig=(()=>{
const esc=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const ctx=document.createElement('canvas').getContext('2d');
const f=n=>Math.round(n*10)/10;
/* Type. A figure has four sizes: one to read, one for a label (class l), one for a name with room (h), one for the value that matters (vv).
   On a slide they are four steps of the slide's ladder. On a screen (the document, a phone) a figure is drawn 1.6 times as wide as its
   place, at four sizes that reach the screen as 12, 15, 19 and 23. A word is measured with the class it is drawn in, so the two cannot differ. */
const SLIDE={l:18,t:24,h:28,vv:34,lead:{l:24,t:30,h:36,vv:40}},SCREEN={l:19.2,t:24,h:30.4,vv:36.8,lead:{l:26,t:32,h:38,vv:44}};
let Z=SLIDE;
const has=(c,...k)=>String(c).split(' ').some(x=>k.includes(x));
const step=c=>has(c,'vv')?'vv':has(c,'h')?'h':has(c,'l')?'l':'t';
const sizeOf=c=>Z[step(c)];
const weightOf=c=>has(c,'s','v','vv','h')?600:has(c,'l')?500:400;
const lead=c=>Z.lead[step(c)];
const clean=s=>String(s).replace(/\*$/,'');
/* Figures are set in columns, each as wide as a zero, so they are measured that way. */
let FF='sans-serif',CF=1;
/* In a learned look, words on a fill of ours (a gantt bar, a stacked part) take the look's ink or its light colour,
   whichever holds the standard on that fill; when neither does they move beside the bar or into a legend under it. */
const MIN_CONTRAST=4.5;
let HOST=null;
const inTpl=()=>document.documentElement.classList.contains('tpl-frame');
function varRgb(name,depth=0){
  if(!HOST||depth>6)return null;let v=getComputedStyle(HOST).getPropertyValue(name).trim();
  const m=/^var\(\s*(--[\w-]+)\s*\)$/.exec(v);
  if(m)return varRgb(m[1],depth+1);
  const h=/^#([0-9a-f]{3}|[0-9a-f]{6})(?:[0-9a-f]{2})?$/i.exec(v);
  if(!h)return null;let s=h[1];if(s.length===3)s=s.replace(/./g,c=>c+c);
  return [0,2,4].map(i=>parseInt(s.slice(i,i+2),16));
}
function relLum(c){const a=c.map(v=>{v/=255;return v<=.03928?v/12.92:((v+.055)/1.055)**2.4});return .2126*a[0]+.7152*a[1]+.0722*a[2]}
function contrastRgb(a,b){const x=relLum(a),y=relLum(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)}
function onFillPick(fillName){
  const fill=varRgb(fillName),ink=varRgb('--ink'),light=varRgb('--on-deep');
  if(!fill||!ink||!light)return null;
  const ci=contrastRgb(ink,fill),cl=contrastRgb(light,fill);
  if(ci>=MIN_CONTRAST||cl>=MIN_CONTRAST)return ci>=cl?'g-ink':'g-light';
  return null;
}
/* In a learned look a number beside a mark takes that mark's own colour when it holds 4.5:1 on its ground,
   and the ink when it does not. Our own look keeps the classes it draws with. */
function markFillCss(markVar){
  if(!inTpl()||!markVar)return '';
  const docFig=HOST&&HOST.closest&&HOST.closest('.doc-fig');
  const fill=varRgb(markVar),ground=docFig?(varRgb('--bg')||varRgb('--doc-figure-ground')):(varRgb('--fig-ground')||varRgb('--bg')),ink=varRgb('--body')||varRgb('--fg')||varRgb('--ink');
  const good=fill&&ground&&contrastRgb(fill,ground)+1e-9>=MIN_CONTRAST;
  return ` style="fill:${good?`var(${markVar})`:'var(--body,var(--fg))'}"`;
}
function markText(x,y,s,cls='',a='start',markVar=''){
  return `<text x="${f(x)}" y="${f(y)}" class="${cls}" text-anchor="${a}"${markFillCss(markVar)}>${esc(clean(s))}</text>`;
}
function markMid(x,y,s,cls='',a='start',markVar=''){
  return markText(x,y+sizeOf(cls)*.35,s,cls,a,markVar);
}
const hasSeriesCss=()=>Boolean(varRgb('--fig-part-1'));

const width=(s,c='')=>{ctx.font=`${weightOf(c)} ${sizeOf(c)}px ${FF}`;return ctx.measureText(clean(s).replace(/\d/g,'0')).width};
/* Words that need two lines are shared between them, so no line is left with one word or one character. */
function wrap(s,max,c=''){
  const parts=String(s).match(/[\u3400-\u9fff\uff00-\uffef\u3000-\u303f]|[^\s\u3400-\u9fff\uff00-\uffef\u3000-\u303f]+\s*/g)||[''];
  const fill=m=>{const out=[''];for(const p of parts){const l=out[out.length-1];if(l&&width((l+p).trim(),c)>m)out.push(p);else out[out.length-1]=l+p}return out.map(x=>x.trim())};
  const most=fill(max);if(most.length<2)return most;
  let lo=0,hi=max;for(let k=0;k<12;k++){const m=(lo+hi)/2;if(fill(m).length<=most.length)hi=m;else lo=m}
  return fill(hi);
}
/* A set of labels along an axis shares one size: the reading size on one line, then the label size on one line, and two lines only after that. */
const fits=(list,room,c,most)=>list.every(s=>{const l=wrap(s,room,c);return l.length<=most&&l.every(q=>width(q,c)<=room)});
const fit=(list,room,c='',most=2)=>{const small=(c+' l').trim();return fits(list,room,c,1)?c:most>1&&fits(list,room,small,1)?small:fits(list,room,c,most)?c:small};
/* A name on an axis is quiet until it is the one marked. */
const tone=(c,on)=>has(c,'l')?(on?'l s':'l'):(on?'s':'q');
const text=(x,y,s,cls='',a='start')=>`<text x="${f(x)}" y="${f(y)}" class="${cls}" text-anchor="${a}">${esc(clean(s))}</text>`;
/* mid sets one line on the height y; block does the same for several. */
const mid=(x,y,s,cls='',a='start')=>text(x,y+sizeOf(cls)*.35,s,cls,a);
const lines=(x,y,ls,cls='',a='start')=>ls.map((l,i)=>text(x,y+i*lead(cls),l,cls,a)).join('');
const block=(x,y,ls,cls='',a='start')=>lines(x,y+sizeOf(cls)*.35-(ls.length-1)*lead(cls)/2,ls,cls,a);
/* Two corners, the slide's own: 12 on a mark that carries a value, 22 on a box that carries a name. */
const RB=12,RN=22;
const rect=(x,y,w,h,r,cls)=>`<rect x="${f(x)}" y="${f(y)}" width="${f(Math.max(0,w))}" height="${f(Math.max(0,h))}" rx="${f(Math.max(0,Math.min(r*CF,w/2,h/2)))}" class="${cls}"/>`;
const line=(x1,y1,x2,y2,cls)=>`<line x1="${f(x1)}" y1="${f(y1)}" x2="${f(x2)}" y2="${f(y2)}" class="${cls}"/>`;
const missing=document.documentElement.lang.startsWith('zh')?'没有数据':'No data';
const num=(v,u='')=>{
  if(v==null)return '—';
  if(!Number.isFinite(v))throw Error('Expected a number or null.');
  const unit=u.trim();
  const sign=/^(?:S\$|US\$|[$€£¥￥])/.exec(unit)?.[0]||'';
  const rest=sign?unit.slice(sign.length):'';
  const value=Math.abs(v).toLocaleString('en-US',{maximumFractionDigits:15,minimumFractionDigits:sign&&!rest.trim()&&v%1!==0?2:0});
  if(sign){
    const prefix=(v<0?'−':'')+sign;
    const tail=rest.trim();
    if(!tail)return prefix+value;
    const tight=/^\s/.test(rest)?false:/^[/／]|^(?:[kKmMbB]|bn|tn|mn|万|亿|千|百|兆)(?:[/／].*)?$/.test(tail);
    return prefix+value+(tight?'':' ')+tail;
  }
  if(!unit)return (v<0?'−':'')+value;
  // A word unit takes one space; signs, percents, degrees, a rate written with a slash and scale marks stay against the number.
  const tight=/^[%‰°×/／]|^(?:x|k|K|M|B|bn|tn)$/.test(unit);
  return (v<0?'−':'')+value+(tight?'':' ')+unit;
};
const dot=(x,y,c='mid',r=7)=>`<circle cx="${f(x)}" cy="${f(y)}" r="${r}" class="${c}"/>`;
const axisMax=(d,values)=>{
  const largest=Math.max(0,...values.filter(x=>x!=null).map(Math.abs));
  if(d.max!=null&&(!Number.isFinite(d.max)||d.max<=0||d.max<largest))throw Error('The axis maximum must cover every value.');
  return d.max||largest||1;
};
const nice=m=>{const p=10**Math.floor(Math.log10(m||1));return [1,1.5,2,2.5,3,4,5,6,8,10].map(k=>k*p).find(k=>k>=m*.999)};
/* A column whose top corners are round and whose foot stands flat on the baseline. */
const col=(x,y,w,h,cls,r=RB)=>{r=Math.min(r*CF,w/2,Math.max(0,h));return `<path class="${cls}" d="M${f(x)} ${f(y+h)}V${f(y+r)}Q${f(x)} ${f(y)} ${f(x+r)} ${f(y)}H${f(x+w-r)}Q${f(x+w)} ${f(y)} ${f(x+w)} ${f(y+r)}V${f(y+h)}Z"/>`};
const bar=(x,y,w,h,cls,r=RB)=>{r=Math.min(r*CF,h/2,Math.max(0,w));return `<path class="${cls}" d="M${f(x)} ${f(y)}H${f(x+w-r)}Q${f(x+w)} ${f(y)} ${f(x+w)} ${f(y+r)}V${f(y+h-r)}Q${f(x+w)} ${f(y+h)} ${f(x+w-r)} ${f(y+h)}H${f(x)}Z"/>`};
function rounded(p,r=20){
  r=r*CF;let d=`M${f(p[0][0])} ${f(p[0][1])}`;
  for(let i=1;i<p.length-1;i++){const[a,b,c]=[p[i-1],p[i],p[i+1]],u=Math.hypot(b[0]-a[0],b[1]-a[1]),v=Math.hypot(c[0]-b[0],c[1]-b[1]),q=Math.min(r,u/2,v/2);if(!u||!v)continue;
    d+=`L${f(b[0]-(b[0]-a[0])/u*q)} ${f(b[1]-(b[1]-a[1])/u*q)}Q${f(b[0])} ${f(b[1])} ${f(b[0]+(c[0]-b[0])/v*q)} ${f(b[1]+(c[1]-b[1])/v*q)}`}
  const e=p[p.length-1];return d+`L${f(e[0])} ${f(e[1])}`;
}
function arrow(p,q,cls=''){const on=has(cls,'on'),a=Math.atan2(q[1]-p[1],q[0]-p[0]),s=on?18:13,w=.46;
  return `<path class="tip ${on?'on':''}" d="M${f(q[0])} ${f(q[1])}L${f(q[0]-s*Math.cos(a-w))} ${f(q[1]-s*Math.sin(a-w))}L${f(q[0]-s*Math.cos(a+w))} ${f(q[1]-s*Math.sin(a+w))}Z"/>`}
const back=(p,q,d)=>{const u=Math.hypot(q[0]-p[0],q[1]-p[1])||1;return [q[0]-(q[0]-p[0])/u*d,q[1]-(q[1]-p[1])/u*d]};
/* The steps from one total to another: where each starts and ends, the largest value reached, and how each is written. */
const bridge=d=>{let run=0;const b=d.items.map((i,k)=>{const t=i[2]==='total',a=t?0:run,e=t?i[1]:run+i[1];
    if(t&&k&&Math.abs(run-i[1])>1e-9)throw new Error(`the movements reach ${+run.toFixed(6)} and the total says ${i[1]}`);run=e;return{a,e,t}});
  return{b,max:Math.max(...b.map(o=>Math.max(o.a,o.e))),say:k=>(b[k].t?'':d.items[k][1]>0?'+':'\u2212')+num(Math.abs(d.items[k][1]),d.unit)}};
/* One cell of a heat grid. Six tones leave a deliberate contrast gap between dark and light labels. */
function cell(v,max,x,y,w,h,show,unit,peak){
  if(v<0)throw Error('Use bars for signed values.');
  const level=v==null?-1:Math.max(0,Math.min(5,Math.round(5*v/(max||1)))),c=peak&&v>0&&v===max?'vv':'v';
  const tplCell=inTpl();
  const heatVar=tplCell&&level>=0&&varRgb('--fig-heat-'+level)?`var(--fig-heat-${level})`:null;
  const cellFill=level<0?'var(--white)':(heatVar||(tplCell?'var(--whisper)':`color-mix(in oklab,var(--part-line) ${level*20}%,var(--whisper))`));
  const cellOpacity=tplCell&&!heatVar&&level>=0?`;fill-opacity:${Math.min(1,0.35+level*0.13).toFixed(2)}`:'';
  let s=`<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" rx="${RB*CF}" style="fill:${cellFill}${cellOpacity}"/>`;
  if(show){const label=v==null?'\u2014':num(v,unit),cx=x+w/2,cy=y+h/2;
    let plate=level>=4,cls=c;
    if(heatVar){
      // No plate: their ink, their paper, or the two neutrals, the first that holds 4.5:1 on the cell's own fill.
      const fill=varRgb('--fig-heat-'+level),ink=varRgb('--ink'),paper=varRgb('--paper');
      const cands=[[ink,'g-ink'],[paper,'g-paper'],[[0,0,0],'g-black'],[[255,255,255],'g-white']];
      let hit=null;
      if(fill)for(const [rgb,cl] of cands)if(rgb&&contrastRgb(rgb,fill)+1e-9>=MIN_CONTRAST){hit=cl;break}
      cls=c+' '+(hit||(fill&&contrastRgb([0,0,0],fill)>=contrastRgb([255,255,255],fill)?'g-black':'g-white'));
      plate=false;
    } else if(tplCell){cls=(level<0||level>=4)?c+' g-ink':c}
    if(plate){const pw=width(label,c)+(peak?20:12),ph=lead(c)+(peak?10:-2);s+=rect(cx-pw/2,cy-ph/2,pw,ph,RB,'plate')}
    s+=mid(cx,cy,label,cls,'middle')}
  return s;
}

const T={
columns(d,W,H){
  const band=W/d.items.length,w=Math.min(band*.56,154),max=axisMax(d,[...d.items.map(i=>i[1]),d.target?.value]);
  const c=fit(d.items.map(i=>i[0]),band-14),lab=d.items.map(i=>wrap(i[0],band-14,c)),foot=18+lead(c)*Math.max(...lab.map(l=>l.length)),top=d.target?94:58,ph=H-foot-top,y=v=>top+ph*(1-v/max);
  const vc=fit(d.items.filter(i=>i[1]!=null).map(i=>num(i[1],d.unit)),band-8,'v',1);
  const anyOn=d.items.some(i=>i[2]);
  let s=line(0,top+ph,W,top+ph,'axis');
  d.items.forEach(([name,v,on],k)=>{
    const x=band*(k+.5),fill=(on?'deep':'mid')+' s1';
    if(v<0)throw Error('Use bars for signed values.');
    if(v==null)s+=text(x,top+ph-18,d.none||missing,tone(c),'middle');
    else {
      s+=v===0?dot(x,y(0),fill):col(x-w/2,y(v),w,y(0)-y(v),fill);
      s+=markText(x,y(v)-(v?14:22),num(v,d.unit),on?(vc==='v'?'vv e':vc+' e'):vc,'middle',on?'--fig-mark':anyOn?'--fig-other':hasSeriesCss()?'--fig-series-1':'--mid');
    }
    s+=lines(x,top+ph+sizeOf(c)+12,lab[k],tone(c,on),'middle');
  });
  // A reference value is a dotted line, named in a legend above the plot and never on it.
  if(d.target)s+=line(0,y(d.target.value),W,y(d.target.value),'axis dash')+line(1,11,37,11,'axis dash')+text(48,17,d.target.label,'l');
  return s;
},
bars(d,W,H){
  const items=[...d.items].sort((a,b)=>(b[1]??-Infinity)-(a[1]??-Infinity));
  const signed=items.some(i=>i[1]<0),max=axisMax(d,items.map(i=>i[1]));
  const lw=Math.min(W*.4,Math.max(...items.map(i=>width(i[0],'s')))+32),band=H/items.length,h=Math.min(band*.52,62);
  const vw=Math.max(...items.map(i=>width(i[1]==null?missing:num(i[1],d.unit),'vv')))+20;
  const run=(W-lw)/(signed?2:1)-vw,origin=signed?(W+lw)/2:lw;
  if(run<=0)throw Error('Shorten the bar labels or use a full-width chart.');
  let s=signed?line(origin,0,origin,H,'axis'):'';
  items.forEach(([name,v,on],k)=>{
    const y=band*(k+.5),c=on?'s':'q',fill=(on?'deep':'mid')+' s1';
    s+=block(0,y,wrap(name,lw-20,c),c);
    if(v==null){s+=mid(origin+18,y,d.none||missing,'q');return}
    const w=run*Math.abs(v)/max;
    if(v===0)s+=dot(origin,y,fill);
    else if(v<0)s+='<g transform="translate('+2*origin+' 0) scale(-1 1)">'+bar(origin,y-h/2,w,h,fill)+'</g>';
    else s+=bar(origin,y-h/2,w,h,fill);
    s+=markMid(origin+(v<0?-1:1)*(w+16),y,num(v,d.unit),on?'vv e':'v',v<0?'end':'start',on?'--fig-mark':items.some(i=>i[2])?'--fig-other':hasSeriesCss()?'--fig-series-1':'--mid');
  });
  return s;
},
grouped(d,W,H){
  const m=d.series.length,band=W/d.items.length,g=6,w=Math.min((band*.74-g*(m-1))/m,96),max=axisMax(d,d.items.flatMap(i=>i[1]));
  const c=fit(d.items.map(i=>i[0]),band-14),lab=d.items.map(i=>wrap(i[0],band-14,c)),foot=18+lead(c)*Math.max(...lab.map(l=>l.length)),top=92,ph=H-foot-top;
  const vc=fit(d.items.flatMap(i=>i[1]).filter(v=>v!=null).map(v=>num(v,d.unit)),w+g-4,'v',1);
  const focus=Number.isInteger(d.focus)&&d.focus>=0?d.focus:-1,midPale=k=>focus<0?k:k-(k>focus?1:0);
  const fill=k=>(focus>=0&&k===focus?'deep':['mid','pale'][midPale(k)%2])+' s'+(k+1);
  const mvar=j=>hasSeriesCss()?`--fig-series-${j+1}`:(focus>=0&&j===focus?'--fig-main':(['mid','pale'][midPale(j)%2]==='mid'?'--mid':'--pale'));
  let s='',lx=0;d.series.forEach((q,k)=>{s+=dot(lx+9,11,fill(k),9)+text(lx+28,17,q,k===focus?'l s':'l');lx+=width(q,'l s')+64});
  d.items.forEach((i,k)=>{const x0=band*k+(band-(w*m+g*(m-1)))/2;
    i[1].forEach((v,j)=>{const h=v==null?0:ph*v/max,x=x0+j*(w+g);if(v<0)throw Error('Use bars for signed values.');
      s+=(v==null?'':v===0?dot(x+w/2,top+ph,fill(j)):col(x,top+ph-h,w,h,fill(j)))+markText(x+w/2,top+ph-h-14,v==null?'—':num(v,d.unit),j===focus?vc+' e':has(vc,'l')?'l':'q','middle',mvar(j))});
    s+=lines(band*(k+.5),top+ph+sizeOf(c)+12,lab[k],tone(c),'middle')});
  return s+line(0,top+ph,W,top+ph,'axis');
},
stacked(d,W,H){
  const n=d.items.length,lw=Math.max(...d.items.map(i=>width(i[0],'s')))+32,band=H/n,h=Math.min(band*.78,144),pw=W-lw;let s='';
  const tpl=inTpl(),maxParts=Math.max(...d.items.map(i=>i[1].length),0),picks=[];
  if(tpl)for(let j=0;j<maxParts;j++)picks.push(onFillPick(varRgb('--fig-share-'+(j+1))?'--fig-share-'+(j+1):varRgb('--fig-part-'+(j+1))?'--fig-part-'+(j+1):'--part-'+(j+1)));
  const legend=tpl&&picks.some(x=>!x);
  if(legend){
    // A part that holds neither ink nor light keeps its colour; its name and value stand in a legend under the bar.
    const leadH=lead('');
    d.items.forEach((i,k)=>{
      const sum=i[1].reduce((a,b)=>a+b,0);let x=lw;
      if(!sum||i[1].length>4||i[1].some(v=>!Number.isFinite(v)||v<0))throw Error('Stacked charts need complete, nonnegative parts and a positive total.');
      const entries=i[1].map((v,j)=>({j,name:d.series[j],val:num(v,d.unit),w:16+width(d.series[j],'')+12+width(num(v,d.unit),'v')}));
      const lines=[];let line=[],used=0;
      for(const e of entries){const add=(line.length?32:0)+e.w;if(line.length&&used+add>pw){lines.push(line);line=[];used=0}
        used+=(line.length?32:0)+e.w;line.push(e)}
      if(line.length)lines.push(line);
      const legH=lines.length*leadH,bh=Math.max(14,Math.min(120,band-legH-28)),top=band*k+Math.max(0,(band-(bh+12+legH))/2);
      s+=mid(0,top+bh/2,i[0],'s');
      i[1].forEach((v,j)=>{const w=pw*v/sum;s+=rect(x+3,top,w-6,bh,RB,'part-'+(j+1));x+=w});
      let ly=top+bh+12;
      for(const ln of lines){let lx=lw;
        for(const e of ln){const cy=ly+leadH/2;s+=dot(lx+7,cy,'part-'+(e.j+1),6)+mid(lx+18,cy,e.name,'')+mid(lx+18+width(e.name,'')+12,cy,e.val,'v');lx+=32+e.w}
        ly+=leadH}
    });
    return s;
  }
  d.items.forEach((i,k)=>{const sum=i[1].reduce((a,b)=>a+b,0),y=band*k+(band-h)/2;let x=lw;s+=mid(0,y+h/2,i[0],'s');
    if(!sum||i[1].length>4||i[1].some(v=>!Number.isFinite(v)||v<0))throw Error('Stacked charts need complete, nonnegative parts and a positive total.');
    i[1].forEach((v,j)=>{const w=pw*v/sum,pk=picks[j]?' '+picks[j]:'';
      if(w<Math.max(width(num(v,d.unit),'v'),width(d.series[j],'l'))+16||h<86)throw Error('The part "'+d.series[j]+'" of "'+i[0]+'" is too narrow for its label. Shorten the series names, or use a table.');
      s+=rect(x+3,y,w-6,h,RB,'part-'+(j+1))+text(x+w/2,y+h/2-8,d.series[j],'l p'+(j+1)+pk,'middle')+text(x+w/2,y+h/2+24,num(v,d.unit),'v p'+(j+1)+pk,'middle');x+=w})});
  return s;
},
waterfall(d,W,H){
  const n=d.items.length,band=W/n,w=Math.min(band*.64,150),{b,max,say}=bridge(d);
  const c=fit(d.items.map(i=>i[0]),band-10),lab=d.items.map(i=>wrap(i[0],band-10,c)),foot=18+lead(c)*Math.max(...lab.map(l=>l.length)),top=58,ph=H-foot-top,y=v=>top+ph*(1-v/max);
  const vc=fit(d.items.map((_,k)=>say(k)),band-6,'v',1);let s='';
  b.forEach((o,k)=>{const x=band*k+(band-w)/2,hi=Math.max(o.a,o.e),lo=Math.min(o.a,o.e),on=k===d.focus,fill=on?'deep':o.t?'mid':'pale';
    s+=o.t?col(x,y(hi),w,y(lo)-y(hi),fill):rect(x,y(hi),w,y(lo)-y(hi),RB,fill);
    if(k<n-1)s+=line(x+w,y(o.e),x+band,y(o.e),'grid');
    s+=markText(x+w/2,y(hi)-14,say(k),on?(vc==='v'?'vv e':vc+' e'):vc,'middle',on?'--fig-main':o.t?'--mid':'--pale')+lines(x+w/2,top+ph+sizeOf(c)+12,lab[k],tone(c,on||o.t),'middle')});
  return s+line(0,top+ph,W,top+ph,'axis');
},
line(d,W,H,o={}){
  o.says=true;const all=d.series.flatMap(s=>s.values).filter(v=>v!=null),hi=d.max||nice(axisMax(d,all)),ticks=d.ticks||[...new Set([0,all.every(Number.isInteger)?Math.floor(hi/2):hi/2,hi])],lw=Math.max(...ticks.map(t=>width(num(t,d.unit),'l')))+18;
  const rw=o.ends===false?Math.max(12,width(d.x.at(-1),'l')/2+2):Math.max(...d.series.map(s=>Math.max(width(s.name,'l s'),width(s.values.at(-1)==null?missing:num(s.values.at(-1),d.unit),'vv'))))+26,top=d.mark?64:24,foot=44,ph=H-top-foot,pw=W-lw-rw,n=d.x.length,X=i=>lw+pw*i/(n-1),Y=v=>top+ph*(1-v/hi);let s='';
  ticks.forEach(t=>{s+=line(lw,Y(t),lw+pw,Y(t),t?'grid':'axis')+mid(lw-14,Y(t),num(t,d.unit),'l','end')});
  const step=Math.ceil(Math.max(...d.x.map(q=>width(q,'l')))*1.35/(pw/(n-1)));d.x.forEach((q,i)=>{if((n-1-i)%step===0)s+=text(X(i),H-10,q,'l','middle')});
  if(d.mark){const x=X(d.mark.at),r=x>lw+pw*.62;s+=line(x,20,x,top+ph,'axis dash')+text(x+(r?-16:16),36,d.mark.text,'l s',r?'end':'start')}
  if(n<2||all.some(v=>v<0)||d.series.some(q=>q.values.length!==n))throw Error('Use two or more dates and one nonnegative value or null per date.');
  axisMax(d,all);
  const ends=[];
  for(const q of [...d.series].sort((a,b)=>Number(!!a.focus)-Number(!!b.focus))){
    const k=d.series.indexOf(q)+1;
    let path='',points='';
    q.values.forEach((v,i)=>{
      if(v==null)return;
      const x=X(i),y=Y(v),start=q.values[i-1]==null,stop=q.values[i+1]==null;
      path+=(start?'M':'L')+f(x)+' '+f(y);
      if(start||stop)points+=dot(x,y,(q.focus?'deep':'mid')+' s'+k,q.focus?8:6);
    });
    if(path)s+=`<path class="ln ${q.focus?'on':''} ${q.dash?'dash':''} s${k}" d="${path}"/>`+points;
    const end=q.values.at(-1);
    ends.push({q,x:X(n-1)+22,y:end==null?top+ph/2:Y(end),end,mvar:hasSeriesCss()?`--fig-series-${k}`:(q.focus?'--fig-main':'--mid')});
  }
  if(o.ends===false)return s;
  ends.sort((a,b)=>a.y-b.y);
  for(let i=ends.length-1;i>=0;i--)ends[i].y=Math.min(ends[i].y,i===ends.length-1?top+ph-18:ends[i+1].y-72);
  ends.forEach((e,i)=>{
    e.y=Math.max(e.y,i?ends[i-1].y+72:28);
    s+=markText(e.x,e.y+8,e.end==null?missing:num(e.end,d.unit),e.q.focus?'vv e':'v','start',e.mvar)+text(e.x,e.y+34,e.q.name,e.q.focus?'l s':'l');
  });
  return s;
},
scatter(d,W,H,o={}){
  o.says=true;  const lw=Math.max(...d.y.ticks.map(t=>width(num(t),'l')))+26,foot=70,top=52,pw=W-lw-20,ph=H-top-foot,X=v=>lw+pw*v/d.x.max,Y=v=>top+ph*(1-v/d.y.max);let s='';
  d.y.ticks.forEach(t=>s+=line(lw,Y(t),lw+pw,Y(t),t?'grid':'axis')+mid(lw-14,Y(t),num(t),'l','end'));d.x.ticks.forEach(t=>s+=text(X(t),top+ph+30,num(t),'l','middle'));
  s+=text(lw+pw,H-4,d.x.label,'l','end')+text(0,18,d.y.label,'l');
  d.points.filter(p=>!p[3]).forEach(p=>{s+=dot(X(p[0]),Y(p[1]),'mid',10)});
  d.points.filter(p=>p[3]).forEach(p=>{const r=X(p[0])>lw+pw*.7;s+=dot(X(p[0]),Y(p[1]),'deep',16)+markMid(X(p[0])+(r?-30:30),Y(p[1]),p[2],'v e halo',r?'end':'start','--fig-main')});
  return s;
},
/* The shape is the subject: where names at the reading size would take its room, they take the label size. */
radar(d,W,H,o={}){
  o.says=true;  const n=d.axes.length,room=c=>Math.min(H/2-48,W/2-Math.max(...d.axes.map(a=>width(a,c)))-30),c=room('')<(H/2-48)*.9?'l':'',R=room(c),cx=W/2,cy=H/2+(n%2?R*.05:0),pt=(i,v)=>[cx+R*v*Math.sin(i*2*Math.PI/n),cy-R*v*Math.cos(i*2*Math.PI/n)],poly=v=>v.map((q,i)=>pt(i,q).map(f).join(',')).join(' ');let s='';
  if(R<60)throw Error('Shorten the axis names or use a full-width chart.');
  [.25,.5,.75,1].forEach(k=>s+=`<polygon class="grid" fill="none" points="${poly(d.axes.map(()=>k))}"/>`);
  d.axes.forEach((a,i)=>{const[x,y]=pt(i,1),u=cx+(R+22)*Math.sin(i*2*Math.PI/n),v=cy-(R+22)*Math.cos(i*2*Math.PI/n);s+=line(cx,cy,x,y,'grid')+mid(u,v,a,c,Math.abs(u-cx)<20?'middle':u>cx?'start':'end')});
  const anyFocus=d.series.some(q=>q&&q.focus);
  [...d.series].sort((a,b)=>(a.focus?1:0)-(b.focus?1:0)).forEach(q=>{const orig=d.series.indexOf(q),si=orig+1,v=q.values.map(k=>k/d.max),dash=!q.focus&&(anyFocus||orig!==0);s+=q.focus?`<polygon class="area s${si}" points="${poly(v)}"/>`:`<polygon class="ln${dash?' dash':''} s${si}" points="${poly(v)}"/>`;if(q.focus)v.forEach((k,i)=>{const p=pt(i,k);s+=dot(p[0],p[1],'deep s'+si,8)})});
  return s;
},
heat(d,W,H,o={}){
  const lw=Math.max(...d.rows.map(r=>width(r[0],'s')))+26,top=38,g=6,cw=(W-lw)/d.cols.length,ch=(H-top)/d.rows.length,max=Math.max(...d.rows.flatMap(r=>r[1]));let s='';
  const step=Math.ceil(Math.max(...d.cols.map(c=>width(c,'l')))*1.2/cw);d.cols.forEach((c,i)=>{if(i%step===0)s+=text(lw+cw*(i+.5),18,c,'l','middle')});
  o.says=!(d.values!==false&&cw>52);
  d.rows.forEach(([name,values],j)=>{
    s+=mid(0,top+ch*(j+.5),name,'s');
    values.forEach((v,i)=>s+=cell(v,max,lw+cw*i+g/2,top+ch*j+g/2,cw-g,ch-g,d.values!==false&&cw>52,d.unit,true));
  });
  return s;
},
dots(d,W,H){
  if(!(d.value>=0)||d.value>(d.total||100))throw new Error(`${d.value} of ${d.total||100} is not a share`);
  const n=d.total||100,cols=d.cols||(W>H*1.6?20:10),rows=Math.ceil(n/cols),c=Math.min(W/cols,H/rows),r=c*.36,x0=(W-c*cols)/2,y0=(H-c*rows)/2;let s='';
  for(let i=0;i<n;i++)s+=dot(x0+c*(i%cols+.5),y0+c*(Math.floor(i/cols)+.5),i<d.value?'deep':'hole',f(i<d.value?r:r-1));
  return s;
},
funnel(d,W,H){
  const n=d.items.length,lw=Math.max(...d.items.map(i=>width(i[0],'s')))+36,rw=Math.max(...d.items.map(i=>width(num(i[1],d.unit),'vv')))+24,band=H/n,h=Math.min(band*.64,80),max=d.items[0][1];
  return d.items.map((i,k)=>{const y=band*(k+.5),w=(W-lw-rw)*i[1]/max,on=k===d.focus;return mid(0,y,i[0],on?'s':'q')+bar(lw,y-h/2,w,h,on?'deep':'mid')+markMid(lw+w+16,y,num(i[1],d.unit),on?'vv e':'v','start',on?'--fig-main':'--mid')}).join('');
},
gantt(d,W,H){
  const lw=Math.max(...d.rows.map(r=>width(r[0],'s')))+40,top=48,foot=d.gates?44:0,n=d.cols.length,cw=(W-lw)/n,ch=(H-top-foot)/d.rows.length,h=Math.min(ch*.62,56);
  const step=Math.ceil(Math.max(...d.cols.map(c=>width(c,'l')))*1.15/cw),gateX=(d.gates||[]).map(g=>lw+cw*g[0]),tpl=inTpl();
  const rows=d.rows.map((r,k)=>{const y=top+ch*(k+.5),x=lw+cw*r[1],w=cw*r[2],c=r[4]?'s w':'',cr=r[4]?'s':'',bc=tpl?'l tl':cr;
    const tw=width(r[3],c),ow=width(r[3],bc),cross=(gx,t)=>gateX.some(g=>g>=gx&&g<=gx+t);
    let inside=tw+40<w&&!cross(x+22,tw),cls=c;
    if(tpl&&inside){const pick=onFillPick(r[4]?'--fig-main':'--pale');if(pick)cls=r[4]?'s '+pick:pick;else inside=false}
    const right=x+w+12,rightFits=right+ow<=W,left=x-10;let at,lb=null;
    if(inside)at=mid(x+22,y,r[3],cls);
    else if(rightFits&&!cross(right,ow)){at=mid(right,y,r[3],bc);lb={x0:right,x1:right+ow,c:bc,n:1,a:'start'}}
    else if(left-ow>=0&&!cross(left-ow,ow)){at=mid(left,y,r[3],bc,'end');lb={x0:left-ow,x1:left,c:bc,n:1,a:'end'}}
    else if(tpl){
      const room=W-right,ls=room>=48?wrap(r[3],room,bc):[],wmax=ls.length?Math.max(...ls.map(q=>width(q,bc))):0;
      if(ls.length&&ls.length<=2&&!cross(right,wmax)){at=block(right,y,ls,bc);lb={x0:right,x1:right+wmax,c:bc,n:ls.length,a:'start'}}
      else if(rightFits){at=mid(right,y,r[3],bc);lb={x0:right,x1:right+ow,c:bc,n:1,a:'start'}}
      else {at=mid(left,y,r[3],bc,'end');lb={x0:left-ow,x1:left,c:bc,n:1,a:'end'}}
    } else if(rightFits){at=mid(right,y,r[3],cr);lb={x0:right,x1:right+ow,c:cr,n:1,a:'start'}}
    else {at=mid(left,y,r[3],cr,'end');lb={x0:left-ow,x1:left,c:cr,n:1,a:'end'}}
    const box=lb?(()=>{const sz=sizeOf(lb.c),ld=lead(lb.c),b0=y+sz*.35,b1=b0+(lb.n-1)*ld;return {x0:lb.x0-6,x1:lb.x1+6,y0:b0-sz*.85-4,y1:b1+sz*.25+4}})():null;
    return {r,y,x,w,at,box};
  });
  let s='';
  d.cols.forEach((c,i)=>{s+=(i%step?'':text(lw+cw*(i+.5),20,c,'l','middle'));const gx=lw+cw*i,g0=top-12,g1=H-foot;
    // A label outside its bar is not crossed by a grid line: the line stops around its words.
    const cuts=rows.map(q=>q.box).filter(b=>b&&gx>=b.x0&&gx<=b.x1&&b.y1>g0&&b.y0<g1).sort((a,b)=>a.y0-b.y0).reduce((out,c)=>{const l=out.at(-1);if(l&&c.y0<=l[1])l[1]=Math.max(l[1],c.y1);else out.push([c.y0,c.y1]);return out},[]);
    let cur=g0;for(const[a,b]of cuts){if(a>cur)s+=line(gx,cur,gx,a,'grid');cur=Math.max(cur,b)}if(cur<g1)s+=line(gx,cur,gx,g1,'grid')});
  rows.forEach(({r,y,x,w,at})=>{s+=mid(0,y,r[0],r[4]?'s':'q')+rect(x+3,y-h/2,w-6,h,RB,r[4]?'deep':'pale')+at});
  (d.gates||[]).forEach((g,i)=>{const x=gateX[i];s+=line(x,top-12,x,H-foot+8,'axis')+text(x,H-6,g[1],'l s',x>W-120?'end':'middle')});
  return s;
},
/* Who says what to whom, read like a table: a name heads each column, and each message is a row. */
sequence(d,W,H){
  const n=d.actors.length,cw=W/n,X=i=>cw*(i+.5),head=52,mh=(H-head-6)/d.messages.length;let s=line(0,head,W,head,'axis');
  d.actors.forEach((a,i)=>{s+=line(X(i),head,X(i),H,'grid')+text(X(i),28,a,'s','middle')});
  d.messages.forEach((m,k)=>{const y=head+mh*(k+.5)+16,a=X(m[0]),b=X(m[1]),o=m[3]||{},c=(o.focus?'on ':'')+(o.reply?'dash':''),e=[b+(b>a?-5:5),y],from=dot(a,y,'tip '+(o.focus?'on':''),o.focus?7:5);
    if(a===b){s+=`<path class="edge ${c}" d="${rounded([[a,y-16],[a+60,y-16],[a+60,y+16],[a+16,y+16]],14)}"/>`+arrow([a+60,y+16],[a+5,y+16],c)+mid(a+78,y,m[2],o.focus?'s e':'');return}
    s+=from+line(a,y,...back([a,y],e,o.focus?14:10),'edge '+c)+arrow([a,y],e,c)+text((a+b)/2,y-16,m[2],o.focus?'s e':'','middle')});
  return s;
},
loop(d,W,H){
  const n=d.items.length,bw=Math.min(W*.27,330),bh=104,rx=W/2-bw/2-4,ry=H/2-bh/2-4,cx=W/2,cy=H/2,P=t=>[cx+rx*Math.sin(t),cy-ry*Math.cos(t)],C=d.items.map((_,i)=>P(i*2*Math.PI/n));let s='';
  const hit=(p,c,m)=>Math.abs(p[0]-c[0])<bw/2+m&&Math.abs(p[1]-c[1])<bh/2+m;
  d.items.forEach((_,i)=>{const j=(i+1)%n,pts=[];for(let k=0;k<=160;k++){const p=P((i+k/160)*2*Math.PI/n);if(!hit(p,C[i],10)&&!hit(p,C[j],10))pts.push(p)}if(pts.length<3)return;const on=i===d.focusEdge?'on':'';s+=`<path class="edge ${on}" d="M${pts.slice(0,-2).map(p=>p.map(f).join(' ')).join('L')}"/>`+arrow(pts.at(-5)||pts[0],pts.at(-1),on)});
  d.items.forEach((q,i)=>{const on=i===d.focus,w=on?' w':'',[x,y]=C[i];s+=rect(x-bw/2,y-bh/2,bw,bh,RN,'box '+(on?'on':''))+(q[1]?text(x,y-2,q[0],'s'+w,'middle')+text(x,y+26,q[1],'l'+w,'middle'):mid(x,y,q[0],'s'+w,'middle'))});
  if(d.center)s+=block(cx,cy,wrap(d.center,W*.3,'h'),'h e','middle');
  return s;
},
venn(d,W,H){
  const three=d.sets.length===3,R=three?H*.31:Math.min(H*.46,W*.27),cx=W/2,cy=H/2,o=R*.62,C=three?[[cx-o,cy-R*.5],[cx+o,cy-R*.5],[cx,cy+R*.54]]:[[cx-o,cy],[cx+o,cy]];
  let s=C.map(c=>`<circle class="see" cx="${f(c[0])}" cy="${f(c[1])}" r="${f(R)}"/>`).join('');
  const L=three?[[C[0][0]-R-24,C[0][1],'end'],[C[1][0]+R+24,C[1][1],'start'],[C[2][0]+R+24,C[2][1]+R*.3,'start']]:[[C[0][0]-R*.34,cy,'middle'],[C[1][0]+R*.34,cy,'middle']];
  d.sets.forEach((q,i)=>s+=block(L[i][0],L[i][1],wrap(q,three?250:R*.9,'s'),'s',L[i][2]));
  const m=wrap(d.overlap,R*.62,'s'),h=m.length*30+26,w=Math.max(...m.map(q=>width(q,'s')))+44,y=three?cy-R*.13:cy;
  return s+rect(cx-w/2,y-h/2,w,h,RN,'deep')+block(cx,y,m,'s w','middle');
},
/* Nodes on a grid, joined by right-angled edges. lanes are rows with an owner; zones are columns with a name.
   A box is an outline, and only the one that matters is filled. Names take the reading size while each fits its own box on two lines. */
map(d,W,H){
  const lw=d.lanes?Math.max(...d.lanes.map(l=>width(l,'s')))+48:0,tz=d.zones?68:0,cw=(W-lw)/d.cols,ch=(H-tz)/d.rows,big=cw>=250&&ch>=170&&!d.lanes,wide=q=>Math.min(cw*(q.w||d.gap||.72),q.maxw||(q.fields?380:big?360:330)),
    nc=big?'h':d.nodes.every(q=>q.fields||fits([q.name],wide(q)-32,'s',2))?'s':'s l',nodes={};let under='',edges='',over='',s='';
  (d.lanes||[]).forEach((l,i)=>under+=line(0,tz+ch*i+1,W,tz+ch*i+1,'grid')+block(0,tz+ch*(i+.5),wrap(l,lw-24,'s'),'s'));
  if(d.lanes)under+=line(0,H-1,W,H-1,'grid');
  (d.zones||[]).forEach(z=>{const x=lw+cw*z[0],w=cw*(z[1]-z[0]+1);under+=rect(x+5,0,w-10,5,2.5,'rail')+text(x+w/2,38,z[2],'l s','middle')});
  d.nodes.forEach(q=>{const w=wide(q),ls=q.fields?[]:wrap(q.name,w-32,nc),
    h=q.fields?88+q.fields.length*52:Math.min(ch*.86,Math.max(big?(q.sub?116:92):(q.sub?104:80),ls.length*lead(nc)+(q.sub?26:0)+44));
    nodes[q.id]={...q,x:lw+cw*(q.at[0]+.5),y:tz+ch*(q.at[1]+.5),W:w,H:h,ls}});
  // Records in one row stand on one line: their names level, however many fields each holds, and a link joins them at the name.
  const all=Object.values(nodes),recs=all.filter(n=>n.fields);
  for(const n of recs)n.tall=Math.max(...recs.filter(m=>m.at[1]===n.at[1]).map(m=>m.H));
  for(const n of recs){n.y+=(n.H-n.tall)/2;n.py=n.y-n.H/2+38}
  const port=(n,s)=>s==='r'?[n.x+n.W/2,n.py??n.y]:s==='l'?[n.x-n.W/2,n.py??n.y]:s==='t'?[n.x,n.y-n.H/2]:[n.x,n.y+n.H/2];
  (d.edges||[]).forEach(e=>{const a=nodes[e.from],b=nodes[e.to],dx=b.at[0]-a.at[0],dy=b.at[1]-a.at[1];let[u,v]=e.sides||(d.tree?['b','t']:!dx?(dy>0?['b','t']:['t','b']):dx>0?['r','l']:['l','r']);
    const p=port(a,u),q=port(b,v),pad=e.plain?0:6,hor=k=>k==='r'||k==='l';let pts;
    if(e.via==='below'||e.via==='above'){const yy=e.via==='below'?Math.max(...all.map(n=>n.y+n.H/2))+34:Math.min(...all.map(n=>n.y-n.H/2))-34;const k=e.via==='below'?'b':'t',p2=port(a,k),q2=port(b,k);pts=[p2,[p2[0],yy],[q2[0],yy],q2]}
    else if(hor(u)&&hor(v)){const m=e.bend!=null?p[0]+(q[0]-p[0])*e.bend:(p[0]+q[0])/2;pts=Math.abs(p[1]-q[1])<2?[p,q]:[p,[m,p[1]],[m,q[1]],q]}
    else if(!hor(u)&&!hor(v)){const m=(p[1]+q[1])/2;pts=Math.abs(p[0]-q[0])<2?[p,q]:[p,[p[0],m],[q[0],m],q]}
    else pts=hor(u)?[p,[q[0],p[1]],q]:[p,[p[0],q[1]],q];
    const c=(e.focus?'on ':'')+(e.dash?'dash':''),z=pts.length,end=back(pts[z-2],pts[z-1],pad),cut=back(pts[z-2],pts[z-1],e.plain?0:pad+(e.focus?14:10));
    edges+=`<path class="edge ${c}" d="${rounded([...pts.slice(0,-1),cut])}"/>`+(e.plain?'':arrow(pts[z-2],end,c));
    if(e.label){let best=0,bi=0;for(let i=0;i<z-1;i++){const l=Math.hypot(pts[i+1][0]-pts[i][0],pts[i+1][1]-pts[i][1]);if(l>best){best=l;bi=i}}
      const m=[(pts[bi][0]+pts[bi+1][0])/2,(pts[bi][1]+pts[bi+1][1])/2],lc=e.focus?'l s e':'l';
      over+=Math.abs(pts[bi][1]-pts[bi+1][1])<2?text(m[0],m[1]-12,e.label,lc,'middle'):mid(m[0]+16,m[1]-(e.plain?0:4),e.label,lc)}
  });
  all.forEach(n=>{const x=n.x-n.W/2,y=n.y-n.H/2,c='box '+(n.focus?'on':n.outside?'out':''),w=n.focus?' w':'';
    if(n.fields){s+=rect(x,y,n.W,n.H,RN,c)+text(x+28,y+48,n.name,'h'+w)+line(x+28,y+72,x+n.W-28,y+72,n.focus?'axis inv':'axis');n.fields.forEach((q,i)=>s+=text(x+28,y+114+i*52,q,(String(q).includes('*')?'s':'')+w));return}
    const lh=lead(nc),y0=n.y-(n.ls.length*lh+(n.sub?26:0))/2;
    s+=rect(x,y,n.W,n.H,n.round?n.H/2:RN,c)+n.ls.map((q,i)=>mid(n.x,y0+(i+.5)*lh,q,nc+w,'middle')).join('')+(n.sub?text(n.x,y0+n.ls.length*lh+19,n.sub,'l'+w,'middle'):'')});
  return under+edges+s+over;
}};
/* Down the page. On a phone the width is fixed and the height is free, so a figure is drawn again to be read downwards:
   a category is a line of its own (its name, a bar from zero under it, the value after the bar), and a diagram is its boxes in order,
   each with the arrows that leave it. Each form returns its drawing and the height it took. Any form, here or above, that does not
   write every number it shows sets o.says, and the figure's sentence is then set beside it. */
const BAR=26;
function rows(items,W,o){
  const signed=items.some(i=>i[1]<0),say=items.map(i=>i[1]==null?null:num(i[1],o.unit)),vw=Math.max(0,...items.map((i,k)=>say[k]==null?0:width(say[k],i[2]?'vv':'v')))+14;
  const track=W-vw,origin=signed?track/2:0,run=signed?track/2:track;let y=o.top||0,s='';const top=y;
  items.forEach(([name,v,on],k)=>{const c=tone('',on),ls=wrap(name,W,c);
    s+=lines(0,y+sizeOf(c),ls,c);y+=ls.length*lead(c)+6;
    const cy=y+BAR/2,fill=(on?'deep':'mid')+(o.s1?' s1':''),w=v==null?0:run*Math.abs(v)/o.max;
    if(v==null)s+=mid(0,cy,o.none||missing,'q');
    else{
      s+=v===0?dot(origin+(signed?0:7),cy,fill):v<0?`<g transform="translate(${f(2*origin)} 0) scale(-1 1)">${bar(origin,y,w,BAR,fill)}</g>`:bar(origin,y,w,BAR,fill);
      const mv=o.mvar?o.mvar(on):'';
      s+=signed?markMid(W,cy,say[k],on?'vv e':'v','end',mv):markMid((v?w:14)+12,cy,say[k],(on?'vv e':'v')+' halo','start',mv);
    }
    y+=BAR+22});
  return [(signed?line(origin,top,origin,y-22,'axis'):'')+s,y-12,track];
}
const SIDE={r:'b',l:'t',t:'l',b:'r'};
const D={
columns(d,W){
  if(d.items.some(i=>i[1]<0))throw Error('Use bars for signed values.');
  const anyOn=d.items.some(i=>i[2]),mvar=on=>on?'--fig-mark':anyOn?'--fig-other':hasSeriesCss()?'--fig-series-1':'--mid';
  const max=axisMax(d,[...d.items.map(i=>i[1]),d.target?.value]),[s,h,track]=rows(d.items,W,{max,unit:d.unit,none:d.none,top:d.target?40:0,s1:true,mvar});
  // A reference value is a dotted line down the page behind the bars, named above them.
  return [(d.target?line(track*d.target.value/max,34,track*d.target.value/max,h,'axis dash')+line(1,12,37,12,'axis dash')+text(48,19,d.target.label,'l'):'')+s,h];
},
bars(d,W){const items=[...d.items].sort((a,b)=>(b[1]??-Infinity)-(a[1]??-Infinity)),anyOn=items.some(i=>i[2]),mvar=on=>on?'--fig-mark':anyOn?'--fig-other':hasSeriesCss()?'--fig-series-1':'--mid';return rows(items,W,{max:axisMax(d,items.map(i=>i[1])),unit:d.unit,none:d.none,s1:true,mvar})},
funnel(d,W){return rows(d.items.map((i,k)=>[i[0],i[1],k===d.focus]),W,{max:d.items[0][1],unit:d.unit,mvar:on=>on?'--fig-main':'--mid'})},
grouped(d,W){
  const max=axisMax(d,d.items.flatMap(i=>i[1])),focus=Number.isInteger(d.focus)&&d.focus>=0?d.focus:-1,midPale=k=>focus<0?k:k-(k>focus?1:0),fill=k=>(focus>=0&&k===focus?'deep':['mid','pale'][midPale(k)%2])+' s'+(k+1),radarFig=HOST&&HOST.dataset&&HOST.dataset.fig==='radar',radarLook=radarFig&&focus>=0&&Boolean(varRgb('--fig-radar-focus')),mvar=j=>radarFig?(radarLook?(j===focus?'--fig-mark':'--fig-other'):inTpl()?`--fig-series-${j+1}`:(['mid','pale'][midPale(j)%2]==='mid'?'--mid':'--pale')):hasSeriesCss()?`--fig-series-${j+1}`:(focus>=0&&j===focus?'--fig-main':(['mid','pale'][midPale(j)%2]==='mid'?'--mid':'--pale')),h=20;let s='',y=0;
  const vw=Math.max(...d.items.flatMap(i=>i[1]).map(v=>width(v==null?missing:num(v,d.unit),'v')))+14,track=W-vw;
  (d.series||[]).forEach((q,k)=>{s+=dot(9,y+12,fill(k),9)+text(28,y+19,q,k===focus?'l s':'l');y+=30});if(y)y+=14;
  d.items.forEach(i=>{const ls=wrap(i[0],W,'s');s+=lines(0,y+sizeOf('s'),ls,'s');y+=ls.length*lead('s')+6;
    i[1].forEach((v,j)=>{const cy=y+h/2,w=v==null?0:track*v/max;if(v<0)throw Error('Use bars for signed values.');
      s+=v==null?mid(0,cy,d.none||missing,'l'):(v===0?dot(7,cy,fill(j)):bar(0,y,w,h,fill(j)))+markMid((v?w:14)+12,cy,num(v,d.unit),j===focus?'v e':'q','start',mvar(j));y+=h+8});
    y+=18});
  return [s,y-(inTpl()?14:26)];
},
/* Two profiles are read axis by axis: the marked one over the one it is compared with. */
radar(d,W){return D.grouped({items:d.axes.map((a,i)=>[a,d.series.map(q=>q.values[i])]),focus:d.series.findIndex(q=>q.focus),max:d.max},W)},
stacked(d,W){
  let s='',y=0;
  d.items.forEach(i=>{const sum=i[1].reduce((a,b)=>a+b,0);let x=0;
    if(!sum||i[1].length>4||i[1].some(v=>!Number.isFinite(v)||v<0))throw Error('Stacked charts need complete, nonnegative parts and a positive total.');
    s+=text(0,y+sizeOf('s'),i[0],'s');y+=lead('s')+6;
    i[1].forEach((v,j)=>{const w=W*v/sum;s+=rect(x+1.5,y,w-3,34,RB,'part-'+(j+1));x+=w});y+=34+12;
    i[1].forEach((v,j)=>{s+=dot(9,y+13,'part-'+(j+1),8)+text(28,y+sizeOf(''),d.series[j],'')+text(W,y+sizeOf(''),num(v,d.unit),'v','end');y+=lead('')+2});
    y+=22});
  return [s,y-22];
},
waterfall(d,W){
  const{b,max,say}=bridge(d),vw=Math.max(...d.items.map((_,k)=>width(say(k),k===d.focus?'vv':'v')))+14,X=v=>(W-vw)*v/max;let s='',y=0,was=null;
  b.forEach((o,k)=>{const on=k===d.focus,c=tone('',on||o.t),ls=wrap(d.items[k][0],W,c),hi=Math.max(o.a,o.e),lo=Math.min(o.a,o.e),fill=on?'deep':o.t?'mid':'pale';
    s+=lines(0,y+sizeOf(c),ls,c);y+=ls.length*lead(c)+6;
    if(was)s+=line(was[0],was[1],was[0],y,'grid');
    s+=(o.t?bar(0,y,X(hi),BAR,fill):rect(X(lo),y,Math.max(4,X(hi)-X(lo)),BAR,RB,fill))+markMid(X(hi)+12,y+BAR/2,say(k),on?'vv e':'v','start',on?'--fig-main':o.t?'--mid':'--pale');
    was=[Math.max(1,X(o.e)),y+BAR];y+=BAR+22});
  return [s,y-12];
},
line(d,W,o){
  let s='',y=0;o.says=true;
  [...d.series].sort((a,b)=>Number(!!b.focus)-Number(!!a.focus)).forEach((q,k)=>{const end=q.values.at(-1),c=q.focus?'s':'q',idx=d.series.indexOf(q)+1,mv=hasSeriesCss()?`--fig-series-${idx}`:(q.focus?'--fig-main':'--mid');
    const h=q.focus?48:36;s+=dot(8,y+h/2,(q.focus?'deep':'mid')+' s'+idx,q.focus?8:6)+mid(26,y+h/2,q.name,c)+markMid(W,y+h/2,end==null?missing:num(end,d.unit),q.focus?'vv e':'v','end',mv);y+=h});
  const H=Math.round(W*.58);return [s+`<g transform="translate(0 ${y+6})">${T.line(d,W,H,{ends:false})}</g>`,y+6+H];
},
scatter(d,W,o){const H=Math.round(W*.84);return [T.scatter(d,W,H,o),H]},
heat(d,W,o){
  const n=d.cols.length,g=4,cw=W/n,max=Math.max(...d.rows.flatMap(r=>r[1])),show=d.values!==false&&cw>52;let s='',y=0;o.says=!show;
  const skip=Math.ceil(Math.max(...d.cols.map(c=>width(c,'l')))*1.2/cw);d.cols.forEach((c,i)=>{const half=width(c,'l')/2;if(i%skip===0)s+=text(Math.max(half,Math.min(W-half,cw*(i+.5))),sizeOf('l'),c,'l','middle')});y+=lead('l')+6;
  d.rows.forEach(([name,values])=>{s+=text(0,y+sizeOf('s'),name,'s');y+=lead('s')+4;values.forEach((v,i)=>s+=cell(v,max,cw*i+g/2,y,cw-g,50,show,d.unit,false));y+=50+16});
  return [s,y-16];
},
dots(d,W){const cols=d.cols||10,H=Math.ceil((d.total||100)/cols)*W/cols;return [T.dots({...d,cols},W,H),H]},
gantt(d,W){
  const n=d.cols.length,cw=W/n,skip=Math.ceil(Math.max(...d.cols.map(c=>width(c,'l')))*1.2/cw),gates=(d.gates||[]).map(g=>Math.max(1,Math.min(W-1,cw*g[0])));let s='',y=lead('l')+14;
  d.cols.forEach((c,i)=>{if(i%skip===0)s+=text(cw*i,sizeOf('l'),c,'l')});
  // The weeks are marked on each bar's own band, so no line runs through a name.
  d.rows.forEach(r=>{const c=r[4]?'s':'q',note=r[3]||'',ls=wrap(r[0],W-(note?width(note,'l')+20:0),c);
    s+=lines(0,y+sizeOf(c),ls,c)+(note?text(W,y+sizeOf(c),note,'l','end'):'');y+=ls.length*lead(c)+6;
    for(let i=0;i<=n;i++)s+=line(Math.min(W-.75,cw*i+.75),y-3,Math.min(W-.75,cw*i+.75),y+BAR+3,'grid');
    s+=rect(cw*r[1]+2,y,Math.max(6,cw*r[2]-4),BAR,RB,r[4]?'deep':'pale')+gates.map(x=>line(x,y-5,x,y+BAR+5,'axis')).join('');y+=BAR+20});
  (d.gates||[]).forEach((g,i)=>{const x=gates[i];s+=text(x,y+sizeOf('l')-6,g[1],'l s',x<60?'start':x>W-60?'end':'middle')});
  return [s,y+(d.gates?lead('l'):-8)];
},
/* The lines of the people stay; each message has a line of its own for its words, and its arrow under them. */
sequence(d,W){
  const n=d.actors.length,cw=W/n,X=i=>cw*(i+.5),c=fit(d.actors,cw-10,'s'),heads=d.actors.map(a=>wrap(a,cw-10,c)),tall=Math.max(...heads.map(l=>l.length)),hh=tall*lead(c)+12;
  let s='',y=hh+14;heads.forEach((ls,i)=>s+=lines(X(i),sizeOf(c)+(tall-ls.length)*lead(c),ls,c,'middle'));
  d.messages.forEach(m=>{const a=X(m[0]),b=X(m[1]),o=m[3]||{},cl=(o.focus?'on ':'')+(o.reply?'dash':''),tc=o.focus?'s e':'',ls=wrap(m[2],W-8,tc),tw=Math.max(...ls.map(q=>width(q,tc)));
    s+=lines(Math.max(4,Math.min(Math.min(a,b)+10,W-tw-4)),y+sizeOf(tc),ls,tc+' halo');y+=ls.length*lead(tc)+12;
    if(a===b)s+=`<path class="edge ${cl}" d="${rounded([[a,y-10],[a+44,y-10],[a+44,y+10],[a+16,y+10]],10)}"/>`+arrow([a+44,y+10],[a+5,y+10],cl);
    else{const e=[b+(b>a?-5:5),y];s+=dot(a,y,'tip '+(o.focus?'on':''),o.focus?7:5)+line(a,y,...back([a,y],e,o.focus?14:10),'edge '+cl)+arrow([a,y],e,cl)}
    y+=30});
  return [line(0,hh,W,hh,'axis')+d.actors.map((_,i)=>line(X(i),hh,X(i),y-10,'grid')).join('')+s,y-10];
},
/* The stops stand one under another, and the way back runs up the side. */
loop(d,W){
  const n=d.items.length,gx=40,bw=W-gx,cx=gx+bw/2,tops=[],hs=[];let s='',y=0;
  if(d.center){const l=wrap(d.center,W,'h');s+=lines(0,sizeOf('h'),l,'h e');y+=l.length*lead('h')+18}
  d.items.forEach((q,i)=>{const on=i===d.focus,w=on?' w':'',ls=wrap(q[0],bw-48,'s'),h=ls.length*lead('s')+(q[1]?lead('l'):0)+36;tops[i]=y;hs[i]=h;
    s+=rect(gx,y,bw,h,RN,'box '+(on?'on':''))+lines(gx+24,y+18+sizeOf('s'),ls,'s'+w)+(q[1]?text(gx+24,y+16+ls.length*lead('s')+sizeOf('l'),q[1],'l'+w):'');y+=h;
    if(i<n-1){const c=i===d.focusEdge?'on':'';s+=line(cx,y+4,cx,y+40-(c?14:10)-6,'edge '+c)+arrow([cx,y],[cx,y+34],c);y+=40}});
  const c=d.focusEdge===n-1?'on':'',y1=tops[n-1]+hs[n-1]/2,y0=tops[0]+hs[0]/2;
  return [s+`<path class="edge ${c}" d="${rounded([[gx,y1],[12,y1],[12,y0],[gx-(c?20:16),y0]],16)}"/>`+arrow([12,y0],[gx-6,y0],c),y];
},
venn(d,W){
  const three=d.sets.length===3,R=three?W*.27:W*.3,o=R*.62,cx=W/2,labs=d.sets.map((q,i)=>wrap(q,i<2?W/2-12:W,'s')),tall=Math.max(labs[0].length,labs[1].length),top=tall*lead('s')+16;
  const mid0=top+R*(three?1.5:1),C=three?[[cx-o,mid0-R*.5],[cx+o,mid0-R*.5],[cx,mid0+R*.54]]:[[cx-o,mid0],[cx+o,mid0]];
  let s=C.map(c=>`<circle class="see" cx="${f(c[0])}" cy="${f(c[1])}" r="${f(R)}"/>`).join(''),h=three?mid0+R*1.54:mid0+R;
  s+=lines(0,sizeOf('s')+(tall-labs[0].length)*lead('s'),labs[0],'s')+lines(W,sizeOf('s')+(tall-labs[1].length)*lead('s'),labs[1],'s','end');
  if(three){s+=lines(cx,h+12+sizeOf('s'),labs[2],'s','middle');h+=12+labs[2].length*lead('s')}
  const m=wrap(d.overlap,R*.9,'s'),th=m.length*lead('s')+22,tw=Math.max(...m.map(q=>width(q,'s')))+36,y=three?mid0-R*.13:mid0;
  return [s+rect(cx-tw/2,y-th/2,tw,th,RN,'deep')+block(cx,y,m,'s w','middle'),h];
},
/* A diagram is its boxes in the order they were written, each with the arrows that leave it; a tree is set in by its levels. */
map(d,W){
  const by=Object.fromEntries(d.nodes.map(q=>[q.id,q])),edges=d.edges||[],kids=id=>edges.filter(e=>e.from===id),depth={},order=[],at={};let s='',y=0;
  if(d.tree){const walk=(id,k)=>{depth[id]=k;order.push(by[id]);kids(id).forEach(e=>walk(e.to,k+1))};d.nodes.filter(q=>!edges.some(e=>e.to===q.id)).forEach(q=>walk(q.id,0))}
  else order.push(...d.nodes);
  order.forEach(q=>{const x=d.tree?depth[q.id]*30:0,w=W-x,on=q.focus,t=on?' w':'',nc=q.fields?'h':'s',ls=wrap(q.name,w-48,nc);
    const where=d.lanes?d.lanes[Math.round(q.at[1])]:d.zones?(d.zones.find(z=>q.at[0]>=z[0]-.5&&q.at[0]<=z[1]+.5)||[])[2]:'';
    let h=16,body='';
    if(where){body+=text(x+24,y+h+sizeOf('l'),where,'l'+t);h+=lead('l')}
    body+=lines(x+24,y+h+sizeOf(nc),ls,nc+t);h+=ls.length*lead(nc);
    if(q.sub){body+=text(x+24,y+h+sizeOf('l')-2,q.sub,'l'+t);h+=lead('l')}
    if(q.fields){h+=12;body+=line(x+24,y+h,x+w-24,y+h,on?'axis inv':'axis');h+=6;q.fields.forEach(v=>{body+=text(x+24,y+h+sizeOf(''),v,(String(v).includes('*')?'s':'')+t);h+=lead('')+4})}
    h+=18;s+=rect(x,y,w,h,q.round?h/2:RN,'box '+(on?'on':q.outside?'out':''))+body;at[q.id]=[x,y,h];y+=h;
    if(!d.tree)kids(q.id).forEach(e=>{const c=(e.focus?'on ':'')+(e.dash?'dash':''),tc=e.focus?'s e':'',ty=y+10+lead('')/2,name=by[e.to].name;
      s+=`<path class="edge ${c}" d="${rounded([[24,y],[24,ty],[e.plain?48:44-(e.focus?14:10),ty]],10)}"/>`+(e.plain?'':arrow([24,ty],[50,ty],c))+mid(62,ty,name,tc);y+=lead('')+10;
      if(e.label){const lx=62+width(name,tc)+14,lc=e.focus?'l s e':'l';if(lx+width(e.label,lc)<=W)s+=mid(lx,ty,e.label,lc);else{s+=mid(62,ty+lead('l')+2,e.label,lc);y+=lead('l')}}});
    y+=d.tree?12:22});
  if(d.tree)edges.forEach(e=>{const[px,py,ph]=at[e.from],[qx,qy,qh]=at[e.to];s=`<path class="edge ${e.focus?'on':''}" d="${rounded([[px+14,py+ph],[px+14,qy+qh/2],[qx,qy+qh/2]],12)}"/>`+s});
  return [s,y-(d.tree?12:22)];
}};
let uid=0;
/* draw(host) draws for the slide, at the size of the figure's place, or at opt.w by opt.h. opt.screen draws the same form with the
   screen's sizes, 1.6 times as wide as its place. opt.down draws the form that runs down a phone's page, and finds its own height. */
function draw(host,opt={}){
  const src=host.querySelector('script[type="application/json"]');if(!src)return;const W=opt.w||host.clientWidth,k='fig'+(++uid),o={},old=host.querySelector('svg');
  let H=opt.h||host.clientHeight,body;host._bad=null;host._says=false;const screen=!!(opt.screen||opt.down);Z=screen?SCREEN:SLIDE;
  const cs=getComputedStyle(host),cv=parseFloat(cs.getPropertyValue('--fig-corner'));CF=Number.isFinite(cv)?cv:1;FF=cs.getPropertyValue('--fig-font').trim()||cs.fontFamily||'sans-serif';HOST=host;
  try{const d=JSON.parse(src.textContent),type=host.dataset.fig;
    if(opt.down)[body,H]=D[type](d,W,o);
    else{if(!W||!H)throw new Error('the figure has no size to draw in');body=T[type](d,W,H,o)}
    // Each key line beside a radar takes the colour and stroke of the line it names, in a learned look and in ours.
    // With no marked series the first line is solid and the others stay dotted; each key follows its own line.
    if(type==='radar'&&Array.isArray(d.series)){
      const scope=host.closest('.split')||host.closest('.slide')||host.closest('#doc')||host.parentElement;
      const keys=scope?[...scope.querySelectorAll('.key')].filter(k=>!k.closest('.fig')||k.closest('.fig')===host):[];
      const chosen=keys.slice(0,d.series.length),focusIdx=d.series.findIndex(q=>q&&q.focus);
      const setLine=(k,color,dotted)=>{
        const line=k.querySelector('i');if(!line)return;
        line.style.borderTopColor=color;
        if(inTpl()){if(dotted)k.dataset.zzKeyDash='1';else delete k.dataset.zzKeyDash;}
        else{line.style.borderTopStyle=dotted?'dotted':'solid';line.style.borderRadius=dotted?'0':'';}
      };
      if(focusIdx>=0){
        // A key without key--dash names the marked line; key--dash keys take the unmarked lines in order.
        const rest=d.series.map((_,i)=>i).filter(i=>i!==focusIdx);let j=0;
        chosen.forEach(k=>{
          const idx=k.classList.contains('key--dash')?(rest.length?rest[j++%rest.length]:focusIdx):focusIdx;
          if(inTpl()){
            const slot=idx===focusIdx?'focus':'other';
            setLine(k,`var(--fig-radar-${slot},var(--fig-series-${idx+1}))`,idx!==focusIdx);
          }else setLine(k,idx===focusIdx?'var(--deep)':'var(--mid)',idx!==focusIdx);
        });
      }else{
        chosen.forEach((k,i)=>{
          if(inTpl()) setLine(k,`var(--fig-series-${i+1})`,i>0);
          // In our own look the phone draws the radar as grouped bars: each key takes the bar's colour and solid stroke.
          else if(opt.down) setLine(k,`var(--${i%2?'pale':'mid'})`,false);
          else setLine(k,'var(--mid)',i>0);
        });
      }
    }
    H=Math.ceil(H);host._says=!!o.says;
    const pic=`<svg role="img" aria-labelledby="${k}" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"${screen?' class="screen"':''}><title id="${k}">${esc(host.getAttribute('aria-label')||'')}</title>${body}</svg>`;
    if(old)old.outerHTML=pic;else host.insertAdjacentHTML('beforeend',pic)}
  catch(e){host._bad=e.message;old?.remove()}
  finally{Z=SLIDE}
}
return{draw,types:Object.keys(T)};
})();
