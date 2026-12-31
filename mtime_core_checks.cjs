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
      b: {fileName: "kept.jpg", size: 100, metadata: {modified: "2026-05-14T09:12:08.000Z"}}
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

test("16 captured v2 requests distinguish both versions in Chrome and Edge", () => {
  const cases = require("./tests/localsend-3991.json");
  assert.equal(cases.length, 16);
  const seen = new Set();
  const counts = {before: 0, after: 0};
  const times = {"dated.txt": 1083827290000, "time.bin": 1083827290123, "epoch.bin": 0};
  for (const {arm, channel, timezone, request, files} of cases) {
    seen.add([arm, channel, timezone, request].join("/"));
    const {fileCount, preservedCount, issues, records} = core.validateLocalSendV2({files});
    assert.equal(fileCount, request);
    counts[arm] += fileCount;
    assert.equal(preservedCount, arm === "before" ? 0 : fileCount);
    assert.equal(issues.length, fileCount - preservedCount);
    assert.ok(issues.every(issue => issue.code === "MISSING_MTIME_FIELD"));
    for (const r of records) {
      const name = r.name.split("/").at(-1);
      if (arm === "after") {
        assert.equal(r.stamps[0].ms, times[name]);
        assert.equal(r.anomalies.length, 0);
      } else {
        assert.equal(r.stamps.length, 0);
      }
    }
  }
  assert.deepEqual(counts, {before: 12, after: 12});
  assert.equal(seen.size, 16);
});

test("Native matrix captures decode each observed wire time exactly", () => {
  for (const system of ["Linux", "Darwin", "Windows"]) {
    // Only inspect the wire data here. Python's integer replay handles disk nanoseconds.
    const {cases} = require(`./tests/native/${system}.json`);
    assert.equal(cases.length, 12);
    for (const {browser} of cases) {
      const {mode, prepares} = browser;
      const fields = prepares.flatMap(({files}) => {
        const {fileCount, preservedCount, issues, records} = core.validateLocalSendV2({files});
        assert.equal(preservedCount, mode === "before" ? 0 : fileCount);
        assert.equal(issues.length, fileCount - preservedCount);
        assert.ok(issues.every(issue => issue.code === "MISSING_MTIME_FIELD"));
        return records.map(r => r.stamps[0]?.ms);
      });
      const wire = prepares.flatMap(({files}) => Object.values(files).map(file =>
        mode === "before" ? undefined : Date.parse(file.metadata.modified)));
      assert.deepEqual(fields, wire);
    }
  }
});

test("LocalSend requires nested, zoned calendar timestamps and separates access time", () => {
  const audit = file => core.validateLocalSendV2({files: {a: file}});
  const epoch = "1970-01-01T00:00:00Z";
  for (const metadata of [null, {}, {modified: null}, {accessed: epoch}]) {
    assert.equal(audit({modified: epoch, metadata}).issues[0].code, "MISSING_MTIME_FIELD");
  }
  for (const modified of ["", 0, true, [], {}, "2040-01-01", "2001-02-29T00:00:00Z",
    "2000-01-01T24:00:00Z", "2000-01-01T00:00:00", epoch + "\n", "2000-01-01T00:00:00+00:60"]) {
    assert.equal(audit({modified: epoch, metadata: {modified}}).issues[0].code, "INVALID_MODIFIED_ISO");
  }
  for (const files of [[], null, {a: null}, {a: []}, {a: {metadata: []}}, {a: {metadata: "x"}}]) {
    assert.throws(() => core.validateLocalSendV2({files}));
  }
  const result = audit({metadata: {modified: "1969-12-31t19:00:00.123456-05:00", accessed: epoch}});
  assert.deepEqual(result.records[0].stamps.map(s => s.ms), [123, 0]);
  for (const modified of ["0000-02-29T12:00:00Z", "2024-02-29t23:59:59z", "2100-01-01T00:00:00+05:30"]) {
    assert.equal(audit({metadata: {modified}}).preservedCount, 1);
  }
});
