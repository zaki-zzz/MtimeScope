"""Exercise the independent receipt replay with synthetic browser/OS combinations."""
from copy import deepcopy
from importlib.util import module_from_spec, spec_from_file_location
import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest

TESTS = Path(__file__).resolve().parent / "tests"
SCRIPT = TESTS / "native/replay.py"
spec = spec_from_file_location("native_replay", SCRIPT)
replay = module_from_spec(spec)
spec.loader.exec_module(replay)


def sample():
    # Reuse the tracked Windows payloads and timestamps, never report them as a native run.
    rows = json.loads((TESTS / "localsend-3991.json").read_bytes())
    cases = []
    for browser in ("chromium", "firefox", "webkit"):
        for zone in ("Asia/Hong_Kong", "America/New_York"):
            for arm in (("before", "after") if zone == "Asia/Hong_Kong" else ("after", "before")):
                requests = deepcopy([r for r in rows if r["channel"] == "chrome"
                                     and r["timezone"] == zone and r["arm"] == arm])
                first = requests[0]
                observations = {name: obs for r in requests for name, obs in r["observations"].items()}
                cases.append({
                    "start_ns": int(first["startNs"]), "end_ns": int(first["endNs"]),
                    "browser": dict(channel=browser, browserVersion="test", timezone=zone, mode=arm,
                                    pageSha256=first["pageSha256"], uploadStatuses=[200] * 3,
                                    inputMtimesMs=[observations[name]["inputMs"] for name in
                                                   ("dated.txt", "time.bin", "epoch.bin")],
                                    prepares=[dict(files=r["files"], status=200) for r in requests]),
                    "native": dict(prepared=2, ended=2, files=[
                        dict(name=name, size=o["diskBytes"], modified=o["nativeModified"])
                        for name, o in observations.items()]),
                    "disk": {name: dict(bytes=o["diskBytes"], sha256=o["diskSha256"],
                                        mtime_ns=int(o["diskMtimeNs"]))
                             for name, o in observations.items()},
                })
    return dict(schema=1, system="Linux", machine="test", rustc="test", executable_sha256="e" * 64,
                lock_sha256="a" * 64, head=replay.HEAD, base=replay.BASE, run_id=1234, attempt=1,
                revision="b" * 40, cases=cases)


class NativeReplayTests(unittest.TestCase):
    def test_standalone_cli(self):
        with TemporaryDirectory() as tmp:
            left, right = Path(tmp) / "l.json", Path(tmp) / "r.json"
            data = sample()
            left.write_text(json.dumps(data), encoding="utf8")
            right.write_text(json.dumps(dict(data, system="Darwin", attempt=2)), encoding="utf8")
            for paths in ([left], [left, right]):
                result = subprocess.run([sys.executable, "-IB", SCRIPT, *paths], cwd=tmp,
                                        text=True, capture_output=True)
                self.assertEqual(result.returncode, 0, result.stderr)
                self.assertEqual(result.stdout.count("before 0/18, after 18/18"), len(paths))
                self.assertEqual(result.stdout.count("content 36/36"), len(paths))
            with self.assertRaisesRegex(ValueError, "duplicate system"):
                replay.replay([left, left])
            for change in [dict(run_id=12), dict(revision="1" * 40), dict(lock_sha256="2" * 64)]:
                right.write_text(json.dumps(dict(data, system="Darwin", **change)), encoding="utf8")
                with self.assertRaisesRegex(ValueError, "different runs"):
                    replay.replay([left, right])
            left.write_text('{"schema": 1, "schema": 1}', encoding="utf8")
            with self.assertRaisesRegex(ValueError, "duplicate JSON field"):
                replay.replay([left])

    def test_missing_and_crossed_trials(self):
        data = sample()
        cases = data["cases"]
        for broken in [cases[:-1], [cases[1]] + cases[1:], [cases[1], cases[0]] + cases[2:]]:
            with self.assertRaises(ValueError):
                replay.verify(dict(data, cases=broken))

    def test_changed_measurements(self):
        for path, value in [
            ("schema", True), ("attempt", 1.0), ("run_id", 0), ("head", replay.BASE),
            ("cases/0/disk", []), ("cases/0/disk/time.bin/mtime_ns", 0),
            ("cases/1/disk/time.bin/mtime_ns", 1083827290123000001),
            ("cases/1/disk/epoch.bin/mtime_ns", 0.0),
            ("cases/1/disk/epoch.bin/sha256", "f" * 64),
            ("cases/1/disk/time.bin/bytes", 2),
            ("cases/1/browser/pageSha256", replay.PAGES["before"]),
            ("cases/1/browser/browserVersion", "different"),
            ("cases/1/browser/prepares/0/status", 403),
            ("cases/1/browser/prepares/1/files/0/metadata/modified", None),
            ("cases/1/browser/inputMtimesMs/2", False),
            ("cases/1/browser/uploadStatuses/1", 500),
            ("cases/1/native/files/0/modified", None),
            ("cases/1/native/ended", 1), ("cases/1/failure", "setup"),
        ]:
            with self.subTest(path=path):
                data = sample()
                target = data
                keys = path.split("/")
                for key in keys[:-1]:
                    target = target[int(key)] if isinstance(target, list) else target[key]
                target[int(keys[-1]) if isinstance(target, list) else keys[-1]] = value
                with self.assertRaises(ValueError):
                    replay.verify(data)
