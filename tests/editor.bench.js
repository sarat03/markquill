// Run with node tests/editor.bench.js after installing playwright-core and Edge.
const {chromium} = require('playwright-core');
const os = require('node:os');
const path = require('node:path');
const {performance} = require('node:perf_hooks');
const {existsSync} = require('node:fs');

const samples = 7;
const root = path.resolve(__dirname, '../web');
const origin = 'https://markquill.test';
const results = {};
function record(name, ms) {
  (results[name] ??= []).push(ms);
}

(async () => {
  const browser = await chromium.launch({channel:process.env.MARKQUILL_BROWSER || 'msedge', headless:true});
  try {
    const context = await browser.newContext({viewport:{width:1280,height:800}});
    await context.route(origin + '/**', route => {
      const url = new URL(route.request().url());
      const file = path.resolve(root, '.' + decodeURIComponent(url.pathname));
      return file.startsWith(root + path.sep) && existsSync(file) ? route.fulfill({path:file}) : route.abort();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(15000);

    for (let i = 0; i < samples; i++) {
      const start = performance.now();
      await page.goto(origin + '/index.html', {waitUntil:'domcontentloaded'});
      await page.getByRole('heading', {name:'MarkQuill',exact:true}).waitFor();
      record('Page navigation to welcome', performance.now() - start);
    }
    console.error('Measured page navigation. Rendering document fixtures…');
    await page.evaluate(async () => {
      const section = '## Example\n\nA paragraph with **strong**, *emphasis*, and `inline code`.\n\n';
      load('Small.md', '# Small\n\n' + section.repeat(12), '', '/docs/small.md');
      const paragraph = '## Section\n\n' + 'A paragraph with **strong** text and `inline code`. '.repeat(20) + '\n\n';
      const size = 1024 * 1024 - '# Large\n\n'.length;
      load('Large.md', '# Large\n\n' + paragraph.repeat(Math.ceil(size / paragraph.length)).slice(0, size), '', '/docs/large.md');
      await switchTo(0);
    });
    for (let i = 0; i < samples; i++) {
      for (const [name, index] of [['Render cached 1 MiB tab', 1], ['Switch back to small tab', 0]]) {
        record(name, await page.evaluate(async index => {
          const start = performance.now();
          await switchTo(index);
          if (!$('#doc h1')) throw Error('Preview did not render');
          return performance.now() - start;
        }, index));
      }
    }

    console.error('Measured tab rendering. Typing into Source with split preview…');
    await page.evaluate(() => toggleSource());
    await page.waitForFunction(() => ready && mode === 'source');
    await page.evaluate(() => toggleSplit());
    await page.keyboard.press('Control+End');
    await page.keyboard.press('Enter');
    for (let i = 0; i < samples; i++) {
      const token = `Sample${i}`;
      await page.evaluate(token => {
        const root = editor.vditor.sv.element;
        window.measurementDone = null;
        root.addEventListener('input', () => {
          const start = performance.now();
          const frame = new Promise(painted => requestAnimationFrame(() => painted(performance.now() - start)));
          const observer = new MutationObserver(async () => {
            if (!$('#doc').innerText.includes(token)) return;
            observer.disconnect();
            const preview = performance.now() - start;
            window.measurementDone = [await frame, preview];
          });
          observer.observe($('#out'), {childList:true,subtree:true});
        }, {once:true});
      }, token);
      await page.keyboard.insertText(token + ' ');
      await page.waitForFunction(() => window.measurementDone);
      const [frame, preview] = await page.evaluate(() => window.measurementDone);
      record('Source input to next frame', frame);
      record('Source input to split preview', preview);
    }
    const summary = Object.fromEntries(Object.entries(results).map(([name, times]) => {
      times.sort((a,b) => a-b);
      return [name,{medianMs:+times[Math.floor(times.length / 2)].toFixed(1),maxMs:+times.at(-1).toFixed(1)}];
    }));
    console.log(JSON.stringify({platform:os.platform(),arch:os.arch(),cpu:os.cpus()[0]?.model,browser:browser.version(),samples,summary},null,2));
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
