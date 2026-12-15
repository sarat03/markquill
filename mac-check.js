(async()=>{
 const delay = ms => new Promise(resolve => setTimeout(resolve,ms));
 const notify = (step,code) => native.postMessage({cmd:'macCheck',step,code});
 async function check(name,fn) {
   for(let i=0;i<100;i++){
     if(await fn()){await notify('PASS '+name);return}
     await delay(100);
   }
   throw Error(name);
 }
 try {
   await check('open Markdown',()=>tabs.some(t=>t.name==='A.md'));
   if(window.relaunch){
     await check('recovery picker',()=>$('#copies').open);
     const options=[...$('#copyList').options];
     const index=options.findIndex(o=>o.text.includes('Untitled.md'));
     if(index<0 || options.length!==2)throw Error('expected two recovery drafts: '+options.length);
     $('#copyList').selectedIndex=index;
     $('#copyList').onchange();
     $('#restoreCopy').click();
     await check('untitled draft restored',()=>T().value==='rescue' && !T().path && T().dirty);
     await check('persistent pins',()=>$('#bookmarks').textContent.includes('Nested.md'));
     return notify('Finished',0);
   }
   const pick=name=>switchTo(tabs.findIndex(t=>t.name===name));
   pick('A.md');
   await check('read only',()=>$('#doc input')?.disabled && $('#fall').disabled);
   store.set('set-autosave','2');
   changed('Saved A\n');
   pick('B.md');
   changed('Saved B\n');
   await check('two autosaves',()=>!tabs.some(t=>t.dirty));
   await check('version history',async()=> (await archive.versions(T().path)).some(r=>r.value.includes('original')));
   $('#tTree').click();
   const data=await native.postMessage({cmd:'workspace',action:'list'});
   await check('recent folder',()=>data.recent.length===1);
   $('#folder').click();
   await check('explorer',()=>$('#files .item'));
   $('#quick').click();
   $('#query').value='Nested.md'; $('#query').oninput();
   $('#options button').click();
   await check('quick switch and breadcrumbs',()=>T().name==='Nested.md' && $('#crumbs').children.length===3);
   $('#commands').click();
   $('#query').value='>Pin document'; $('#query').oninput();
   $('#options button').click();
   await check('pin',()=>$('#bookmarks').textContent.includes('Pinned'));
   $('#searchFiles').value='needle'; $('#searchFiles').oninput();
   await check('folder search',()=>$('#files small'));
   $('#files small').click();
   await delay(500);
   await notify('Search selection '+JSON.stringify(getSelection().toString())+' '+document.activeElement.tagName+' '+JSON.stringify($('#doc').textContent));
   const hit=getSelection().toString().trim()==='needle here';
   if(hit) await notify('PASS jump to result');
   await setMode('edit');
   await check('inline table',()=>ready && $('.vditor-ir td'));
   $('.vditor-ir td').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true}));
   [...document.querySelectorAll('#ctx button')].find(b=>b.textContent.includes('Insert row below')).click();
   await check('table row',()=>document.querySelectorAll('.vditor-ir tbody tr').length===2);
   await saveTab();
   const node=$('.vditor-ir p').firstChild;
   getSelection().setBaseAndExtent(node,0,node,6);
   toggleSource();
   await check('source selection',()=>ready && mode==='source' && selectionRoot().value.slice(selectionRoot().selectionStart,selectionRoot().selectionEnd)==='needle');
   await setMode('read');
   await delay(500);
   await notify('View selection '+JSON.stringify(getSelection().toString()));
   if(getSelection().toString().trim()==='needle') await notify('PASS view selection');
   pick('B.md');
   await notify('external');
   changed('conflicting');
   await check('autosave conflict protection',()=>T().dirty && T().stale);
   newTab(); changed('rescue');
   await check('drafts on disk',async()=> (await archive.drafts()).length===2);
   await delay(1000);
   await notify('ready to terminate',0);
 }catch(error){await notify('FAIL '+error+' '+error.stack,1)}
})();
