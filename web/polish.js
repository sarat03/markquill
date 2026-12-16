if (!QL && OS === 'win' && window.__TAURI__) {
  const controls = {preview:$('#explorerPreview'), tray:$('#trayIcon')};
  async function syncWindowsSettings(change = {}) {
    for (const input of Object.values(controls)) input.disabled = true;
    try {
      const prefs = await native.postMessage({cmd:'previewSettings', ...change});
      if (!prefs) return;
      if (prefs.error) {
        await ask('Windows settings', prefs.error, ['OK']);
        return;
      }
      for (const [name, input] of Object.entries(controls)) input.checked = prefs[name];
      $('#windowsIntegration').hidden = false;
    } finally {
      for (const input of Object.values(controls)) input.disabled = false;
    }
  }
  for (const [name,input] of Object.entries(controls)) {
    input.onchange = () => syncWindowsSettings({[name]:input.checked});
  }
  window.addEventListener('focus', () => syncWindowsSettings());
  syncWindowsSettings();
}

// Application shortcuts use physical keys so they behave consistently while editing.
const shortcutCommands = {
  view: ['View document', 'Digit1', () => setMode('read'), '#mRead'],
  edit: ['Edit document', 'Digit2', () => setMode('edit'), '#mEdit'],
  source: ['Toggle Source', 'Digit3', toggleSource],
  split: ['Split preview', 'Digit4', toggleSplit, '#mSplit'],
  open: ['Open file', 'KeyO', () => $('#open').click(), '#open'],
  save: ['Save document', 'KeyS', save, '#save'],
  find: ['Find and replace', 'KeyF', () => panel('#find', true), '#tFind'],
  newTab: ['New tab', 'KeyT', () => newTab()],
  close: ['Close tab', 'KeyW', () => closeTab(active)]
};
const shortcutDialog = $('#shortcutDialog');
const reservedShortcuts = new Set(['KeyA','KeyB','KeyC','KeyI','KeyK','KeyP','KeyU','KeyV','KeyX','KeyY','KeyZ',
  'KeyN','Shift+KeyP','Shift+KeyF','Shift+KeyO']);
for (const key of Object.keys(BLOCK_KEYS)) {
  if (/^⇧⌘[A-Z]$/.test(key)) reservedShortcuts.add('Shift+Key' + key.at(-1));
  if (/^⇧⌘[0-9]$/.test(key)) reservedShortcuts.add('Shift+Digit' + key.at(-1));
}
const shortcutOverrides = {};
function decodeShortcut(code) {
  return /^(Shift\+)?(?:Key([A-Z])|Digit([0-9]))$/.exec(code);
}
function shortcutBinding(id) {
  return shortcutOverrides[id] || shortcutCommands[id][1];
}
function shortcutGlyphs(code) {
  const [, shift, letter, digit] = decodeShortcut(code);
  return `${shift ? '⇧' : ''}⌘${letter || digit}`;
}
function shortcutLabel(code) {
  return keyLabel(shortcutGlyphs(code));
}
function updateShortcutHints() {
  for (const [id, [name,,,selector]] of Object.entries(shortcutCommands)) {
    if (selector) $(selector).title = `${name} (${shortcutLabel(shortcutBinding(id))})`;
  }
  if ($('#newTab')) $('#newTab').title = `New tab (${shortcutLabel(shortcutBinding('newTab'))})`;
  if (T()) saveState();
}
try {
  const saved = JSON.parse(store.get('shortcuts') || '{}');
  const candidates = {};
  for (const id of Object.keys(shortcutCommands)) {
    const code = saved[id];
    if (typeof code === 'string' && decodeShortcut(code) && !reservedShortcuts.has(code)) candidates[id] = code;
  }
  const bindings = Object.keys(shortcutCommands).map(id => candidates[id] || shortcutBinding(id));
  if (new Set(bindings).size === bindings.length) Object.assign(shortcutOverrides, candidates);
} catch {}
updateShortcutHints();
function runDocumentShortcut(e) {
  if (e.altKey || e.isComposing || e.getModifierState('AltGraph') || (OS === 'mac' ? !e.metaKey || e.ctrlKey : !e.ctrlKey || e.metaKey)) return false;
  const code = (e.shiftKey ? 'Shift+' : '') + e.code;
  const id = Object.keys(shortcutCommands).find(id => shortcutBinding(id) === code);
  if (!id) return false;
  e.preventDefault();
  e.stopPropagation();
  shortcutCommands[id][2]();
  return true;
}
function configureShortcuts() {
  const list = $('#shortcutList'), feedback = $('#shortcutFeedback');
  const mod = OS === 'mac' ? 'Command' : 'Ctrl';
  $('#shortcutInstructions').textContent = `Focus a field and press ${mod} with a letter or number. You can also hold Shift.`;
  feedback.textContent = '';
  list.replaceChildren();
  for (const [id, [name]] of Object.entries(shortcutCommands)) {
    const label = document.createElement('label'), field = document.createElement('input');
    field.readOnly = true;
    field.value = shortcutLabel(shortcutBinding(id));
    label.append(name, field);
    list.append(label);
    field.addEventListener('keydown', e => {
      if (['Escape','Tab','Shift','Meta','Control','Alt'].includes(e.key)) return;
      e.preventDefault();
      const code = (e.shiftKey ? 'Shift+' : '') + e.code;
      if (!(OS === 'mac' ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey) || e.altKey || !decodeShortcut(code)) {
        feedback.textContent = `Use ${mod} with a letter or number.`;
      } else if (reservedShortcuts.has(code) || Object.keys(shortcutCommands).some(other => other !== id && shortcutBinding(other) === code)) {
        feedback.textContent = `${shortcutLabel(code)} is already in use.`;
      } else {
        shortcutOverrides[id] = code;
        store.set('shortcuts', JSON.stringify(shortcutOverrides));
        field.value = shortcutLabel(code);
        feedback.textContent = `${name} uses ${field.value}.`;
        updateShortcutHints();
      }
    });
  }
  if (!shortcutDialog.open) shortcutDialog.showModal();
}
$('#shortcutSettings').onclick = configureShortcuts;
$('#shortcutReset').onclick = () => {
  for (const id of Object.keys(shortcutOverrides)) delete shortcutOverrides[id];
  store.set('shortcuts', '{}');
  updateShortcutHints();
  configureShortcuts();
  $('#shortcutFeedback').textContent = 'Default shortcuts restored.';
};

const imageDialog = $('#imageDialog'), imageList = $('#imageList'), imageFrame = $('#imageFrame');
let documentImages = [], imageRequest = 0;
function showChosenImage() {
  const image = documentImages[imageList.selectedIndex];
  const zoom = $('#imageZoom');
  imageFrame.replaceChildren();
  imageFrame.hidden = !image;
  imageFrame.classList.remove('actual');
  zoom.setAttribute('aria-pressed', 'false');
  zoom.disabled = true;
  $('#imageSource').textContent = image?.source || '';
  if (!image) return;
  const img = new Image();
  img.alt = image.alt;
  img.referrerPolicy = 'no-referrer';
  img.onload = () => {
    if (imageFrame.contains(img)) {
      $('#imageStatus').textContent = `${img.naturalWidth} × ${img.naturalHeight} pixels`;
      zoom.disabled = false;
    }
  };
  img.onerror = () => { if (imageFrame.contains(img)) $('#imageStatus').textContent = 'Image could not be loaded.'; };
  $('#imageStatus').textContent = 'Loading image…';
  imageFrame.append(img);
  img.src = image.source;
}
async function manageImages() {
  const request = ++imageRequest;
  documentImages = [];
  imageList.replaceChildren();
  showChosenImage();
  $('#insertImages').hidden = !native;
  $('#insertImages').disabled = !T().path;
  $('#imageStatus').textContent = 'Finding images…';
  imageDialog.showModal();
  try {
    const template = document.createElement('template');
    template.innerHTML = await Vditor.md2html(current(), {cdn:CDN, markdown:markdown()});
    if (request !== imageRequest || !imageDialog.open) return;
    for (const img of template.content.querySelectorAll('img[src]')) {
      let url;
      try { url = new URL(img.getAttribute('src'), document.baseURI); } catch { continue; }
      if (!['https:','http:','file:','asset:'].includes(url.protocol) &&
          !/^data:image\/(?:png|jpeg|gif|webp|avif);/i.test(url.href)) continue;
      documentImages.push({source:url.href, alt:img.alt});
      imageList.add(new Option(img.alt || `Image ${documentImages.length}`));
    }
    $('#imageStatus').textContent = documentImages.length ? '' : 'This document has no images.';
    if (native && !T().path) $('#imageSource').textContent = 'Save the document to insert local images.';
    if (documentImages.length) showChosenImage();
  } catch {
    if (request === imageRequest && imageDialog.open) $('#imageStatus').textContent = 'Could not read document images.';
  }
}
$('#manageImages').onclick = manageImages;
imageList.onchange = showChosenImage;
$('#imageZoom').onclick = () => {
  const zoomed = imageFrame.classList.toggle('actual');
  $('#imageZoom').setAttribute('aria-pressed', zoomed);
};
$('#insertImages').onclick = () => {
  const picker = $('#imagePicker'), tab = T(), path = tab.path, originalMode = mode;
  picker.onchange = async () => {
    const files = Array.from(picker.files);
    picker.value = '';
    if (!files.length) return;
    if (tab !== T() || path !== tab.path || originalMode !== mode) {
      await ask('Insert images', 'The document or editing mode changed. Choose the images again in the intended document.', ['OK']);
      return;
    }
    const error = await saveAssets(files, mode === 'read');
    if (error) ask('Insert images', error, ['OK']);
  };
  imageDialog.close();
  picker.click();
};

$('#empty [data-go=folder]').hidden = !window.__TAURI__;
$('#empty').addEventListener('click', e => {
  switch (e.target.closest('[data-go]')?.dataset.go) {
    case 'edit': setMode('edit'); break;
    case 'open': $('#open').click(); break;
    case 'folder': workspace.choose(); break;
    case 'sample': load('MarkQuill sample.md', WELCOME); break;
    case 'shortcuts': configureShortcuts(); break;
  }
});

const divider = $('#splitDivider'), documentPanel = $('#documentPanel');
const stackedSplit = () => documentPanel.clientWidth <= 720;
function setSplitSize(percent) {
  const size = Math.min(75, Math.max(25, Math.round(percent)));
  documentPanel.style.setProperty('--split-size', size + '%');
  divider.setAttribute('aria-valuenow', size);
}
setSplitSize(Number(store.get('split-size')) || 50);
new ResizeObserver(() => divider.setAttribute('aria-orientation', stackedSplit() ? 'horizontal' : 'vertical')).observe(documentPanel);
divider.addEventListener('pointerdown', e => {
  if (e.button === 0) divider.setPointerCapture(e.pointerId);
});
divider.addEventListener('pointermove', e => {
  if (!divider.hasPointerCapture(e.pointerId)) return;
  const box = documentPanel.getBoundingClientRect();
  setSplitSize(100 * (stackedSplit() ? (e.clientY - box.top) / box.height : (e.clientX - box.left) / box.width));
});
divider.addEventListener('lostpointercapture', () => store.set('split-size', divider.getAttribute('aria-valuenow')));
divider.addEventListener('keydown', e => {
  const value = Number(divider.getAttribute('aria-valuenow'));
  const [previous, next] = stackedSplit() ? ['ArrowUp','ArrowDown'] : ['ArrowLeft','ArrowRight'];
  const moves = {[previous]:value - 5, [next]:value + 5, Home:25, End:75};
  if (!Object.hasOwn(moves,e.key)) return;
  e.preventDefault();
  setSplitSize(moves[e.key]);
  store.set('split-size', divider.getAttribute('aria-valuenow'));
});
