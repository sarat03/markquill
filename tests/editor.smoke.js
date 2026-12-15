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
          return window.conflict ? {conflict:true} : true;
        }
        return null;
      }}};
    });
    await page.goto('https://markquill.test/index.html');
    await page.evaluate(() => load('one.md','- [ ] test','','one.md'));
    const box = page.locator('#doc input[type=checkbox]');
    await box.waitFor();
    assert(await box.isDisabled());
    assert(await page.locator('#fall').isDisabled());
    await page.evaluate(() => {store.set('set-interactive','true'); return renderView()});
    await box.check();
    assert(await page.evaluate(() => T().dirty));
    assert(await page.evaluate(() => saveTab()));
    assert.equal(await page.evaluate(() => writes[0].expected), '- [ ] test');
    await page.evaluate(() => reviewCopies(false));
    assert.equal(await page.locator('#copyPreview').textContent(),'- [ ] test');
    await page.locator('#copies button[autofocus]').click();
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
    assert.deepEqual(errors,[]);
    console.log('Editor smoke passed');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode=1; });
