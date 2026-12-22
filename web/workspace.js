const workspace = (() => {
  const desktop = !!window.__TAURI__ && !QL;
  const leaf = path => path.split(/[\\/]/).pop();
  const search = $('#searchFiles'), jump = $('#jump'), query = $('#query');
  let root = '', entries = [], expanded = new Set(), bookmarks = {pins:[],recent:[]};
  let sequence = 0, timer, options = [], index = 0, historyIndex = -1;
  const visits = [];
  function rememberExpanded() {
    store.set('expanded:'+root,JSON.stringify([...expanded]));
  }
  const reveal = () => { if (!document.body.classList.contains('tree')) toggleTree(); };
  function button(parent, label, run, title = label) {
    const b = document.createElement('button');
    b.textContent = label;
    b.title = title;
    b.onclick = run;
    parent.append(b);
    return b;
  }
  function row(parent, label, run, title, more) {
    const el = document.createElement('div');
    el.className = 'item';
    parent.append(el);
    const b = button(el,label,run,title);
    if (more) {
      button(el,'•••',e => {
        const r = e.currentTarget.getBoundingClientRect();
        showMenu(r.left,r.bottom,more(),{focus:true});
      },'Actions for ' + label);
      el.oncontextmenu = e => { e.preventDefault(); showMenu(e.clientX,e.clientY,more()); };
    }
    return b;
  }
  async function call(action, args = {}) {
    try {
      const r = await native.postMessage({cmd:'workspace',action,root,...args});
      if (r?.error) throw Error(r.error);
      return r;
    } catch (e) {
      await ask('Workspace',e.message || String(e),['OK']);
    }
  }
  function openPath(path) {
    const i = tabs.findIndex(t => t.path === path);
    if (i >= 0) return switchTo(i);
    return call('pinned',{path});
  }
  function renderBookmarks(data) {
    if (!data?.pins) return;
    bookmarks = data;
    const welcome = $('#welcomeBookmarks');
    welcome.replaceChildren();
    for (const path of data.pins.slice(0,3)) button(welcome,leaf(path),()=>openPath(path),path);
    for (const path of data.recent.slice(0,3)) button(welcome,'Open '+leaf(path),()=>choose(path),path);
    const area = $('#bookmarks');
    area.replaceChildren();
    for (const [label,paths] of [['Pinned',data.pins],['Recent folders',data.recent]]) {
      if (!paths.length) continue;
      const group = document.createElement('details');
      group.open = paths === data.pins || !root;
      const summary = document.createElement('summary');
      summary.textContent = label;
      group.append(summary);
      area.append(group);
      for (const path of paths) {
        if (paths === data.pins) row(group,leaf(path),()=>openPath(path),path,()=>[['Unpin',()=>pin(path)]]);
        else row(group,leaf(path)||path,()=>choose(path),path);
      }
    }
  }
  const pinLabel = path => bookmarks.pins.includes(path) ? 'Unpin' : 'Pin document';
  async function pin(path) {
    renderBookmarks(await call(bookmarks.pins.includes(path)?'unpin':'pin',{path}));
  }
  async function renamed(oldPath,path) {
    if (bookmarks.pins.includes(oldPath)) {
      await call('unpin',{path:oldPath});
      renderBookmarks(await call('pin',{path}));
    }
    if (root) refresh();
  }
  async function choose(path) {
    const data = await call(path?'recent':'pick',{root:path});
    if (!data) return;
    clearTimeout(timer);
    $('#files').replaceChildren();
    root = data.recent[0];
    entries = [];
    search.value = '';
    expanded = new Set(JSON.parse(store.get('expanded:'+root)||'[]'));
    $('#rootName').textContent = leaf(root)||root;
    $('#rootName').title = root;
    $('#project').hidden = false;
    renderBookmarks(data);
    reveal();
    await refresh();
  }
  function expand(name) {
    if (expanded.has(name)) expanded.delete(name);
    else expanded.add(name);
    rememberExpanded();
    renderFiles(entries);
  }
  async function edit(action, name = '', parent = '') {
    if (action === 'trash') {
      const description = entries.some(f=>f.name===name && f.dir) ? name+' and all its contents, including hidden and non-Markdown files' : name;
      if (await ask('Move to trash?',description,['Move to trash','Cancel']) !== 0) return;
    } else {
      const dialog = $('#entry'), input = $('#entryName');
      $('#entryLabel').textContent = {create:'New document',mkdir:'New folder',move:'Rename or move'}[action]+' · path relative to '+leaf(root);
      input.value = name || parent;
      dialog.returnValue = '';
      dialog.showModal();
      input.setSelectionRange(input.value.lastIndexOf('/')+1,input.value.length);
      await new Promise(resolve => dialog.onclose = resolve);
      if (dialog.returnValue !== 'ok') return;
    }
    let to = $('#entryName').value.trim().replaceAll('\\','/');
    if (action === 'create' && !/\.\w+$/.test(to)) to += '.md';
    const result = await call(action,{name:name||to,to});
    if (result === undefined) return;
    search.value = '';
    if (action !== 'trash') {
      const parts = to.split('/');
      for (let i=1;i<parts.length;i++) expanded.add(parts.slice(0,i).join('/'));
      rememberExpanded();
    }
    if (result?.pins) renderBookmarks(result);
    if (action==='move') {
      const sep = root.includes('\\')?'\\':'/';
      for (const f of entries) {
        if (!f.dir && (f.name===name || f.name.startsWith(name+'/'))) {
          const next = (to+f.name.slice(name.length)).replaceAll('/',sep);
          await archive.rename(f.path,root+sep+next,leaf(next)).catch(storageError);
          if (f.name === name) updateOpenReferences(f.path,root+sep+next);
        }
      }
    }
    await refresh();
  }
  const createItems = parent => [
    ['New document…',()=>edit('create','',parent)],
    ['New folder…',()=>edit('mkdir','',parent)]
  ];
  const actions = item => [
    ...(item.dir ? createItems(item.name+'/') : []),
    ['Rename or move…',()=>edit('move',item.name)],
    ['Move to trash…',()=>edit('trash',item.name),{danger:true}]
  ];
  function open(item) {
    const i = tabs.findIndex(t => t.path === item.path);
    pending = item.line ? item : null;
    if (i >= 0) switchTo(i);
    else call('open',{name:item.name});
  }
  let pending;
  function renderFiles(rows, result = {}) {
    const area = $('#files');
    area.replaceChildren();
    const searching = !!search.value.trim();
    $('#matches').textContent = [
      searching ? rows.length+(result.limited?'+':'')+' matches' : !rows.length?'No documents':'',
      result.skipped ? result.skipped+' unreadable':''
    ].filter(Boolean).join(' · ');
    const visible = new Set(['']);
    for (const item of rows) {
      const {name,dir,path,line} = item;
      const parts = name.split('/');
      const label = parts.pop();
      if (!searching && !visible.has(parts.join('/'))) continue;
      const unfolded = expanded.has(name);
      if (dir && unfolded) visible.add(name);
      const b = row(area,line ? name+' · '+line : (dir ? unfolded?'▾ ':'▸ ':'')+label,
        ()=>dir ? expand(name) : open(item),name,()=>actions(item));
      b.parentElement.style.paddingLeft = (line?0:parts.length*12)+'px';
      b.parentElement.classList.toggle('cur',path === T()?.path);
      if (dir) b.setAttribute('aria-expanded',unfolded);
      if (line) b.append(Object.assign(document.createElement('small'),{textContent:item.text}));
    }
  }
  async function refresh() {
    if (!root) return;
    const token = ++sequence, value = search.value.trim();
    const result = await call('scan',{query:value,respect:opt('respectIgnore')!=='false'});
    if (!result || token !== sequence) return;
    if (value) {
      // Search unsaved editor contents in preference to stale disk matches.
      const dirty = new Map(tabs.filter(t=>t.dirty && t.path).map(t=>[t.path,t]));
      const live = [];
      for (const file of entries) {
        const tab = dirty.get(file.path);
        if (!tab) continue;
        const lines = (tab===T()?current():tab.value).split('\n');
        for (let i=0;i<lines.length && live.length<200;i++) {
          if (lines[i].toLowerCase().includes(value.toLowerCase())) {
            live.push({...file,line:i+1,text:lines[i].trim().slice(0,180)});
          }
        }
      }
      const rows = live.concat(result.rows.filter(row=>!dirty.has(row.path)));
      result.limited ||= rows.length > 200;
      result.rows = rows.slice(0,200);
    }
    if (!value) {
      entries = result.rows.sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0);
      sync();
    }
    renderFiles(result.rows,result);
  }
  search.oninput = () => {
    sequence++;
    clearTimeout(timer);
    timer = setTimeout(refresh,200);
  };
  $('#folder').hidden = !desktop;
  $('#folder').onclick = ()=>choose();
  $('#rootMore').onclick = e => {
    const r = e.target.getBoundingClientRect();
    showMenu(r.left,r.bottom,[...createItems(''),['Refresh',refresh],
      [opt('respectIgnore')==='false'?'Respect .gitignore':'Include ignored files',()=>{
        store.set('set-respectIgnore',String(opt('respectIgnore')==='false'));
        refresh();
      }],['Close folder',()=>{
        sequence++;
        root = '';
        entries = [];
        $('#project').hidden = true;
        sync();
      }]],{focus:true});
  };
  function go(direction) {
    let i = historyIndex + direction;
    while (visits[i] && !tabs.includes(visits[i])) i += direction;
    if (!visits[i]) return;
    historyIndex = i;
    switchTo(tabs.indexOf(visits[i]));
  }
  function sync() {
    const t = T();
    if (!t || QL) return;
    for (let n=visits.length-1;n>=0;n--) {
      if (tabs.includes(visits[n])) continue;
      visits.splice(n,1);
      if (n<=historyIndex) historyIndex--;
    }
    if (visits[historyIndex] !== t) {
      visits.splice(++historyIndex,Infinity,t);
      if (visits.length > 100) { visits.shift(); historyIndex--; }
    }
    const crumbs = $('#crumbs');
    crumbs.replaceChildren();
    const item = entries.find(f=>f.path===t.path);
    if (item) {
      const parts = item.name.split('/');
      [leaf(root),...parts].forEach((label,i)=>{
        if (i) crumbs.append('›');
        button(crumbs,label,()=>{
          if (i === parts.length) return $('#path').click();
          reveal();
          search.value = '';
          for (let j=1;j<=i;j++) expanded.add(parts.slice(0,j).join('/'));
          rememberExpanded();
          renderFiles(entries);
          const folder = i ? parts.slice(0,i).join('/') : '';
          const target = [...$('#files').querySelectorAll('button')].find(b=>b.title===folder);
          (target || $('#rootMore')).focus();
        },i === parts.length?'Copy '+t.path:label);
      });
    }
    if (pending?.path === t.path) {
      t.jumpLine = pending.line;
      pending = null;
    }
    if (root && !search.value.trim() && entries.length) renderFiles(entries);
  }
  async function findFiles() {
    if (!root) await choose();
    if (root) { reveal(); search.focus(); search.select(); }
  }
  function commands() {
    return [
      ['New document',()=>newTab()],['Open file',()=>$('#open').click()],
      desktop && ['Open folder',()=>choose()],desktop && ['Search folder',findFiles],
      ['Go to file',()=>palette(false)],['Toggle explorer',toggleTree],
      root && ['Refresh folder',refresh],root && ['New document in folder',()=>edit('create')],
      root && ['New folder',()=>edit('mkdir')],
      ['Rename document',()=>renameTab(T())],
      ['Back',()=>go(-1)],['Forward',()=>go(1)],
      desktop && T().path && [pinLabel(T().path),()=>pin(T().path)],
      ['Save',save],['Save all',saveAll],['Close tab',()=>closeTab(active)],
      ['Find and replace',()=>panel('#find',true)],['Settings',()=>panel('#settings',true)],
      ['View document',()=>setMode('read')],['Edit document',()=>setWriting('', 'edit')],
      ['Toggle source',toggleSource],['Toggle split preview',toggleSplit],['Previous versions',()=>$('#history').click()],
      ['Keyboard shortcuts',()=>$('#shortcutSettings').click()],['Document images',()=>$('#manageImages').click()],
      ['Compare documents',()=>compareDocuments()],['Check local links',()=>checkLocalLinks()],
      ['Recovery drafts',()=>$('#drafts').click()],
      ...['pdf','html','md'].map(k=>['Export '+k.toUpperCase(),()=>exportAs(k)]),
      ...bookmarks.recent.map(path=>['Open folder · '+path,()=>choose(path)])
    ].filter(Boolean);
  }
  function palette(command) {
    const list = $('#options');
    query.value = command ? '>' : '';
    query.placeholder = 'Find a file or type > for commands';
    query.oninput = ()=>{
      const q = query.value.trimStart(), isCommand = q.startsWith('>');
      const filter = (isCommand?q.slice(1):q).trim().toLowerCase();
      const files = tabs.map(t=>[t.name,()=>switchTo(tabs.indexOf(t)),t.path]);
      const seen = new Set(tabs.map(t=>t.path));
      if (!isCommand) {
        for (const f of entries) if (!f.dir && !seen.has(f.path)) {
          files.push([leaf(f.name),()=>open(f),f.name]);
          seen.add(f.path);
        }
        for (const path of bookmarks.pins) if (!seen.has(path)) files.push([leaf(path),()=>openPath(path),path]);
      }
      options = (isCommand?commands():files).filter(([name,,detail])=>
        (name+' '+(detail||'')).toLowerCase().includes(filter)).slice(0,80);
      list.replaceChildren();
      if (!options.length) {
        list.textContent = 'No matches';
        query.removeAttribute('aria-activedescendant');
      }
      options.forEach(([label,run,detail],i)=>{
        const b = button(list,label,()=>{jump.close();run();});
        b.id = 'option-'+i;
        b.setAttribute('role','option');
        b.tabIndex = -1;
        if (detail) b.append(Object.assign(document.createElement('small'),{textContent:detail}));
      });
      highlight(0);
    };
    function highlight(i) {
      if (!options.length) return;
      list.children[index]?.setAttribute('aria-selected','false');
      index = (i+options.length)%options.length;
      const b = list.children[index];
      b.setAttribute('aria-selected','true');
      query.setAttribute('aria-activedescendant',b.id);
      b.scrollIntoView({block:'nearest'});
    }
    query.onkeydown = e=>{
      if (e.isComposing) return;
      if (e.key === 'Enter') list.children[index]?.click();
      else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') highlight(index+(e.key==='ArrowUp'?-1:1));
      else return;
      e.preventDefault();
    };
    jump.showModal();
    query.oninput();
    query.focus();
  }
  $('#quick').onclick = ()=>palette(false);
  $('#commands').onclick = ()=>palette(true);
  $('#cancelJump').onclick = () => jump.close();
  // The backdrop reports the dialog as its target, as does its interior padding.
  function outsidePalette(e) {
    const rect = jump.getBoundingClientRect();
    return e.target === jump && (e.clientX < rect.left || e.clientX >= rect.right ||
      e.clientY < rect.top || e.clientY >= rect.bottom);
  }
  let startedOutside = false;
  jump.addEventListener('pointerdown', e => { startedOutside = outsidePalette(e); });
  jump.addEventListener('click', e => {
    if (startedOutside && outsidePalette(e)) jump.close();
    startedOutside = false;
  });
  function shortcut(e) {
    const mod = OS === 'mac'?e.metaKey:e.ctrlKey;
    let run;
    if (e.altKey && mod) return false;
    if (mod && e.code==='KeyP') run = ()=>palette(e.shiftKey);
    if (desktop && mod && e.shiftKey && e.code==='KeyF') run = findFiles;
    if (desktop && mod && e.shiftKey && e.code==='KeyO') run = ()=>choose();
    if (e.altKey && !mod && !e.target.closest('input,textarea,[contenteditable]') && ['ArrowLeft','ArrowRight'].includes(e.key)) run = ()=>go(e.key==='ArrowLeft'?-1:1);
    if (!run) return false;
    e.preventDefault();
    e.stopPropagation();
    run();
    return true;
  }
  if (desktop) call('list').then(renderBookmarks);
  return {sync,shortcut,pin,pinLabel,renamed,choose};
})();
