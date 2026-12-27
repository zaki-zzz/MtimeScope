"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const core = require("./mtime_core.js");

test("pure-JS SHA-256 matches NIST test vector", () => {
  const abc = new Uint8Array([0x61, 0x62, 0x63]);
  assert.equal(
    core.sha256HexSync(abc),
    "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
  );
});

test("sample forensic fixtures expose clobbered mtime, preserved PNG, DOS 2s drift, and ZIP 0x5455", async () => {
  const fixedNow = Date.UTC(2026, 11, 27, 1, 0, 0);
  const fixtures = core.buildSampleFixtures();
  assert.equal(fixtures.length, 4);
  const all = [];
  for (const f of fixtures) {
    const recs = await core.inspectBytes(f.name, f.bytes, f.lastModified, fixedNow);
    all.push(...recs);
  }
  assert.equal(all.length, 5 - 1); // 4 records (1 zip entry)
  assert.equal(all[0].status, "FAULT");
  assert.equal(all[0].anomalies[0].code, "CLOBBERED_MTIME");
  assert.equal(all[1].status, "PRESERVED");
  assert.equal(all[2].status, "WARN");
  assert.equal(all[2].anomalies[0].code, "DOS_2S_ROUNDING");
  assert.ok(all[3].stamps.some(s => s.source === "ZIP:UT-0x5455(mtime)"));
  assert.ok(all[3].anomalies.some(a => a.code === "TZ_SKEW"));
});

test("LocalSend v2 validator flags missing modified timestamp and accepts RFC3339 modified", () => {
  const res = core.validateLocalSendV2({
    info: {alias: "TestPeer", version: "2.0"},
    files: {
      a: {fileName: "lost.jpg", size: 100},
      b: {fileName: "kept.jpg", size: 100, modified: "2026-05-14T09:12:08.000Z"}
    }
  });
  assert.equal(res.fileCount, 2);
  assert.equal(res.preservedCount, 1);
  assert.equal(res.issues.length, 1);
  assert.equal(res.issues[0].code, "MISSING_MTIME_FIELD");
});

test("self-verifying single HTML embeds SHA-256 digest and strict offline CSP", async () => {
  const fixtures = core.buildSampleFixtures();
  const recs = await core.inspectBytes(fixtures[1].name, fixtures[1].bytes, fixtures[1].lastModified);
  const html = core.buildSelfVerifyingHtml(recs, "Audit Test");
  assert.match(html, /default-src 'none'/);
  assert.match(html, /[a-f0-9]{64}/);
  assert.doesNotMatch(html, /https?:\/\//);
});
