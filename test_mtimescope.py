"""Unit tests for MtimeScope CLI, binary header parsers, LocalSend v2 checks, and design gate."""
from datetime import datetime, timezone
import json
import os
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
                "f2": {"id": "f2", "fileName": "fixed.wav", "size": 12, "modified": "2026-05-14T09:12:08Z"},
            },
        }
        res = mtimescope.validate_localsend_v2(payload)
        self.assertEqual(res["fileCount"], 2)
        self.assertEqual(res["preservedCount"], 1)
        self.assertEqual(res["issues"][0]["code"], "MISSING_MTIME_FIELD")


if __name__ == "__main__":
    unittest.main()
