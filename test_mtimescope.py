"""Unit tests for MtimeScope CLI, binary header parsers, LocalSend v2 checks, and design gate."""
from datetime import datetime, timezone
import json
import os
import runpy
from pathlib import Path
import struct
import tempfile
import unittest
import zipfile

import design_gate
import mtimescope


class MtimeScopeTests(unittest.TestCase):
    def test_design_contract_passes(self):
        self.assertEqual(design_gate.run_all(), [])

    def test_png_pdf_and_zip_timestamp_fission(self):
        ref_now = datetime(2026, 12, 27, 0, 0, tzinfo=timezone.utc).timestamp() * 1000.0
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            # 1. PNG with tIME = 2026-05-14T09:15:22Z, but clobbered outer mtime = 2026-12-25T14:30:00Z
            png = root / "clobbered.png"
            chunk_body = struct.pack(">HBBBBB", 2026, 5, 14, 9, 15, 22)
            raw_png = (
                b"\x89PNG\r\n\x1a\n"
                + struct.pack(">I", 7) + b"tIME" + chunk_body + b"\x00\x00\x00\x00"
                + struct.pack(">I", 0) + b"IEND" + b"\x00\x00\x00\x00"
            )
            png.write_bytes(raw_png)
            clobber_ts = datetime(2026, 12, 25, 14, 30, 0, tzinfo=timezone.utc).timestamp()
            os.utime(png, (clobber_ts, clobber_ts))

            # 2. Preserved PDF with /CreationDate
            pdf = root / "preserved.pdf"
            pdf.write_bytes(b"%PDF-1.4\n1 0 obj << /CreationDate (D:20260514091845Z) >> endobj\n%%EOF\n")
            orig_ts = datetime(2026, 5, 14, 9, 18, 45, tzinfo=timezone.utc).timestamp()
            os.utime(pdf, (orig_ts, orig_ts))

            # 3. ZIP with 0x5455 UTC extended timestamp
            zpath = root / "bundle.zip"
            with zipfile.ZipFile(zpath, "w") as zf:
                zi = zipfile.ZipInfo("note.txt", (2026, 5, 14, 17, 20, 10))
                zi.extra = struct.pack("<HHBi", 0x5455, 5, 1, int(orig_ts))
                zf.writestr(zi, b"hello")
            os.utime(zpath, (orig_ts, orig_ts))

            recs = mtimescope.audit_path(root, now_ms=ref_now)
            by_name = {r["name"]: r for r in recs}
            self.assertEqual(by_name["clobbered.png"]["status"], "FAULT")
            self.assertEqual(by_name["clobbered.png"]["anomalies"][0]["code"], "CLOBBERED_MTIME")
            self.assertEqual(by_name["preserved.pdf"]["status"], "PRESERVED")
            self.assertEqual(by_name["bundle.zip :: note.txt"]["status"], "PRESERVED")

    def test_compare_trees_detects_clobbered_mtime(self):
        with tempfile.TemporaryDirectory() as sdir, tempfile.TemporaryDirectory() as ddir:
            s, d = Path(sdir), Path(ddir)
            (s / "a.bin").write_bytes(b"identical-payload")
            (d / "a.bin").write_bytes(b"identical-payload")
            t1 = datetime(2026, 5, 14, 9, 0, 0, tzinfo=timezone.utc).timestamp()
            t2 = datetime(2026, 12, 25, 9, 0, 0, tzinfo=timezone.utc).timestamp()
            os.utime(s / "a.bin", (t1, t1))
            os.utime(d / "a.bin", (t1, t1))
            res_ok = mtimescope.compare_trees(s, d)
            self.assertEqual(res_ok["preserved"], 1)
            self.assertEqual(res_ok["clobbered"], 0)

            os.utime(d / "a.bin", (t2, t2))
            res_bad = mtimescope.compare_trees(s, d)
            self.assertEqual(res_bad["clobbered"], 1)
            self.assertEqual(res_bad["files"][0]["state"], "MTIME_CLOBBERED")

    def test_localsend_v2_validation(self):
        payload = {
            "info": {"alias": "Desk"},
            "files": {
                "f1": {"id": "f1", "fileName": "raw.wav", "size": 12},
                "f2": {"id": "f2", "fileName": "fixed.wav", "size": 12,
                       "metadata": {"modified": "2026-05-14T09:12:08Z"}},
            },
        }
        res = mtimescope.validate_localsend_v2(payload)
        self.assertEqual(res["fileCount"], 2)
        self.assertEqual(res["preservedCount"], 1)
        self.assertEqual(res["issues"][0]["code"], "MISSING_MTIME_FIELD")

    def test_localsend_disk_replay_detects_altered_receipts(self):
        folder = Path(__file__).parent / "tests"
        verify = runpy.run_path(str(folder / "replay_3991.py"))["verify"]
        source = (folder / "localsend-3991.json").read_bytes()
        self.assertEqual(verify(json.loads(source))["after"]["disk"], 12)
        for field, bad in (("diskMtimeNs", "1"), ("diskSha256", "00"), ("nativeModified", None)):
            altered = json.loads(source)
            row = next(r for r in altered if r["arm"] == "after" and r["request"] == 2)
            row["observations"]["epoch.bin"][field] = bad
            with self.subTest(field=field), self.assertRaises(ValueError):
                verify(altered)
        with self.assertRaises(ValueError):
            verify(json.loads(source)[:-1])

    def test_localsend_v2_browser_requests(self):
        fixture = Path(__file__).parent / "tests" / "localsend-3991.json"
        requests = json.loads(fixture.read_bytes())
        self.assertEqual(len(requests), 16)
        counts = {"before": 0, "after": 0}
        stamps = set()
        for request in requests:
            arm = request["arm"]
            with self.subTest(arm=arm, channel=request["channel"], zone=request["timezone"], request=request["request"]):
                res = mtimescope.validate_localsend_v2({"files": request["files"]})
                n = len(request["files"])
                counts[arm] += n
                if arm == "after":
                    stamps.update(f["metadata"]["modified"] for f in request["files"].values())
                self.assertEqual(res["fileCount"], n)
                self.assertEqual(res["preservedCount"], n if arm == "after" else 0)
                self.assertEqual([i["code"] for i in res["issues"]], [] if arm == "after" else ["MISSING_MTIME_FIELD"] * n)
        self.assertEqual(counts, {"before": 12, "after": 12})
        self.assertIn("1970-01-01T00:00:00.000Z", stamps)
        self.assertIn("2004-05-06T07:08:10.123Z", stamps)

    def test_native_capture_requests(self):
        root = Path(__file__).parent / "tests/native"
        for system in ("Linux", "Darwin", "Windows"):
            cases = json.loads((root / f"{system}.json").read_bytes())["cases"]
            self.assertEqual(len(cases), 12)
            for case in cases:
                browser = case["browser"]
                patched = browser["mode"] == "after"
                for batch, req in enumerate(browser["prepares"], 1):
                    with self.subTest(system=system, engine=browser["channel"], mode=browser["mode"]):
                        res = mtimescope.validate_localsend_v2({"files": req["files"]})
                        self.assertEqual(res["fileCount"], batch)
                        self.assertEqual(res["preservedCount"], batch if patched else 0)
                        self.assertEqual([i["code"] for i in res["issues"]],
                                         [] if patched else ["MISSING_MTIME_FIELD"] * batch)

    def test_localsend_v2_only_nested_modification_time_counts(self):
        stamp = "2026-05-14T09:12:08Z"
        for metadata in (None, {}, {"accessed": stamp}, {"modified": None}):
            with self.subTest(metadata=metadata):
                res = mtimescope.validate_localsend_v2({"files": {"f": {"modified": stamp, "metadata": metadata}}})
                self.assertEqual(res["preservedCount"], 0)
                self.assertEqual(res["issues"][0]["code"], "MISSING_MTIME_FIELD")

    def test_localsend_v2_timestamps(self):
        valid = ["0000-02-29T00:00:00Z", "2000-02-29t23:59:59.123456789z",
                 "2004-05-06T09:08:10+02:00", "1970-01-01T00:00:00.1-05:30"]
        invalid = ["", 0, False, ["2026-01-01T00:00:00Z"], "2001-01-01", "1900-02-29T01:23:45Z",
                   "2026-04-31T00:00:00Z", "2026-01-01T00:00:00", "2026-01-01T00:00:00.Z",
                   "2026-01-01T24:00:00Z", "2026-01-01T00:00:60Z", "2026-01-01T00:00:00+24:00",
                   "2026-01-01T00:00:00+00:60", "2026-01-01T00:00:00Z\n"]
        for value in valid + invalid:
            with self.subTest(value=value):
                res = mtimescope.validate_localsend_v2({"files": {"f": {"metadata": {"modified": value}}}})
                self.assertEqual(res["preservedCount"], int(value in valid))
                self.assertEqual([i["code"] for i in res["issues"]], [] if value in valid else ["INVALID_MODIFIED_ISO"])

    def test_localsend_v2_malformed_objects(self):
        for payload in (None, {}, {"files": []}, {"files": {"f": None}},
                        {"files": {"f": {"metadata": []}}}, {"files": {"f": {"metadata": False}}}):
            with self.subTest(payload=payload), self.assertRaises(ValueError):
                mtimescope.validate_localsend_v2(payload)


if __name__ == "__main__":
    unittest.main()
