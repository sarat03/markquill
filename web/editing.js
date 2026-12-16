// Match text surrounding each endpoint because Markdown markers differ between panes.
function selectionRoot() {
  return mode === 'read' ? $('#doc') : ready && editor.vditor[editor.getCurrentMode()].element;
}
function rememberSelection() {
  const root = selectionRoot(), s = getSelection();
  if (root instanceof HTMLTextAreaElement && T()) {
    const offsets = [root.selectionStart,root.selectionEnd];
    if (root.selectionDirection === 'backward') offsets.reverse();
    T().selectedText = root.value.slice(root.selectionStart,root.selectionEnd);
    T().selection = offsets.map(i=>({i,left:root.value.slice(Math.max(0,i-32),i),right:root.value.slice(i,i+32)}));
    return;
  }
  if (!T() || !root || !s.rangeCount || !root.contains(s.anchorNode) || !root.contains(s.focusNode)) return;
  if (mode === 'read' && s.isCollapsed) return;
  const text = root.textContent;
  const offset = (node,pos) => {
    const r = document.createRange();
    r.selectNodeContents(root);
    r.setEnd(node,pos);
    const i = r.toString().length;
    return {i,left:text.slice(Math.max(0,i-32),i),right:text.slice(i,i+32)};
  };
  T().selectedText = s.getRangeAt(0).toString();
  T().selection = [offset(s.anchorNode,s.anchorOffset),offset(s.focusNode,s.focusOffset)];
}
function locate(text,{i,left,right}) {
  for (const size of [32,16,8,4,2,1]) {
    const before = left.slice(-size), after = right.slice(0,size);
    for (const [part,shift] of [[before+after,before.length],[after,0],[before,before.length]]) {
      if (!part) continue;
      const a = text.lastIndexOf(part,Math.max(0,i-shift)), b = text.indexOf(part,Math.max(0,i-shift));
      if (a < 0 && b < 0) continue;
      return shift + (a < 0 || (b >= 0 && b+shift-i < i-a-shift) ? b : a);
    }
  }
  return Math.min(text.length,i);
}
function selectionOffsets(tab,text) {
  const [a,b] = tab.selection.map(pos=>locate(text,pos));
  const selected = tab.selectedText;
  if (!selected) return [a,b];
  const near = Math.min(a,b);
  const start = text.indexOf(selected,Math.max(0,near-128));
  if (start<0 || start>near+128) return [a,b];
  const best = text.lastIndexOf(selected,near);
  const i = best>=0 && near-best<Math.abs(start-near) ? best : start;
  return tab.selection[0].i>tab.selection[1].i ? [i+selected.length,i] : [i,i+selected.length];
}
function restoreSelection(tab) {
  if (tab !== T()) return;
  const root = selectionRoot();
  if (!root) return;
  // At block boundaries WebKit includes a newline if the selection starts
  // at the end of the previous text node. Prefer the next node for starts.
  const point = (i, start = false) => {
    const walker = document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
    for (let node; (node=walker.nextNode());) {
      if (i < node.length || (i === node.length && !start)) return [node,i];
      i -= node.length;
    }
    return [root,root.childNodes.length];
  };
  if (root instanceof HTMLTextAreaElement) {
    if (tab.jumpLine) {
      const lines = root.value.split('\n');
      const offset = lines.slice(0,tab.jumpLine-1).reduce((n,line)=>n+line.length+1,0);
      root.setSelectionRange(offset,offset+(lines[tab.jumpLine-1]?.length||0));
      root.scrollTop = (tab.jumpLine-1)*parseFloat(getComputedStyle(root).lineHeight);
      delete tab.jumpLine;
    } else if (tab.selection) {
      const [a,b] = selectionOffsets(tab,root.value);
      root.setSelectionRange(Math.min(a,b),Math.max(a,b),a>b?'backward':'forward');
    }
    return;
  }
  const text = root.textContent;
  if (tab.jumpLine) {
    const line = tab.value.split('\n')[tab.jumpLine-1]?.trim() || '';
    const start = text.indexOf(line);
    const block = root.children[Math.min(tab.jumpLine-1,root.children.length-1)];
    delete tab.jumpLine;
    if (start < 0 || !line) return block?.scrollIntoView({block:'center'});
    getSelection().setBaseAndExtent(...point(start,true),...point(start+line.length));
    getSelection().focusNode.parentElement?.scrollIntoView({block:'center'});
  } else if (tab.selection) {
    const [a,b] = selectionOffsets(tab,text);
    getSelection().setBaseAndExtent(...point(a,a<b),...point(b,b<a));
  }
}

function csvText(rows) {
  return rows.map(row=>row.map(value=>'"'+value.replaceAll('"','""')+'"').join(',')).join('\r\n');
}
function csvRows(text) {
  const rows = [[]];
  let field = '', quoted = false;
  for (let i=0;i<text.length;i++) {
    const ch = text[i];
    if (quoted && ch==='"' && text[i+1]==='"') { field+='"'; i++; }
    else if (ch==='"' && (quoted || !field)) quoted = !quoted;
    else if (!quoted && (ch===',' || ch==='\n')) {
      rows.at(-1).push(field);
      field = '';
      if (ch==='\n') rows.push([]);
    } else field += ch==='\n' ? '<br>' : ch;
  }
  if (quoted) return [];
  rows.at(-1).push(field);
  return rows;
}
function pastedTable(text, csv = false) {
  const normalized = text.replace(/\r\n?/g,'\n').replace(/\n$/,'');
  const rows = csv ? csvRows(normalized) : normalized.split('\n').map(line=>line.split('\t'));
  if (!rows.length) return;
  const width = rows[0].length;
  if (width < 2 || rows.length < 2 || rows.some(row=>row.length!==width)) return;
  const lines = rows.map(row=>'| '+row.map(s=>s.replaceAll('\\','\\\\').replaceAll('|','\\|')).join(' | ')+' |');
  lines.splice(1,0,'| '+'--- | '.repeat(width).trimEnd());
  return lines.join('\n');
}

function writingStats(markdown) {
  let fence;
  const prose = [];
  for (const line of markdown.split(/\r?\n/)) {
    const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    if (fence) {
      if (marker && marker[1][0] === fence[0] && marker[1].length >= fence.length && !marker[2].trim()) {
        fence = undefined;
      }
    } else if (marker && (marker[1][0] === '~' || !marker[2].includes('`'))) {
      fence = marker[1];
      prose.push('');
    } else {
      prose.push(line);
    }
  }
  const text = prose.join('\n');
  const words = (text.match(/[\p{L}\p{N}][\p{L}\p{M}\p{N}]*(?:['’-][\p{L}\p{N}][\p{L}\p{M}\p{N}]*)*/gu) || []).length;
  return {
    words,
    characters: markdown.length - (markdown.match(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g)?.length || 0),
    paragraphs: text.split(/\n\s*\n/).filter(block => block.trim()).length,
    readingMinutes: Math.ceil(words / 225)
  };
}

if (typeof module !== 'undefined') module.exports = {locate,pastedTable,csvText,writingStats};
else {
  const surface = $('#editor');
  // Column widths are local to this rendering. Markdown has no width syntax.
  surface.addEventListener('pointermove', e=>{
    const cell = e.target.closest('th,td');
    if (mode==='edit' && cell) cell.style.cursor = cell.getBoundingClientRect().right-e.clientX<=6 ? 'col-resize' : '';
  });
  surface.addEventListener('pointerdown',e=>{
    const cell = e.target.closest('th,td');
    if (mode!=='edit' || !cell || e.button!==0 || cell.getBoundingClientRect().right-e.clientX>6) return;
    e.preventDefault();
    const header = cell.closest('table').rows[0].cells[cell.cellIndex];
    const start = header.offsetWidth;
    cell.setPointerCapture(e.pointerId);
    const drag = move => { header.style.minWidth = Math.max(36,start+move.clientX-e.clientX)+'px'; };
    cell.addEventListener('pointermove',drag);
    cell.addEventListener('lostpointercapture',()=>cell.removeEventListener('pointermove',drag),{once:true});
  });
  surface.addEventListener('keydown',e=>{
    if (mode!=='edit' || e.key!=='Tab' || e.ctrlKey || e.metaKey || e.altKey) return;
    const cell = getSelection().anchorNode?.parentElement?.closest('td,th');
    if (!cell) return;
    const cells = [...cell.closest('table').querySelectorAll('th,td')];
    const next = cells[cells.indexOf(cell)+(e.shiftKey?-1:1)];
    if (!next) return;
    e.preventDefault();
    e.stopPropagation();
    getSelection().selectAllChildren(next);
    getSelection().collapseToEnd();
  },true);
  surface.addEventListener('paste',e=>{
    if (mode !== 'edit' || !ready || !e.target.closest('[contenteditable]')) return;
    const el = activeBlock();
    if (!el || el.tagName!=='P' || el.textContent.trim()) return;
    const csv = e.clipboardData.getData('text/csv');
    const table = pastedTable(csv || e.clipboardData.getData('text/plain'),!!csv);
    if (!table) return;
    e.preventDefault();
    e.stopPropagation();
    rewriteBlock(el,()=>table,0);
  },true);
  $('#editor').addEventListener('contextmenu',e=>{
    const cell = e.target.closest('td,th');
    if (mode !== 'edit' || !cell || !ready) return;
    const table = cell.closest('table');
    if (table.parentElement !== editor.vditor.ir.element) return;
    e.preventDefault();
    e.stopPropagation();
    const i = cell.parentElement.rowIndex, j = cell.cellIndex;
    const change = mutate => () => {
      const clone = table.cloneNode(true);
      mutate(clone);
      const md = editor.vditor.lute.VditorIRDOM2Md(clone.outerHTML).trim();
      if (md) rewriteBlock(table,()=>md,0);
    };
    function insertRow(t,at) {
      const body = t.tBodies[0] || t.createTBody();
      const row = body.rows[0]?.cloneNode(true) || document.createElement('tr');
      if (!row.cells.length) for (const _ of t.rows[0].cells) row.insertCell();
      for (const c of row.cells) c.textContent = '';
      body.insertBefore(row,t.rows[at]||null);
    }
    function insertColumn(t,at) {
      for (const row of t.rows) {
        const c = row.cells[j].cloneNode(false);
        row.insertBefore(c,row.cells[at]||null);
      }
    }
    showMenu(e.clientX,e.clientY,[
      i>0 && ['Insert row above',change(t=>insertRow(t,i))],
      ['Insert row below',change(t=>insertRow(t,i+1))],
      i>1 && ['Move row up',change(t=>t.rows[i-1].before(t.rows[i]))],
      i>0 && i<table.rows.length-1 && ['Move row down',change(t=>t.rows[i+1].after(t.rows[i]))],
      i>0 && table.rows.length>2 && ['Delete row',change(t=>t.deleteRow(i))],
      '-',['Insert column left',change(t=>insertColumn(t,j))],
      ['Insert column right',change(t=>insertColumn(t,j+1))],
      j>0 && ['Move column left',change(t=>{for(const r of t.rows) r.cells[j-1].before(r.cells[j]);})],
      j<cell.parentElement.cells.length-1 && ['Move column right',change(t=>{for(const r of t.rows) r.cells[j+1].after(r.cells[j]);})],
      cell.parentElement.cells.length>1 && ['Delete column',change(t=>{for(const r of t.rows) r.deleteCell(j);})],
      '-',...['left','center','right'].map(align=>['Align '+align,change(t=>{
        for (const r of t.rows) r.cells[j].setAttribute('align',align);
      })]),
      ['Copy as CSV',()=>copy({text:csvText([...table.rows].map(r=>[...r.cells].map(c=>c.innerText)))})]
    ],{focus:true});
  },true);
}
