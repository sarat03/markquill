const {test} = require('node:test');
const assert = require('node:assert/strict');
const {locate,pastedTable,csvText,writingStats} = require('../web/editing.js');

test('spreadsheet paste escapes Markdown and leaves irregular text alone',()=>{
  assert.equal(pastedTable('A\tB\r\n1\t2|3\r\n'),'| A | B |\n| --- | --- |\n| 1 | 2\\|3 |');
  assert.equal(pastedTable('A\tB\n1'),undefined);
  assert.equal(pastedTable('one\ntwo'),undefined);
  assert.equal(pastedTable('A,B\n"a,b","c""d"',true),'| A | B |\n| --- | --- |\n| a,b | c"d |');
  assert.equal(pastedTable('A,B\n"missing,quote',true),undefined);
});
test('CSV export quotes punctuation and newlines',()=>{
  assert.equal(csvText([['a,b','"'],['A\nB','']]),'"a,b",""""\r\n"A\nB",""');
});
test('caret follows text when Markdown markers change',()=>{
  assert.equal(locate('# Hello world',{i:6,left:'Hello ',right:'world'}),8);
  assert.equal(locate('one one',{i:4,left:'',right:'one'}),4);
});

test('writing statistics skip fenced code and count Unicode characters', () => {
  const markdown = "Café isn't plain 🙂\n\n~~~~js\nignored\n~~~\nstill ignored\n~~~~\n\nTwo words.\n```\nunfinished";
  assert.deepEqual(writingStats(markdown), {
    words: 5,
    characters: markdown.length - 1,
    paragraphs: 2,
    readingMinutes: 1
  });
  assert.equal(writingStats('').readingMinutes, 0);
  assert.equal(writingStats('word '.repeat(226)).readingMinutes, 2);
});
