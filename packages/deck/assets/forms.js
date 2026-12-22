  /* The build decides the form of each list (markdown.py, shape). Here only what needs the page: figures in a column, and code. */
  function dress(){
    // A column whose every cell is a figure is set as figures: to the right, in tabular numerals.
    for(const t of $$('table',doc)){
      const rows=$$('tbody tr',t);
      $$('th',t).forEach((th,j)=>{
        const cells=rows.map(r=>r.cells[j]).filter(c=>c&&c.textContent.trim());
        if(j&&cells.length&&['','right'].includes(th.style.textAlign)&&cells.every(c=>/^[\s~≈<>≤≥+−–-]*(?:[$€£¥]|S\$|US\$)?\s?\d[\d,.]*\s?(?:%|[a-zA-Z°µ]{1,4})?$/.test(c.textContent.trim())))[th,...cells].forEach(c=>c.classList.add('n'));
      });
    }
    // Code keeps its language and can be copied whole.
    for(const pre of $$(':scope>.sec>pre',doc)){
      const box=document.createElement('div');box.className='doc-code';pre.before(box);
      box.innerHTML=`<header data-ui><span>${esc(pre.dataset.lang||W.code)}</span><button type="button" data-copy>${W.copy}</button></header>`;
      box.append(pre);
    }
  }
