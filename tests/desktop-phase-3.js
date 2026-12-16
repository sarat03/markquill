(async () => {
  const notify = (step, code) => native.postMessage({cmd:'desktopTest', step, code});
  async function check(name, predicate) {
    for (let i = 0; i < 100; i++) {
      if (predicate()) {
        await notify('PASS ' + name);
        return;
      }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    throw new Error(name);
  }
  try {
    await check('Native open and read-only View', () => T().name === 'Phase 3.md' && mode === 'read' && $('#doc input')?.disabled);
    await check('Writing statistics', () => $('#stats').textContent === '5 words');
    for (const opener of ['#quick','#commands']) {
      $(opener).click();
      $('#cancelJump').click();
      await check(opener+' cancel', () => !$('#jump').open);
      $(opener).click();
      for (const type of ['pointerdown','click']) $('#jump').dispatchEvent(new MouseEvent(type,{clientX:1,clientY:1,bubbles:true}));
      await check(opener+' backdrop', () => !$('#jump').open);
    }
    if (OS === 'win') {
      const prefs = await native.postMessage({cmd:'previewSettings',tray:true,preview:true});
      await check('Windows tray enabled', () => prefs.tray && prefs.preview);
      await native.postMessage({cmd:'desktopTest',step:'open-preview',path:T().path});
      const exists = () => native.postMessage({cmd:'desktopTest',step:'check-preview'});
      if (!await exists()) throw Error('No native preview');
      for (let n=0;n<100 && await exists();n++) await new Promise(resolve=>setTimeout(resolve,100));
      if (await exists()) throw Error('Preview did not render and dismiss');
      await notify('PASS Native preview opens, renders and dismisses');
      await native.postMessage({cmd:'previewSettings',tray:false});
    }
    const text = $('#doc p').firstChild;
    getSelection().setBaseAndExtent(text,0,text,6);
    await setMode('edit');
    await check('Inline Edit preserves View selection', () => ready && mode === 'edit' && getSelection().toString() === 'choose');
    await toggleSplit();
    await check('Live preview beside Edit', () => isSplit() && $('#doc h1')?.textContent.includes('Phase 3'));
    toggleSource();
    await check('Source retains selection and split preview', () => ready && mode === 'source' && isSplit() &&
      selectionRoot().value.slice(selectionRoot().selectionStart,selectionRoot().selectionEnd) === 'choose');
    editor.setValue(T().value + '\n## Native preview heading\n');
    changed(editorMd());
    await check('Source update re-renders preview', () => $('#doc h2')?.textContent.includes('Native preview heading'));
    const divider = $('#splitDivider');
    divider.dispatchEvent(new KeyboardEvent('keydown',{key:stackedSplit() ? 'ArrowDown' : 'ArrowRight',bubbles:true}));
    await check('Keyboard resizes split', () => divider.getAttribute('aria-valuenow') === '55');
    $('[data-k=theme][value=contrast]').click();
    await check('High Contrast theme survives editor rebuild', () => ready && document.documentElement.dataset.theme === 'contrast' && isSplit());
    configureShortcuts();
    const field = [...document.querySelectorAll('#shortcutList label')].find(e => e.textContent.startsWith('Split preview')).querySelector('input');
    const event = {key:'7',code:'Digit7',shiftKey:true,metaKey:OS==='mac',ctrlKey:OS!=='mac',bubbles:true,cancelable:true};
    field.dispatchEvent(new KeyboardEvent('keydown',event));
    shortcutDialog.close();
    document.dispatchEvent(new KeyboardEvent('keydown',event));
    await check('Custom shortcut toggles split', () => !isSplit() && mode === 'source');
    await setMode('read');
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><rect width="24" height="24" fill="blue"/></svg>';
    const error = await saveAssets([new File([svg],'cover.svg',{type:'image/svg+xml'})],true);
    if (error) throw new Error(error);
    await manageImages();
    await check('Native asset appears in image browser', () => imageList.options[0]?.textContent === 'cover' && $('#imageStatus').textContent.includes('24 × 24'));
    imageDialog.close();
    if (!await saveTab()) throw new Error('Native save failed');
    await check('Save state clears after saving', () => !T().dirty && getComputedStyle($('#saveState')).display === 'none');
    await notify('PASS All Phase 3 native checks',0);
  } catch (error) {
    await notify('FAIL ' + (error.stack || error.message),1);
  }
})();
