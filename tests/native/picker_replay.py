"""Report every timestamp value, including misses and adjacent changes."""
from collections import Counter
from itertools import pairwise, product
import json
from pathlib import Path
import sys

ORDER = list(product(("chromium", "firefox", "webkit"), (1083827290000, 1083827290123)))


def inspect(data):
    if data["playwright"] != "1.66.1" or data["os"] != "win32":
        raise ValueError("expected the Windows Playwright 1.66.1 series")
    if [(r["name"], r["ms"]) for r in data["rows"]] != ORDER:
        raise ValueError("incomplete or reordered engine matrix")
    result = []
    for row in data["rows"]:
        t = row["ms"]
        if type(t) is not int or row["before"] != row["after"] or row["before"] != str(t * 1_000_000):
            raise ValueError("unexpected disk timestamps")
        for series in ("reads", "controls"):
            values = row[series]
            if len(values) != 256 or any(type(v) is not int for v in values):
                raise ValueError("need 256 integer reads")
            offsets = Counter(v - t for v in values)
            changes = sum(a != b for a, b in pairwise(values))
            result.append((row["name"], row["version"], t, series, dict(sorted(offsets.items())), changes))
    return result


def report(path):
    data = json.loads(path.read_bytes())
    print(data["os"], data["release"], data["arch"], "| offsets in ms | adjacent changes")
    for row in inspect(data):
        print(*row)


if __name__ == "__main__":
    sources = [Path(__file__).with_name(f"picker-{label}.json") for label in ("local", "hosted")]
    for filename in sys.argv[1:] or sources:
        report(Path(filename))
