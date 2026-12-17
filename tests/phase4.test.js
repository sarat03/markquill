const {test} = require('node:test');
const assert = require('node:assert/strict');
const {lineChanges,renamedLinks} = require('../web/phase4.js');

test('empty comparisons and large replacements have accurate bounded summaries', () => {
  assert.deepEqual(lineChanges('', 'one'), [['+',1,'one']]);
  assert.deepEqual(lineChanges('one', ''), [['-',1,'one']]);
  assert.deepEqual(lineChanges('a\rb','a\r\nb'), []);
  const result = lineChanges('a\n'.repeat(2000), 'b\n'.repeat(3000), 2);
  assert.deepEqual(result, {rows:[['-',1,'a'],['-',2,'a']], additions:3000, removals:2000, coarse:true});
});

test('rename preserves quoted fences, partial links and CRLF, and escapes new paths', () => {
  const protectedText = ['> ~~~md','> [example](Old.md)','> ~~~','[unfinished](Old.md','[bad](Old.md other)','~~~','<!--','~~~'].join('\r\n');
  const update = text => renamedLinks(text,'/docs/current.md','/docs/Old.md','/docs/a (1)#.md');
  assert.equal(update(protectedText+'\r\n[x](Old.md?x=1#ok "hint")'), protectedText+'\r\n[x](a%20%281%29%23.md?x=1#ok "hint")');
  assert.equal(renamedLinks('![pic](<Old file.png>)','/docs/a.md','/docs/Old file.png','/docs/icon.png'),'![pic](<icon.png>)');
});

test('comparison preserves common lines and reports line numbers', () => {
  assert.deepEqual(lineChanges('one\r\nold\r\nthree', 'one\nnew\nthree\nfour'), [
    ['-',2,'old'], ['+',2,'new'], ['+',4,'four']
  ]);
  assert.deepEqual(lineChanges('one\r\ntwo', 'one\ntwo'), []);
});

test('renaming a document updates inline and reference links and preserves fragments', () => {
  const before = '[one](../Old.md#section)\n[ref]: <../Old.md> "Title"\n[web](https://host/Old.md)';
  const after = '[one](../New%20name.md#section)\n[ref]: <../New%20name.md> "Title"\n[web](https://host/Old.md)';
  assert.equal(renamedLinks(before,'/docs/sub/current.md','/docs/Old.md','/docs/New name.md'),after);
  assert.equal(renamedLinks('[one](./old.MD)','C:\\docs\\current.md','C:\\Docs\\Old.md','C:\\Docs\\New.md',true),'[one](New.md)');
});

test('renaming does not update links inside code or comments', () => {
  const text = '[one](Old.md)';
  const source = ['~~~md',text,'~~~','    '+text,'<!--',text,'-->','\x60'+text+'\x60',
    '<pre>',text,'</pre>','a \x60\x60snippet',text,'ends\x60\x60'].join('\n');
  assert.equal(renamedLinks(source,'/docs/current.md','/docs/Old.md','/docs/New.md'),source);
});
