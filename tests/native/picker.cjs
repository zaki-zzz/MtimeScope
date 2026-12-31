'use strict';
// No server, upload page or network loop. One picker selection per engine and time.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

async function sample(engine, name, file, ms) {
  fs.utimesSync(file, ms / 1000, ms / 1000);
  const stat = () => fs.statSync(file, {bigint: true}).mtimeNs.toString();
  const before = stat();
  assert.equal(before, String(BigInt(ms) * 1_000_000n));
  const page = await engine.newPage({timezoneId: 'Asia/Hong_Kong'});
  try {
    await page.setContent('<input type="file">');
    const input = page.locator('input');
    await input.setInputFiles(file);
    const result = await input.evaluate((el, t) => {
      const picked = el.files[0];
      const constructed = new File(['X'], 'dated.txt', {lastModified: t});
      const reads = [], controls = [];
      for (let i = 0; i < 256; i++) {
        reads.push(picked.lastModified);
        controls.push(constructed.lastModified);
      }
      return {reads, controls};
    }, ms);
    const after = stat();
    assert.equal(before, after);
    return {name, version: engine.version(), ms, before, after, ...result};
  } finally {
    await page.close();
  }
}

async function main() {
  const pw = require('playwright-core');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mtime-'));
  const file = path.join(dir, 'dated.txt');
  const rows = [];
  fs.writeFileSync(file, 'X', {flag: 'wx'});
  try {
    for (const name of ['chromium', 'firefox', 'webkit']) {
      const engine = await pw[name].launch({headless: true});
      try {
        for (const ms of [1083827290000, 1083827290123]) {
          rows.push(await sample(engine, name, file, ms));
        }
      } finally {
        await engine.close();
      }
    }
  } finally {
    fs.unlinkSync(file);
    fs.rmdirSync(dir);
  }
  const record = {os: process.platform, arch: process.arch, release: os.release(),
                  playwright: require('playwright-core/package.json').version, rows};
  fs.writeFileSync('picker.json', JSON.stringify(record) + '\n', {flag: 'wx'});
}

main().catch(e => { console.error(e.message); process.exitCode = 1; });
