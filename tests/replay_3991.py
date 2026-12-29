"""Check both LocalSend v2 request metadata and the recorded NTFS results offline."""
from collections import Counter
from hashlib import sha256
from itertools import product
import json
from pathlib import Path
import sys

HERE = Path(__file__).resolve().parent
if __name__ == "__main__":
    sys.path.insert(0, str(HERE.parent))
from mtimescope import validate_localsend_v2

FIXTURES = {
    "dated.txt": (b"file test\n", 1083827290000, "2004-05-06T07:08:10.000Z"),
    "time.bin": (b"A", 1083827290123, "2004-05-06T07:08:10.123Z"),
    "epoch.bin": (b"B", 0, "1970-01-01T00:00:00.000Z"),
}
PAGES = {
    "before": "2fd16e58e48c2752699d526e7fdfb501fcfb5989aa9e4062636d5ed6bd045285",
    "after": "e23497e917d00b4fa9feeb8c46e5631cf9b299ccea8db06d7241a53cc8c3778d",
}


def verify(rows):
    cells = set(product(PAGES, ("chrome", "msedge"), ("Asia/Hong_Kong", "America/New_York"), (1, 2)))
    totals = {arm: Counter() for arm in PAGES}
    for row in rows:
        arm = row["arm"]
        key = (arm, row["channel"], row["timezone"], row["request"])
        if key not in cells or row["pageSha256"] != PAGES[arm]:
            raise ValueError(f"Duplicate or unexpected request {key}")
        cells.remove(key)
        report = validate_localsend_v2({"files": row["files"]})
        expected = ["dated.txt"] if row["request"] == 1 else ["time.bin", "epoch.bin"]
        if (row["http"] != [200] * (1 + len(expected)) or
                set(row["files"]) != {str(i) for i in range(len(expected))} or
                set(row["observations"]) != set(expected)):
            raise ValueError(f"Unexpected file set or status {key}")
        totals[arm]["valid"] += report["preservedCount"]
        for i, name in enumerate(expected):
            content, original, iso = FIXTURES[name]
            file = row["files"][str(i)]
            obs = row["observations"][name]
            stamp = file.get("metadata", {}).get("modified")
            if (file["fileName"] != name or file["id"] != str(i) or
                    obs["inputMs"] != original or obs["nativeModified"] != stamp or
                    stamp != (iso if arm == "after" else None)):
                raise ValueError(f"Unexpected metadata for {key} {name}")
            if (len(content) != file["size"] or obs["diskBytes"] != len(content) or
                    obs["diskSha256"] != sha256(content).hexdigest()):
                raise ValueError(f"Content mismatch for {key} {name}")
            # Nanosecond values use decimal strings in the fixture to avoid JS rounding.
            saved = int(obs["diskMtimeNs"])
            if arm == "before" and not (int(row["startNs"]) - 2_000_000_000 <= saved
                                       <= int(row["endNs"]) + 2_000_000_000):
                raise ValueError(f"Control time outside transfer window {key} {name}")
            totals[arm]["disk"] += int(saved == original * 1_000_000)
            totals[arm]["content"] += 1
    if cells:
        raise ValueError("Missing requests")
    for arm, counts in totals.items():
        wanted = 12 if arm == "after" else 0
        if counts != Counter(valid=wanted, disk=wanted, content=12):
            raise ValueError(f"Unexpected {arm} results {dict(counts)}")
    return totals


if __name__ == "__main__":
    rows = json.loads((HERE / "localsend-3991.json").read_bytes())
    print("Stored Windows/NTFS loopback results | 2 browsers x 2 emulated zones x 3 files")
    for arm, counts in verify(rows).items():
        print(f"{arm:6} | valid wire mtime {counts['valid']}/12 | disk mtime {counts['disk']}/12"
              f" | matching content {counts['content']}/12")
