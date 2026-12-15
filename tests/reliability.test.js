const {test} = require('node:test');
const assert = require('node:assert/strict');
const {IDBFactory} = require('fake-indexeddb');
const {documentSaves,localRevisions} = require('../web/reliability.js');
const tab = path => ({path, name:path, dirty:true, revision:1, value:'new', baseline:'old'});
function manager(write, onError = assert.fail) {
  return documentSaves({write, onError, scheduleSeconds:()=>2, isOpen:t=>!t.closed, onSaved:()=>{}});
}

test('editing B does not cancel A, close cancels C, stale D is paused', async ctx => {
  ctx.mock.timers.enable({apis:['setTimeout']});
  const calls = [], saves = manager(req => calls.push(req.path));
  const [a,b,c,d] = ['a','b','c','d'].map(tab);
  saves.schedule(a);
  ctx.mock.timers.tick(500);
  saves.schedule(b); saves.schedule(c); saves.schedule(d);
  saves.cancel(c); d.stale = true;
  ctx.mock.timers.tick(2000);
  await Promise.all([a.saving,b.saving]);
  assert.deepEqual(calls,['a','b']);
  assert(!a.dirty && !b.dirty && c.dirty && d.dirty);
});

test('a save cannot clear later edits and queued saves use the new baseline', async () => {
  const writes = [];
  const saves = manager(req => new Promise(resolve => writes.push({req,resolve})));
  const t = tab('a');
  const first = saves.save(t);
  t.value = 'even newer'; t.revision++;
  const second = saves.save(t);
  assert.equal(writes.length,1);
  writes[0].resolve(true);
  assert.equal(await first,false);
  assert(t.dirty);
  assert.equal(writes[1].req.expected,'new');
  assert.equal(writes[1].req.data,'even newer');
  writes[1].resolve(true);
  assert(await second);
  assert(!t.dirty);
});

test('cancel, failure and conflict retain unsaved content', async () => {
  let errors = 0;
  const t = tab('a');
  for (const result of [false, new Error('disk full'), {conflict:true}]) {
    const saves = manager(() => {if (result instanceof Error) throw result; return result;}, () => errors++);
    assert(!await saves.save(t));
    assert(t.dirty && !t.saving);
    assert.equal(t.baseline,'old');
  }
  assert.equal(errors,1);
  assert(t.stale);
});

test('Save As adopts the picked path even when newer content remains dirty', async () => {
  const t = tab('');
  const saving = manager(() => ({path:'picked.md'})).save(t);
  t.revision++;
  assert(!await saving);
  assert.equal(t.path,'picked.md');
  assert(t.dirty);
});

test('drafts survive reopening, isolate untitled tabs and honor discard', async () => {
  const db = new IDBFactory(), a = localRevisions(db);
  await a.draft({...tab(''), id:'1'});
  await a.draft({...tab(''), id:'2'});
  await a.draft({...tab(''), id:'1',value:'最新'});
  const b = localRevisions(db);
  assert.deepEqual((await b.drafts()).map(r=>r.value),['最新','new']);
  await b.discard('1');
  assert.equal((await a.drafts()).length,1);
});

test('history is path-specific, bounded and ages out without touching drafts', async ctx => {
  ctx.mock.timers.enable({apis:['Date'], now:1700000000000});
  const a = localRevisions(new IDBFactory());
  await a.draft({...tab('a'),id:'1'});
  for (let n=0;n<32;n++) await a.remember('a','a',String(n));
  assert.equal((await a.versions('a')).length,30);
  assert.equal((await a.versions('a'))[0].value,'2');
  await a.rename('a','moved','moved');
  assert.equal((await a.versions('a')).length,0);
  assert.equal((await a.versions('moved')).length,30);
  ctx.mock.timers.tick(8*86400000);
  await a.remember('b','b','recent');
  await a.prune(7);
  assert.equal((await a.versions('moved')).length,0);
  assert.equal((await a.versions('a')).length,0);
  assert.equal((await a.versions('b')).length,1);
  await a.prune(0);
  assert.equal((await a.versions('b')).length,0);
  assert.equal((await a.drafts()).length,1);
});
