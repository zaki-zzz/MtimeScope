"""Replay LocalSend #3991 native receipts without the collector or network."""
from collections import Counter
from hashlib import sha256
from itertools import product
import json
from pathlib import Path
import re
import sys

HERE = Path(__file__).resolve().parent
BASE = "c9c3e3fc01fbf96a835838b067a30f51787344bc"
HEAD = "681c62b0f9dc31be67fce1fe1a46b542520b715a"
PAGES = {
    "before": "2fd16e58e48c2752699d526e7fdfb501fcfb5989aa9e4062636d5ed6bd045285",
    "after": "e23497e917d00b4fa9feeb8c46e5631cf9b299ccea8db06d7241a53cc8c3778d",
}
FILES = {
    "dated.txt": (b"file test\n", 1083827290000, "2004-05-06T07:08:10.000Z"),
    "time.bin": (b"A", 1083827290123, "2004-05-06T07:08:10.123Z"),
    "epoch.bin": (b"B", 0, "1970-01-01T00:00:00.000Z"),
}
PAIRS = product(("chromium", "firefox", "webkit"), ("Asia/Hong_Kong", "America/New_York"))
ORDER = [(engine, zone, mode) for i, (engine, zone) in enumerate(PAIRS)
         for mode in (("after", "before") if i % 2 else ("before", "after"))]


def require(ok, detail):
    if not ok:
        raise ValueError(detail)


def unique(pairs):
    fields = dict(pairs)
    require(len(fields) == len(pairs), "duplicate JSON field")
    return fields


def integers_only(value):
    # JSON true == 1 and 0.0 == 0 in Python. Neither records an integer measurement.
    if isinstance(value, dict):
        value = value.values()
    elif not isinstance(value, list):
        require(type(value) not in (float, bool), "expected integer measurements")
        return
    for child in value:
        integers_only(child)


def check_case(case, key, versions, totals, system):
    engine, zone, mode = key
    if isinstance(case, dict) and "error" in case:
        raise ValueError("incomplete trial recorded by the collector")
    require(set(case) == {"browser", "native", "disk", "start_ns", "end_ns"}, "case fields")
    start, end = case["start_ns"], case["end_ns"]
    require(0 < start <= end, "transfer window")
    b, native, disk = case["browser"], case["native"], case["disk"]
    require(set(b) == {"browserVersion", "channel", "mode", "timezone", "pageSha256",
                       "inputMtimesMs", "prepares", "uploadStatuses"}, "browser fields")
    require((b["channel"], b["timezone"], b["mode"]) == key, "wrong browser, zone or arm")
    version = b["browserVersion"]
    require(isinstance(version, str) and version.strip() and
            versions.setdefault(engine, version) == version, "browser version")
    require(b["pageSha256"] == PAGES[mode], "page digest")
    source = [ms for _, ms, _ in FILES.values()]
    picked = b["inputMtimesMs"]
    probe = system == "Windows" and engine == "webkit"
    earlier = [source[0] - 1000, *source[1:]]
    require(picked == source or (probe and picked == earlier), "input times")
    totals["picker_misses"] += picked != source
    require(b["uploadStatuses"] == [200] * 3 and len(b["prepares"]) == 2, "HTTP uploads")
    require(set(native) == {"prepared", "ended", "files"} and
            native["prepared"] == native["ended"] == 2, "native sessions")
    decoded = {row["name"]: row for row in native["files"]}
    require(isinstance(disk, dict) and len(native["files"]) == len(FILES)
            and decoded.keys() == disk.keys() == FILES.keys(),
            "received file set")

    for req, names in zip(b["prepares"], (("dated.txt",), ("time.bin", "epoch.bin"))):
        require(set(req) == {"status", "files"} and req["status"] == 200 and
                set(req["files"]) == {str(i) for i in range(len(names))}, "prepare request")
        for i, name in enumerate(names):
            content, ms, iso = FILES[name]
            sent = req["files"][str(i)]
            mime = sent["fileType"]
            require(mime == "application/octet-stream" or
                    (name == "dated.txt" and mime == "text/plain"), f"{name} file type")
            expected = dict(id=str(i), fileName=name, size=len(content), fileType=mime)
            stamp = iso if mode == "after" else None
            wire_ms = ms
            if stamp:
                previous = "2004-05-06T07:08:09.000Z"
                if (probe and name == "dated.txt" and
                        sent.get("metadata") == {"modified": previous}):
                    stamp, wire_ms = previous, ms - 1000
                totals["read_disagreements"] += wire_ms != picked[list(FILES).index(name)]
                expected["metadata"] = {"modified": stamp}
            require(sent == expected, f"{name} wire metadata")
            require(decoded[name] == dict(name=name, size=len(content), modified=stamp),
                    f"{name} decoded metadata")
            record = disk[name]
            saved = record["mtime_ns"]
            require(record == dict(bytes=len(content), sha256=sha256(content).hexdigest(),
                                   mtime_ns=saved), f"{name} content")
            if mode == "before":
                require(start - 2_000_000_000 <= saved <= end + 2_000_000_000, f"{name} control time")
            exact = saved == ms * 1_000_000
            if mode == "after":
                require(saved == wire_ms * 1_000_000, f"{name} disk time")
                totals["wire_matches"] += 1
            else:
                require(not exact, f"{name} control unexpectedly preserved")
            totals[mode] += exact
            totals["content"] += 1


def verify(data):
    integers_only(data)
    windows = data["system"] == "Windows" and "raw_lock_sha256" in data
    provenance = {"raw_lock_sha256", "build"} if windows else {"run_id", "attempt"}
    require(set(data) == {"schema", "system", "machine", "rustc", "executable_sha256",
                          "lock_sha256", "head", "base", "revision", "cases"} | provenance,
            "receipt fields")
    require(data["schema"] == 1 and data["system"] in ("Linux", "Darwin", "Windows"), "schema or OS")
    require(data["head"] == HEAD and data["base"] == BASE, "LocalSend revisions")
    for field in ("machine", "rustc"):
        require(isinstance(data[field], str) and data[field].strip(), field)
    if windows:
        require(type(data["build"]) is int and data["build"] > 0, "Windows build")
        require(data["raw_lock_sha256"] ==
                "18d6ab74ee50d8dd8587e28d00789578d9eb5be4382212eabf7743ac46ca25f2", "raw lock")
        require(data["executable_sha256"] ==
                "c6c36397df90c5030f46b2bf4b473c894a096a5c7fefc0cb7452744a3d13676a", "receiver")
    else:
        for field in ("run_id", "attempt"):
            require(data[field] > 0, field)
    for field in ("executable_sha256", "lock_sha256", "revision"):
        size = 40 if field == "revision" else 64
        require(re.fullmatch(r"[0-9a-f]{%d}" % size, data[field]), field)
    require(isinstance(data["cases"], list) and len(data["cases"]) == len(ORDER), "need 12 trials")
    versions, totals = {}, Counter()
    for case, key in zip(data["cases"], ORDER):
        try:
            check_case(case, key, versions, totals, data["system"])
        except (ValueError, TypeError, KeyError) as error:
            raise ValueError(f"{data['system']} {' '.join(key)}: {error}") from error
    return totals


def replay(paths):
    require(1 <= len(paths) <= 3, "supply one receipt per OS")
    systems, runs, locks = {}, set(), set()
    for path in paths:
        data = json.loads(path.read_bytes(), object_pairs_hook=unique)
        counts = verify(data)
        system = data["system"]
        require(system not in systems, "duplicate system")
        systems[system] = counts
        if "run_id" in data:
            runs.add((data["run_id"], data["revision"]))
        locks.add(data["lock_sha256"])
    require(len(runs) <= 1 and len(locks) == 1, "different runs, revisions or lock files")
    return systems


def archived(root):
    """Tie each archived file to the hosted run and its system name."""
    manifest = json.loads((root / "manifest.json").read_bytes(), object_pairs_hook=unique)
    hosts = ("Linux", "Darwin", "Windows")
    require(set(manifest["hosts"]) == set(hosts), "host list")
    paths = []
    for host in hosts:
        path = root / f"{host}.json"
        raw = path.read_bytes()
        entry = manifest["hosts"][host]
        require(sha256(raw).hexdigest() == entry["sha256"], f"{host} digest")
        data = json.loads(raw, object_pairs_hook=unique)
        require(data["system"] == host and data.get("run_id") == manifest["run_id"] and
                data["revision"] == manifest["revision"], f"{host} provenance")
        paths.append(path)
    return replay(paths)


if __name__ == "__main__":
    try:
        results = replay(list(map(Path, sys.argv[1:]))) if sys.argv[1:] else archived(HERE)
        for system, counts in results.items():
            print(f"{system} | exact mtime before {counts['before']}/18, after {counts['after']}/18"
                  f" | matching content {counts['content']}/36"
                  f" | patched wire to disk {counts['wire_matches']}/18"
                  f" | picker differences {counts['picker_misses']}/12"
                  f" | capture vs patched request {counts['read_disagreements']}/6 different")
    except (ValueError, TypeError, KeyError, OSError) as error:
        sys.exit(f"Replay failed: {error}")
