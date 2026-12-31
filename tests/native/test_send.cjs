'use strict';
const {test} = require('node:test');
const path = require('node:path');
const assert = require('node:assert/strict');
const cp = require('node:child_process');
const {options, verifyPage, validatedFiles} = require('./send.cjs');

test('limit execution to ephemeral loopback and pinned matrix', () => {
  const args = ['http://127.0.0.1:50601', 'after', 'Asia/Hong_Kong', 'sample', 'chromium'];
  assert.equal(options(args).mode, 'after');
  for (const s of ['https://127.0.0.1:8041', 'http://127.0.0.1:80', 'http://127.0.0.1:65536',
    'http://localhost:6533', 'http://127.0.0.1:8099/?other=1', 'http://127.0.0.1:8080#foo']) {
    assert.throws(() => options([s, ...args.slice(1)]));
  }
  for (const i of [1,2,3,4]) assert.throws(() => options(args.with(i,'')));
});

test('reject a substitute page in both arms', () => {
  for (const arm of ['before', 'after']) assert.throws(() => verifyPage(Buffer.from(' '), arm));
});

test('time, byte count and files checked, request context never logged', () => {
  const files = {'0': {id:'0',fileName:'dated.txt',size:10,fileType:'text/plain'}};
  const dump = () => JSON.stringify({info:{fingerprint:'not-logged'},sessionId:'not-logged',files});
  assert.deepEqual(validatedFiles(dump(),'before',0),files);
  assert.throws(()=>validatedFiles(dump(),'after',0));
  files[0].metadata = {modified:'2004-05-06T07:08:10.000Z'};
  const got = validatedFiles(dump(),'after',0);
  assert.deepEqual(got,files);
  assert.ok(!JSON.stringify(got).includes('not-logged'));
  assert.throws(()=>validatedFiles(dump(),'before',0));
  files[0].metadata.modified='2004-05-06T07:08:09.000Z';
  assert.throws(() => validatedFiles(dump(), 'after', 0));
  assert.deepEqual(validatedFiles(dump(), 'after', 0, true), files);
  files[0].metadata.modified='2004-05-06T07:08:10.000Z';
  files[0].metadata.extra='not-logged';
  assert.throws(()=>validatedFiles(dump(),'after',0));
  delete files[0].metadata.extra;
  files[0].size=11;
  assert.throws(()=>validatedFiles(dump(),'after',0));
});

test('millisecond and epoch metadata required after patch', () => {
  const files = {'0':{id:'0',fileName:'time.bin',size:1,fileType:'application/octet-stream'},
                 '1':{id:'1',fileName:'epoch.bin',size:1,fileType:'application/octet-stream'}};
  const dump=()=>JSON.stringify({files});
  assert.deepEqual(validatedFiles(dump(),'before',1),files);
  files[0].metadata={modified:'2004-05-06T07:08:10.123Z'};
  files[1].metadata={modified:'1970-01-01T00:00:00.000Z'};
  assert.deepEqual(validatedFiles(dump(),'after',1),files);
  files[0].metadata.modified='2004-05-06T07:08:10.000Z';
  assert.throws(()=>validatedFiles(dump(),'after',1));
});

test('error output redacts arguments before launch', () => {
  const r=cp.spawnSync(process.execPath,[path.join(__dirname,'send.cjs'),'http://127.0.0.1:4444/?forbidden','after','Asia/Hong_Kong','unused','webkit'],{encoding:'utf8'});
  assert.equal(r.status,1);
  assert.equal(r.stdout,'');
  assert.equal(r.stderr,'upload test failed at arguments\n');
});
