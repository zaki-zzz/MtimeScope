"""Regression cases for the design contract, checked in isolated CSS fixtures."""
from pathlib import Path
import tempfile
import unittest
import design_gate as gate


class DesignGateTests(unittest.TestCase):
    def test_real_styles(self):
        self.assertEqual(gate.run_all(), [])

    def test_tokens_and_polarity(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            for name in ("DESIGN.md", "style.css", "llms.txt"):
                (root / name).write_bytes((gate.ROOT / name).read_bytes())
            probe = root / "probe.css"
            for css in (
                "header{background:#fff;color:#d6eb83}",
                ".x{background:white;color:var(--zz-lime);}",
                ".x{--ink:var(--zz-lime);color:var( --ink )!important}",
                ".x{background:#fff;border:1px solid #d6eb83}",
                ".x{outline-color:var(--zz-lime)}",
                ".x{fill:var(--zz-lime)}",
                ".x{border-radius:22px}",
                ".x{--big:22px;border-top-left-radius:var(--big)}",
                ".x:lang(zh){letter-spacing:-.8px}",
                "header b{letter-spacing:-0.01em}",
                ".x{box-shadow:1px 3px 12px #122}",
            ):
                with self.subTest(css=css):
                    probe.write_text(css, encoding="utf-8")
                    self.assertTrue(any("probe.css" in err for err in gate.run_all(root)))
            probe.write_text("""
                .dark{color:var(--zz-lime);background:var(--zz-pine)}
                .light{background:var(--zz-lime);color:var(--zz-pine);border-radius:6px 8px 12px 0}
                html:lang(en) h1{letter-spacing:-.01em}
                .x:lang(zh){letter-spacing:0}
            """, encoding="utf-8")
            self.assertEqual(gate.run_all(root), [])
