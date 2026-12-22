// Run with node tests/editor.smoke.js after installing playwright-core and Edge.
const {chromium} = require('playwright-core');
const assert = require('node:assert/strict');
const path = require('node:path');
(async () => {
  const browser = await chromium.launch({channel:'msedge', headless:true});
  try {
    const context = await browser.newContext();
    const root = path.resolve('web');
    await context.route('**/*', route => {
      const url = new URL(route.request().url());
      const file = path.resolve(root, '.' + decodeURIComponent(url.pathname));
      if (url.origin !== 'https://markquill.test' || !file.startsWith(root + path.sep)) return route.abort();
      return route.fulfill({path:file});
    });
    const page = await context.newPage();
    page.setDefaultTimeout(6000);
    const errors = [];
    page.on('pageerror', e => { errors.push(e.message); console.error(e.message); });
    await page.addInitScript(() => {
      window.writes = [];
      window.__TAURI__ = {core:{invoke: async (_, {msg}) => {
        if (msg.cmd === 'save') {
          window.writes.push(msg);
          await window.saveGate;
          return window.conflict ? {conflict:true} : !window.failSave;
        }
        return null;
      }}};
    });
    await page.goto('https://markquill.test/index.html');
    await page.getByRole('heading', {name:'MarkQuill', exact:true}).waitFor();
    await page.getByRole('button', {name:'Explore a sample'}).click();
    await page.locator('#doc h1').getByText('MarkQuill sample').waitFor();
    await page.evaluate(() => closeTab(active));
    await page.evaluate(() => load('one.md','- [ ] test','','one.md'));
    const stats = page.getByRole('button', {name:'Writing statistics, 1 word'});
    await stats.click();
    const details = page.getByRole('dialog', {name:'Writing statistics'});
    assert.equal(await details.locator('#statReadingTime').textContent(), '1 min');
    await page.keyboard.press('Escape');
    assert(await stats.evaluate(button => button === document.activeElement));
    const box = page.locator('#doc input[type=checkbox]');
    await box.waitFor();
    assert(await box.isDisabled());
    assert(await page.locator('#fall').isDisabled());
    await page.evaluate(() => {store.set('set-interactive','true'); return renderView()});
    await box.check();
    assert(await page.evaluate(() => T().dirty));
    await page.evaluate(() => {
      window.saveGate = new Promise(resolve => { window.releaseSave = resolve; });
      window.pendingSave = saveTab();
    });
    const saving = page.getByRole('button', {name:'Saving…'});
    assert(await saving.isDisabled());
    assert(await page.evaluate(() => { window.releaseSave(); return window.pendingSave; }));
    assert(await page.locator('#saveState').isHidden());
    assert.equal(await page.evaluate(() => writes[0].expected), '- [ ] test');
    await page.evaluate(() => reviewCopies(false));
    assert.equal(await page.locator('#copyPreview').textContent(),'- [ ] test');
    await page.locator('#copies button[autofocus]').click();
    await page.evaluate(() => { window.failSave = true; changed('retry this'); return saveTab(); });
    assert.match(await page.locator('#saveState').textContent(), /Save failed.*Retry/);
    await page.evaluate(() => { window.failSave = false; return saveTab(); });
    assert(await page.locator('#saveState').isHidden());
    await page.evaluate(() => {window.conflict=true; changed('unsaved'); return saves.save(T(),true)});
    assert(await page.evaluate(() => T().stale && T().dirty));
    await page.evaluate(async () => {newTab(); changed('untitled content'); await checkpoint(T())});
    const sibling = await page.context().newPage();
    await sibling.goto(page.url());
    await sibling.evaluate(() => reviewCopies(true));
    assert.equal(await sibling.locator('#copyList option').count(),0);
    await sibling.close();
    await page.reload();
    await page.locator('#copies[open]').waitFor();
    assert.equal(await page.locator('#copyList option').count(),2);
    // Draft IDs are random. Pick the intended document by name.
    const untitled = await page.locator('#copyList option').filter({hasText:'Untitled.md'}).getAttribute('value');
    await page.selectOption('#copyList',untitled);
    await page.locator('#restoreCopy').click();
    assert(await page.evaluate(() => T().dirty && !T().path && T().value === 'untitled content'));
    await page.evaluate(() => setMode('edit'));
    await page.waitForFunction(() => ready && editorTab === T());
    await page.evaluate(() => setMode('read'));
    assert.match(await page.locator('#doc').innerText(), /untitled content/);
    await page.evaluate(() => toggleSource());
    await page.waitForFunction(() => ready && mode === 'source');
    await page.keyboard.type(' source edit');
    await page.waitForFunction(() => T().value.includes('source edit'));
    await page.evaluate(() => setMode('read'));
    assert.match(await page.locator('#doc').innerText(), /source edit/);
    await page.evaluate(() => discardDrafts());
    // Only the open copy is discarded. The other crashed document remains recoverable.
    assert.deepEqual(await page.evaluate(async () => (await archive.drafts()).map(r=>r.value)),['unsaved']);
    await page.evaluate(() => {
      window.__TAURI__.core.invoke = async (_, {msg}) => {
        if (msg.cmd === 'asset') {
          window.lastAsset = msg;
          return {path:'thumb.png'};
        }
        if (msg.cmd === 'checkLinks') return msg.links.filter(link => link === 'missing.md');
        if (msg.cmd === 'exportDocx') { window.docxExport = msg; return null; }
        if (msg.cmd !== 'workspace') return null;
        if (msg.action === 'pick') return {recent:['/docs'],pins:[]};
        if (msg.action === 'scan') return {rows:msg.query
          ? [{name:'sub/Test.md',path:'/docs/sub/Test.md',line:3,text:'choose this'}]
          : [{name:'sub',dir:true},{name:'sub/Test.md',path:'/docs/sub/Test.md'}]};
        if (msg.action === 'open') load('Test.md','# Title\n\nchoose this\n\n| One | Two |\n| --- | --- |\n| a | b |\n','','/docs/sub/Test.md');
        if (msg.action === 'pin') return {recent:['/docs'],pins:[msg.path]};
      };
    });
    await page.keyboard.press('Control+Shift+o');
    await page.click('#files .item button:first-child');
    await page.getByText('Test.md',{exact:true}).first().click();
    await page.waitForSelector('#crumbs button');
    await page.locator('.tab.cur').click({button:'right'});
    await page.getByText('Pin document',{exact:true}).click();
    await page.waitForSelector('#bookmarks .item');
    await page.keyboard.press('Control+Shift+f');
    await page.fill('#searchFiles','choose');
    await page.click('#files small');
    await page.waitForFunction(()=>getSelection().toString()==='choose this');
    const palette = page.locator('#jump');
    for (const opener of ['#commands', '#quick']) {
      await page.click(opener);
      await page.fill('#query', 'no-matching-file-zzzz');
      assert.equal(await page.locator('#query').getAttribute('aria-activedescendant'), null);
      await page.keyboard.press('Enter');
      assert(await palette.isVisible());
      await page.mouse.click(10,10);
      assert(await palette.isHidden(), 'Backdrop click should cancel ' + opener);
      assert(await page.locator(opener).evaluate(button => button === document.activeElement));
      await page.click(opener);
      await palette.click({position:{x:6,y:20}});
      assert(await palette.isVisible(), 'Clicking inside the panel should keep it open');
      await palette.getByRole('button', {name:'Cancel'}).click();
      assert(await palette.isHidden());
      await page.click(opener);
      await page.keyboard.press('Escape');
      assert(await palette.isHidden());
      assert.equal(await page.evaluate(() => T().name), 'Test.md');
    }
    await page.keyboard.press('Control+p');
    await page.fill('#query','Test.md');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Control+Shift+p');
    await page.fill('#query','>Edit document');
    await page.keyboard.press('Enter');
    const firstCell = page.locator('.vditor-ir td').first();
    await firstCell.waitFor();
    await firstCell.click({button:'right'});
    await page.getByText('Insert row below',{exact:true}).click();
    await page.waitForFunction(()=>document.querySelectorAll('.vditor-ir tbody tr').length===2);
    await firstCell.click({button:'right'});
    await page.getByText('Insert column right',{exact:true}).click();
    await page.waitForFunction(()=>document.querySelectorAll('.vditor-ir th').length===3);
    await page.evaluate(()=>{
      const text = document.querySelector('.vditor-ir p').firstChild;
      getSelection().setBaseAndExtent(text,0,text,6);
    });
    await page.keyboard.press('Control+3');
    await page.waitForFunction(()=>ready && mode==='source' && getSelection().toString()==='choose');
    await page.keyboard.press('Control+1');
    await page.waitForFunction(()=>getSelection().toString()==='choose' && mode==='read');

    const split = page.getByRole('button', {name:'Split preview'});
    await page.click('#mEdit');
    await page.waitForFunction(() => ready && mode === 'source');
    await page.keyboard.press('Control+3');
    await page.waitForFunction(() => ready && mode === 'edit' && getSelection().toString() === 'choose');
    await page.keyboard.press('Control+4');
    assert.equal(await split.getAttribute('aria-pressed'), 'true');
    assert(await page.locator('#editor').isVisible());
    await page.locator('#doc h1').getByText('Title').waitFor();
    assert(await page.evaluate(() => {
      const edit = $('#editorPane').getBoundingClientRect(), preview = $('#out').getBoundingClientRect();
      return preview.left >= edit.right && preview.top === edit.top;
    }));
    assert.equal(await page.evaluate(() => getSelection().toString()), 'choose');
    await page.keyboard.type('inline update');
    await page.waitForFunction(() => $('#doc').innerText.includes('inline update this'));

    await page.keyboard.press('Control+3');
    await page.waitForFunction(() => ready && mode === 'source');
    await page.keyboard.press('Control+End');
    await page.keyboard.press('Enter');
    await page.keyboard.type('## Live heading');
    await page.locator('#doc h2').getByText('Live heading').waitFor();

    await page.setViewportSize({width:640, height:700});
    assert(await page.evaluate(() => {
      const edit = $('#editorPane').getBoundingClientRect(), preview = $('#out').getBoundingClientRect();
      return preview.top >= edit.bottom && preview.left === edit.left;
    }));
    const divider = page.getByRole('separator', {name:'Resize editor and preview'});
    await divider.press('ArrowDown');
    assert.equal(await divider.getAttribute('aria-valuenow'), '55');
    assert.equal(await divider.getAttribute('aria-orientation'), 'horizontal');
    await page.keyboard.press('Control+4');
    assert.equal(await split.getAttribute('aria-pressed'), 'false');
    assert(await page.locator('#out').isHidden());
    assert(await page.evaluate(() => ready && mode === 'source'));
    await page.keyboard.press('Control+1');
    await page.locator('#doc h2').getByText('Live heading').waitFor();
    assert(await page.locator('#editor').isHidden());
    await split.click();
    await page.waitForFunction(() => ready && mode === 'source' && isSplit());
    await page.evaluate(() => load('next.md', '# Another document', '', '/docs/next.md'));
    await page.locator('#doc h1').getByText('Another document').waitFor();
    assert.equal(await page.locator('#doc h2').count(), 0);

    await page.keyboard.press('Control+1');
    await page.locator('#doc h1').getByText('Another document').waitFor();
    await page.locator('.tab.cur').focus();
    await page.keyboard.press('ArrowLeft');
    await page.locator('#doc h1').getByText('Title', {exact:true}).waitFor();
    assert(await page.locator('.tab.cur').evaluate(tab => tab === document.activeElement));
    await page.evaluate(() => getSelection().selectAllChildren($('#doc h1')));
    await page.locator('#stats').click();
    assert.equal(await page.locator('#statSelection').innerText(), '1');
    await page.keyboard.press('Escape');

    await page.getByRole('button', {name:'Settings', exact:true}).click();
    await page.getByText('Paper', {exact:true}).click();
    assert.equal(await page.locator('html').getAttribute('data-theme'), 'paper');
    await page.getByText('High contrast', {exact:true}).click();
    assert.equal(await page.locator('html').getAttribute('data-tone'), 'dark');
    await page.getByRole('button', {name:'Keyboard shortcuts'}).click();
    const shortcut = page.getByRole('textbox', {name:'Split preview'});
    await shortcut.press('Control+1');
    assert.match(await page.locator('#shortcutFeedback').textContent(), /already in use/);
    await shortcut.press('Control+Shift+7');
    assert.equal(await shortcut.inputValue(), 'Ctrl+Shift+7');
    await page.getByRole('button', {name:'Done', exact:true}).click();
    await page.keyboard.press('Control+Shift+7');
    await page.waitForFunction(() => isSplit() && ready);
    await page.getByRole('button', {name:'Keyboard shortcuts'}).click();
    await page.getByRole('button', {name:'Restore defaults'}).click();
    assert.equal(await shortcut.inputValue(), 'Ctrl+4');
    await page.getByRole('button', {name:'Done', exact:true}).click();
    await page.keyboard.press('Control+1');
    await page.route('**/thumb.png', route => route.fulfill({
      contentType:'image/svg+xml', body:'<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><rect width="24" height="24" fill="navy"/></svg>'
    }));
    await page.route('**/missing.png', route => route.fulfill({status:404, body:''}));
    await page.evaluate(() => load('photos.md', '![Example](thumb.png)\n\n![Missing](missing.png)', 'https://markquill.test/', '/docs/photos.md'));
    await page.getByRole('button', {name:'Document images'}).click();
    await page.waitForFunction(() => $('#imageStatus').textContent.includes('pixels'));
    await page.getByRole('button', {name:'Actual size'}).click();
    assert.equal(await page.getByRole('button', {name:'Actual size'}).getAttribute('aria-pressed'), 'true');
    await page.locator('#imageList').selectOption({index:1});
    await page.waitForFunction(() => $('#imageStatus').textContent === 'Image could not be loaded.');
    const choosing = page.waitForEvent('filechooser');
    await page.getByRole('button', {name:'Insert images…'}).click();
    const picker = await choosing;
    await picker.setFiles({name:'draft.svg',mimeType:'image/svg+xml',buffer:Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')});
    await page.waitForFunction(() => T().value.includes('![draft](thumb.png)'));
    assert.equal(await page.evaluate(() => lastAsset.doc), '/docs/photos.md');
    await page.locator('#doc img[alt=draft]').waitFor();
    await page.getByRole('button', {name:'Document images'}).click();
    const secondPicker = page.waitForEvent('filechooser');
    await page.getByRole('button', {name:'Insert images…'}).click();
    const pendingPicker = await secondPicker;
    await page.evaluate(() => load('other.md', '# Other', '', '/docs/other.md'));
    await pendingPicker.setFiles({name:'other.svg',mimeType:'image/svg+xml',buffer:Buffer.from('<svg/>')});
    await page.locator('#ask[open]').waitFor();
    assert.equal(await page.evaluate(() => lastAsset.doc), '/docs/photos.md');
    assert.equal(await page.evaluate(() => T().value), '# Other');
    await page.keyboard.press('Escape');
    await page.evaluate(() => discardDrafts());
    await page.evaluate(() => load('Phase 4.md','# Section\n\n[Jump](#section)\n\n[Other](#section-1)\n\n[Command](#compare)\n\n[Missing](missing.md)\n\n> [!TIP]\n> Read this.\n\n## Section\n\n## Compare', '', '/docs/phase4.md'));
    await page.evaluate(() => {
      store.set('set-github-alerts','true');
      if (document.body.classList.contains('tree')) toggleTree();
      return setMode('read');
    });
    await page.locator('#doc [data-github-alert=tip]').getByText('Tip', {exact:true}).waitFor();
    assert.equal(await page.locator('#compare').count(),1);
    await page.evaluate(() => {
      for (const heading of document.querySelectorAll('#doc h2')) heading.scrollIntoView = () => window.scrolledTo = heading.textContent;
    });
    await page.locator('#doc a[href="#compare"]').click();
    assert.equal(await page.evaluate(() => window.scrolledTo),'Compare');
    await page.locator('#doc a[href="#section-1"]').click();
    assert.equal(await page.evaluate(() => window.scrolledTo),'Section');
    await page.evaluate(() => checkLocalLinks());
    await page.waitForFunction(() => $('#linkCheckStatus').textContent === '1 missing target(s).');
    assert.equal(await page.locator('#linkCheckResults').innerText(),'missing.md');
    await page.keyboard.press('Escape');
    await page.evaluate(() => { changed(T().value + '\nnew line'); compareDocuments(); });
    assert.match(await page.locator('#compareSummary').innerText(), /\+1 added, −0 removed/);
    await page.keyboard.press('Escape');
    await page.evaluate(() => exportAs('docx'));
    assert.equal(await page.evaluate(() => docxExport.name),'Section.docx');
    await page.evaluate(() => exportAs('pdf'));
    await page.locator('#xpPreset').selectOption('wide');
    assert(await page.locator('[data-x=orient][value=landscape]').isChecked());
    await page.evaluate(() => {
      $('#xpPreset').value = 'letter';
      $('#xpPreset').dispatchEvent(new Event('change'));
      $('#xpGo').click();
    });
    await page.waitForFunction(() => !$('#xp').open);
    assert.match(await page.locator('#pageCss').textContent(), /size:215\.9mm 279\.4mm/);
    await page.evaluate(() => discardDrafts());
    assert.deepEqual(errors,[]);
    const preview = await context.newPage();
    await preview.addInitScript(() => {
      window.QL_MODE = true;
      window.previewArgs = ['Example.md', '# Preview\n\n- [ ] Read only', ''];
      window.messages = [];
      window.__TAURI__ = {core:{invoke: async (_, {msg}) => { window.messages.push(msg.cmd); }}};
    });
    await preview.goto(page.url());
    await preview.locator('#doc h1').getByText('Preview').waitFor({timeout:6000});
    assert(await preview.locator('#bar').isHidden());
    assert(await preview.locator('#doc input').isDisabled());
    await preview.keyboard.press('Control+s');
    await preview.keyboard.press('Space');
    await preview.keyboard.press('Escape');
    assert.deepEqual(await preview.evaluate(() => window.messages), ['dismissPreview','dismissPreview']);
    await preview.close();
    console.log('Editor smoke passed');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode=1; });
