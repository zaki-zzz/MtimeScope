"""Exercise the independent receipt replay with synthetic browser/OS combinations."""
from copy import deepcopy
from hashlib import sha256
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

    def test_incomplete_windows_series_cannot_pass(self):
        path = TESTS / "native/attempts/52877119584-Windows.json"
        raw = path.read_bytes()
        self.assertEqual(sha256(raw).hexdigest(),
                         "ebe9ea252dd485bd2fc9bd76b26a20df2f4d8f61dee7c1b63ae899785ed67230")
        failed = [case for case in json.loads(raw)["cases"] if "error" in case]
        self.assertEqual(len(failed), 3)
        with self.assertRaisesRegex(ValueError, "incomplete trial"):
            replay.replay([path])

    def test_published_measurements(self):
        totals = replay.archived(TESTS / "native")
        for system, expected in {"Linux": 18, "Darwin": 18, "Windows": 17}.items():
            row = totals[system]
            self.assertEqual((row["before"], row["after"], row["wire_matches"], row["content"]),
                             (0, expected, 18, 36))

    def test_later_failed_trials_remain_incomplete(self):
        for name in ("52877584860-Windows", "local-Windows"):
            path = TESTS / f"native/attempts/{name}.json"
            with self.assertRaisesRegex(ValueError, "incomplete trial"):
                replay.replay([path])

    def test_independent_picker_observations(self):
        import runpy
        inspect = runpy.run_path(str(TESTS / "native/picker_replay.py"))["inspect"]
        for label, early, changes, digest in [
            ("local", 139, 126, "84138689c17a9e466d2e1d281d5877b9b6c1decb4923515ce525c54b6f6c57e7"),
            ("hosted", 66, 98, "0a19698d1ec68cf2ed54d132b51ad8e5b732dd0a82585187e42011e55b166352"),
        ]:
            raw = (TESTS / f"native/picker-{label}.json").read_bytes()
            self.assertEqual(sha256(raw).hexdigest(), digest)
            data = json.loads(raw)
            for engine, _, ms, series, offsets, switches in inspect(data):
                if engine != "webkit" or series == "controls":
                    self.assertEqual((offsets, switches), ({0: 256}, 0))
                elif ms == 1083827290000:
                    self.assertEqual((offsets, switches), ({-1000: early, 0: 256-early}, changes))
                else:
                    self.assertEqual((offsets, switches), ({-123: 256}, 0))
            for broken in (dict(after="0"), dict(reads=[0] * 255), dict(controls=[True] * 256)):
                altered = deepcopy(data)
                altered["rows"][0].update(broken)
                with self.assertRaises(ValueError):
                    inspect(altered)

    def test_local_windows_archive(self):
        path = TESTS / "native/Windows-local.json"
        self.assertEqual(sha256(path.read_bytes()).hexdigest(),
                         "2724871c6cd9eee125d6d338690dac10b4c9de314cf54bf8cd4e05239e296163")
        totals = replay.replay([path])["Windows"]
        self.assertEqual((totals["before"], totals["after"], totals["wire_matches"]), (0, 17, 18))

    def test_webkit_input_and_wire_are_independent_observations(self):
        data = dict(sample(), system="Windows")
        case = data["cases"][9]
        case["browser"]["inputMtimesMs"][0] -= 1000
        totals = replay.verify(data)
        self.assertEqual((totals["picker_misses"], totals["read_disagreements"], totals["after"]),
                         (1, 1, 18))
        stamp = "2004-05-06T07:08:09.000Z"
        case["browser"]["prepares"][0]["files"]["0"]["metadata"]["modified"] = stamp
        case["native"]["files"][0]["modified"] = stamp
        with self.assertRaisesRegex(ValueError, "disk time"):
            replay.verify(data)
        case["disk"]["dated.txt"]["mtime_ns"] -= 1_000_000_000
        totals = replay.verify(data)
        self.assertEqual((totals["after"], totals["wire_matches"]), (17, 18))
        with self.assertRaisesRegex(ValueError, "input times"):
            replay.verify(dict(data, system="Linux"))

    def test_archived_sources(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            data = sample()
            meta = dict(run_id=data["run_id"], revision=data["revision"], hosts={})
            for host in ("Linux", "Darwin", "Windows"):
                raw = json.dumps(dict(data, system=host)).encode()
                (root / f"{host}.json").write_bytes(raw)
                meta["hosts"][host] = {"sha256": sha256(raw).hexdigest()}
            manifest = root / "manifest.json"
            manifest.write_bytes(json.dumps(meta).encode())
            self.assertEqual(len(replay.archived(root)), 3)
            (root / "Windows.json").write_bytes(raw + b" ")
            with self.assertRaisesRegex(ValueError, "digest"):
                replay.archived(root)
            (root / "Windows.json").write_bytes(raw)
            meta["run_id"] += 1
            manifest.write_bytes(json.dumps(meta).encode())
            with self.assertRaisesRegex(ValueError, "provenance"):
                replay.archived(root)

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
