// Loaded after the page's document and editor helpers, before the first tab.
const archive = QL ? null : localRevisions(window.indexedDB);
function storageError(error) {
  console.error(error);
  $('#storageWarning').hidden = false;
}
// Web Locks expire with the window, including on a crash. Keep active drafts
// out of the recovery list in sibling windows without relying on a heartbeat.
function holdDraft(t) {
  t.draftId ||= crypto.randomUUID();
  if (navigator.locks && !t.releaseDraft) {
    const held = new Promise(resolve => { t.releaseDraft = resolve; });
    navigator.locks.request('markquill:' + t.draftId, () => held).catch(storageError);
  }
}
function releaseDraft(t) {
  t.releaseDraft?.();
  t.releaseDraft = null;
}
function checkpoint(t) {
  if (!archive || !t.dirty) return;
  holdDraft(t);
  return archive.draft({id:t.draftId, name:t.name, path:t.path, value:t.value}).catch(storageError);
}
function forget(t) {
  releaseDraft(t);
  if (t.draftId) return archive.discard(t.draftId).catch(storageError);
}
async function discardDrafts() {
  tabs.forEach(saves.cancel);
  await Promise.all(tabs.map(forget));
  return true;
}
const saves = documentSaves({
  isOpen: t => tabs.includes(t),
  scheduleSeconds: () => native && +opt('autosave'),
  async write(request, automatic, t) {
    if (native) {
      const r = await native.postMessage({cmd:'save', ...request});
      if (r?.conflict) {
        t.stale = true;
        if (T() === t) syncStale();
        if (!automatic && await ask('File changed or unavailable', 'The original was left untouched. Save your edits under another name or cancel and review the disk version.', ['Save a copy', 'Cancel']) === 0) {
          return native.postMessage({cmd:'save', data:request.data, name:'Copy of ' + request.name});
        }
      }
      return r;
    }
    if (t.handle?.createWritable) {
      const disk = await t.handle.getFile();
      if (await disk.text() !== request.expected) {
        download('Copy of ' + request.name, request.data, 'text/markdown');
        return {conflict:true};
      }
      const writer = await t.handle.createWritable();
      await writer.write(request.data);
      await writer.close();
    } else download(request.name, request.data, 'text/markdown');
    return true;
  },
  async onSaved(t, old) {
    const pending = [t.dirty ? checkpoint(t) : forget(t)];
    if (+opt('historyDays') && old.path && old.path === t.path && old.baseline !== old.value) {
      pending.push(archive.remember(old.path,old.name,old.baseline).catch(storageError));
    }
    if (old.path !== t.path && t === T()) setMode(mode);
    syncChrome();
    await Promise.all(pending);
  },
  onStateChange(t) {
    if (t === T()) syncStale();
  },
  onError(error) {
    console.error(error);
    if (!$('#ask').open) ask('Save failed', 'Your edits are still open. Please retry.', ['OK']);
  }
});
async function saveTab(t = T()) {
  if (t === editorTab) commit();
  return saves.save(t);
}
function scheduleAutosave(t) {
  t.revision = (t.revision || 0) + 1;
  checkpoint(t);
  saves.schedule(t);
}

async function reviewCopies(drafts, startup = false) {
  const path = T().path;
  await archive.prune(+opt('historyDays'));
  const records = drafts ? await archive.drafts() : await archive.versions(path);
  const held = drafts && navigator.locks ? (await navigator.locks.query()).held : [];
  const items = records.filter(r => !drafts || (!tabs.some(t => t.draftId === r.id)
    && !held.some(lock => lock.name === 'markquill:' + r.id))).reverse();
  const dialog = $('#copies'), list = $('#copyList'), preview = $('#copyPreview');
  if (startup && (!items.length || dialog.open)) return;
  $('#copyTitle').textContent = drafts ? 'Recovery drafts' : 'Previous versions';
  list.replaceChildren();
  for (const r of items) list.add(new Option((r.path || r.name) + ' · ' + new Date(r.time).toLocaleString(), list.length));
  const selected = () => items[list.selectedIndex];
  list.onchange = () => { preview.textContent = selected()?.value ?? 'No saved copies available.'; };
  list.onchange();
  $('#restoreCopy').disabled = !items.length;
  $('#discardCopy').hidden = !drafts || !items.length;
  $('#restoreCopy').onclick = async () => {
    const r = selected();
    dialog.close();
    newTab({name:'Recovered ' + r.name, value:r.value, blank:false, dirty:true, recovered:true});
    const t = T();
    // Keep the original draft until a replacement is durable.
    holdDraft(t);
    try {
      await archive.draft({...t,id:t.draftId});
      if (drafts) await archive.discard(r.id);
    } catch (e) { storageError(e); }
  };
  $('#discardCopy').onclick = async () => {
    const r = selected();
    if (await ask('Delete recovery draft?', r.path || r.name, ['Delete', 'Cancel']) !== 0) return;
    dialog.close();
    await archive.discard(r.id);
    await reviewCopies(true);
  };
  dialog.showModal();
}
$('#history').onclick = () => reviewCopies(false).catch(storageError);
$('#drafts').onclick = () => reviewCopies(true).catch(storageError);
if (archive && !FRESH) addEventListener('load', () => reviewCopies(true,true).catch(storageError));
