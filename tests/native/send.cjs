'use strict';

// Browser adapter for the local native receiver. All network events are read-only.
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const assert = require('node:assert/strict');

const digest = {
  before: '2fd16e58e48c2752699d526e7fdfb501fcfb5989aa9e4062636d5ed6bd045285',
  after: 'e23497e917d00b4fa9feeb8c46e5631cf9b299ccea8db06d7241a53cc8c3778d',
};
const fixtures = [
  ['dated.txt', 'file test\n', 1083827290000],
  ['time.bin', 'A', 1083827290123],
  ['epoch.bin', 'B', 0],
];
const api = '/api/localsend/v2/';

function options(argv) {
  assert.equal(argv.length, 5);
  const [origin, mode, timezone, workdir, channel] = argv;
  const match = /^http:\/\/127\.0\.0\.1:([1-9][0-9]{0,4})$/.exec(origin);
  assert.ok(match && Number(match[1]) > 1023 && Number(match[1]) <= 65535);
  assert.ok(['before', 'after'].includes(mode));
  assert.ok(['Asia/Hong_Kong', 'America/New_York'].includes(timezone));
  assert.ok(['chromium', 'firefox', 'webkit'].includes(channel));
  assert.ok(workdir);
  return {origin, mode, timezone, workdir, channel};
}

function verifyPage(bytes, mode) {
  const text = bytes.toString('utf8').replaceAll('\r\n', '\n');
  const hash = createHash('sha256').update(text).digest('hex');
  assert.equal(hash, digest[mode]);
  return hash;
}

function validatedFiles(raw, mode, batch, observePicker = false) {
  const files = JSON.parse(raw).files;
  const wanted = batch === 0 ? fixtures.slice(0, 1) : fixtures.slice(1);
  assert.ok(batch === 0 || batch === 1);
  assert.deepEqual(Object.keys(files), wanted.map((_, i) => String(i)));
  for (const [i, [name, data, ms]] of wanted.entries()) {
    const item = files[i];
    assert.equal(item.id, String(i));
    assert.equal(item.fileName, name);
    assert.equal(item.size, Buffer.byteLength(data));
    const types = i === 0 && batch === 0 ? ['text/plain', 'application/octet-stream'] : ['application/octet-stream'];
    assert.ok(types.includes(item.fileType));
    const expected = {id: String(i), fileName: name, size: Buffer.byteLength(data), fileType: item.fileType};
    if (mode === 'after') {
      const reported = item.metadata?.modified;
      const source = new Date(ms).toISOString();
      // Measure the Windows WebKit picker discrepancy without changing the upload.
      const earlier = observePicker && batch === 0 && reported === new Date(ms - 1000).toISOString();
      expected.metadata = {modified: earlier ? reported : source};
    }
    assert.deepEqual(item, expected);
  }
  return files;
}

async function waitForUpload(pending) {
  let timer;
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('upload timeout')), 15000);
  });
  try {
    await Promise.race([pending, deadline]);
  } finally {
    clearTimeout(timer);
  }
}

let stage = 'arguments';
async function main(argv) {
  const {origin, mode, timezone, workdir, channel} = options(argv);
  stage = 'fixture';
  const inputPath = path.resolve(workdir, fixtures[0][0]);
  assert.deepEqual(fs.readdirSync(workdir), []);
  const pageSha256 = digest[mode];
  fs.writeFileSync(inputPath, fixtures[0][1], {flag: 'wx'});
  const seconds = fixtures[0][2] / 1000;
  fs.utimesSync(inputPath, seconds, seconds);
  assert.equal(fs.statSync(inputPath).mtimeMs, fixtures[0][2]);

  stage = 'launch';
  const engine = require('playwright-core')[channel];
  const observePicker = process.platform === 'win32' && channel === 'webkit';
  const browser = await engine.launch({headless: true, timeout: 20000});
  try {
    const page = await browser.newPage({timezoneId: timezone, serviceWorkers: 'block'});
    page.setDefaultTimeout(15000);
    let failed = false;
    const uploads = [];
    // Create observation barriers before selecting a file. WebKit can return
    // from setInputFiles while the page still has its initial idle state.
    const pending = fixtures.map((_, i) => new Promise(resolve => { uploads[i] = resolve; }));
    const prepares = [], uploadStatuses = [], events = [];
    page.on('pageerror', () => { failed = true; });
    page.on('dialog', dialog => {
      failed = true;
      dialog.dismiss().catch(() => {});
    });
    page.on('response', response => {
      try {
        const u = new URL(response.url());
        assert.equal(u.origin, origin);
        const status = response.status();
        const req = response.request();
        if (req.method() !== 'POST') return;
        if (u.pathname === api + 'prepare-upload') {
          const files = validatedFiles(req.postData(), mode, prepares.length, observePicker);
          prepares.push({status, files});
          events.push('prepare');
        } else if (u.pathname === api + 'upload') {
          uploadStatuses.push(status);
          events.push('upload');
          uploads[uploadStatuses.length - 1]();
        } else {
          failed = true;
        }
      } catch {
        failed = true;
      }
    });

    stage = 'page';
    const response = await page.goto(origin + '/', {waitUntil: 'networkidle'});
    assert.equal(response.status(), 200);
    assert.equal(page.url(), origin + '/');
    assert.equal(verifyPage(await response.body(), mode), pageSha256);
    assert.equal(await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone), timezone);
    assert.equal(failed, false);

    stage = 'picker';
    const picker = page.locator('#file-input');
    await picker.evaluate(el => {
      el.addEventListener('change', () => {
        window.observedPickerTime = el.files[0].lastModified;
      }, {capture: true, once: true});
    });
    await picker.setInputFiles(inputPath);
    stage = 'change';
    await page.waitForFunction(() => window.observedPickerTime !== undefined);
    const picked = await page.evaluate(() => window.observedPickerTime);
    stage = 'timestamp';
    assert.ok(picked === fixtures[0][2] || (observePicker && picked === fixtures[0][2] - 1000));
    stage = 'transfer';
    await waitForUpload(pending[0]);
    await page.waitForFunction(() => window.uploading === false);
    stage = 'response';
    assert.equal(failed, false);
    assert.deepEqual(events, ['prepare', 'upload']);
    assert.equal(prepares[0].status, 200);
    assert.deepEqual(uploadStatuses, [200]);

    stage = 'drop';
    const dropped = await page.evaluate(items => {
      const dataTransfer = new DataTransfer();
      for (const [name, data, lastModified] of items) {
        dataTransfer.items.add(new File([data], name, {lastModified}));
      }
      const observed = Array.from(dataTransfer.files, f => f.lastModified);
      document.dispatchEvent(new DragEvent('drop', {dataTransfer, bubbles: true, cancelable: true}));
      return observed;
    }, fixtures.slice(1));
    stage = 'batch';
    await waitForUpload(pending[2]);
    await page.waitForFunction(() => window.uploading === false);
    const inputMtimesMs = [picked, ...dropped];
    assert.deepEqual(dropped, fixtures.slice(1).map(row => row[2]));
    assert.equal(failed, false);
    assert.deepEqual(events, ['prepare', 'upload', 'prepare', 'upload', 'upload']);
    assert.deepEqual(prepares.map(p => p.status), [200, 200]);
    assert.deepEqual(uploadStatuses, [200, 200, 200]);
    return {channel, browserVersion: browser.version(), mode, timezone, pageSha256,
            inputMtimesMs, prepares, uploadStatuses};
  } finally {
    await browser.close();
  }
}

if (require.main === module) {
  main(process.argv.slice(2)).then(result => {
    process.stdout.write(JSON.stringify(result) + '\n');
  }).catch(() => {
    // Browser errors can carry the request URL or local filename. Report only our fixed step.
    process.stderr.write('upload test failed at ' + stage + '\n');
    process.exitCode = 1;
  });
}
module.exports = {options, verifyPage, validatedFiles};
