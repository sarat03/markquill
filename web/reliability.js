// Shared by the desktop page and Node regression tests.
function documentSaves({write, scheduleSeconds, isOpen, onSaved, onError, onStateChange}) {
  function cancel(t) {
    clearTimeout(t.autoTimer);
    t.autoTimer = null;
  }
  function schedule(t) {
    cancel(t);
    const seconds = scheduleSeconds();
    if (seconds && t.path && !t.stale) {
      t.autoTimer = setTimeout(() => {
        if (isOpen(t) && t.dirty && !t.stale) save(t, true);
      }, seconds * 1000);
    }
  }
  async function save(t, automatic = false) {
    cancel(t);
    if (t.saving) {
      if (!await t.saving && !t.savedOlderRevision) return false;
      if (!isOpen(t) || !t.dirty) return !t.dirty;
      return save(t, automatic);
    }
    if (!isOpen(t) || (automatic && t.stale)) return false;
    t.saveFailed = false;
    t.savedOlderRevision = false;
    const {value, revision, path, baseline, name} = t;
    const run = async () => {
      const result = await write({data:value, expected:baseline, path, name}, automatic, t);
      if (!isOpen(t)) return false;
      if (!result) {
        t.saveFailed = Boolean(path);
        return false;
      }
      if (result.conflict) {
        t.stale = true;
        return false;
      }
      if (result.path) Object.assign(t, result);
      t.baseline = value;
      t.stale = false;
      t.mtime = undefined;
      t.dirty = t.revision !== revision || t.value !== value;
      t.savedOlderRevision = t.dirty;
      t.recovered = false;
      await onSaved(t, {path, name, baseline, value});
      return !t.dirty;
    };
    t.saving = run().catch(error => { t.saveFailed = true; onError(error); return false; })
      .finally(() => {
        t.saving = null;
        onStateChange?.(t);
      });
    onStateChange?.(t);
    return t.saving;
  }
  return {schedule, cancel, save};
}

// Separate object stores keep crash drafts independent of history retention.
function localRevisions(indexedDB) {
  const connection = new Promise((resolve, reject) => {
    const request = indexedDB.open('markquill-revisions', 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('drafts', {keyPath:'id'});
      request.result.createObjectStore('history', {keyPath:'id', autoIncrement:true})
        .createIndex('path', 'path');
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  async function transaction(name, action) {
    const db = await connection;
    return new Promise((resolve, reject) => {
      const tx = db.transaction(name, 'readwrite');
      tx.onabort = () => reject(tx.error);
      const request = action(tx.objectStore(name));
      tx.oncomplete = () => resolve(request?.result);
    });
  }
  function prune(days) {
    return transaction('history', store => {
      const cutoff = Date.now() - days * 86400000;
      const cursor = store.openCursor();
      cursor.onsuccess = () => {
        const item = cursor.result;
        if (!item) return;
        if (!days || item.value.time < cutoff) item.delete();
        item.continue();
      };
    });
  }
  return {
    prune,
    draft: ({id,name,path,value}) => transaction('drafts', s => s.put({id,name,path,value,time:Date.now()})),
    discard: id => transaction('drafts', s => s.delete(id)),
    drafts: () => transaction('drafts', s => s.getAll()),
    rename: (from, path, name) => transaction('history', s => {
      const rows = s.index('path').getAll(from);
      rows.onsuccess = () => {
        for (const row of rows.result) s.put({...row, path, name});
      };
    }),
    versions: path => transaction('history', s => s.index('path').getAll(path)),
    remember: (path,name,value) => transaction('history', s => {
      const index = s.index('path');
      const keys = index.getAllKeys(path);
      keys.onsuccess = () => {
        for (const key of keys.result.slice(0, -29)) s.delete(key);
        s.add({path,name,value,time:Date.now()});
      };
    })
  };
}
if (typeof module !== 'undefined') module.exports = {documentSaves, localRevisions};
