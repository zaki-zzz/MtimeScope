"""Local-first forensic timestamp & LocalSend Protocol v2 metadata auditor (Python stdlib)."""
from __future__ import annotations

import argparse
from calendar import monthrange
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import re
import socket
import struct
import sys
import tarfile
import zipfile

PDF_DATE_RE = re.compile(
    r"/\b(CreationDate|ModDate)\s*\(D:(\d{4})(\d{2})?(\d{2})?(\d{2})?(\d{2})?(\d{2})?(?:([Z+-])(\d{2})'?(\d{2})'?)?\)"
)
EXIF_DATE_RE = re.compile(r"^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})$")


def iso_utc(ms: float) -> str:
    return datetime.fromtimestamp(ms / 1000.0, tz=timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def format_delta(ms: float) -> str:
    sign = "+" if ms >= 0 else "-"
    a = abs(ms)
    if a < 1000:
        return f"{sign}{int(round(a))} ms"
    if a < 60000:
        return f"{sign}{a / 1000:.2f} s"
    if a < 3600000:
        return f"{sign}{a / 60000:.1f} min"
    if a < 86400000:
        return f"{sign}{a / 3600000:.2f} h"
    return f"{sign}{a / 86400000:.1f} d"


def parse_png_stamps(raw: bytes) -> list[dict]:
    out: list[dict] = []
    if len(raw) < 24 or raw[:8] != b"\x89PNG\r\n\x1a\n":
        return out
    pos = 8
    while pos + 12 <= len(raw):
        length = struct.unpack(">I", raw[pos:pos + 4])[0]
        ctype = raw[pos + 4:pos + 8]
        if pos + 12 + length > len(raw):
            break
        if ctype == b"tIME" and length == 7:
            y, mo, d, h, mi, s = struct.unpack(">HBBBBB", raw[pos + 8:pos + 15])
            dt = datetime(y, mo, d, h, mi, s, tzinfo=timezone.utc)
            ms = dt.timestamp() * 1000.0
            out.append({"lane": "embedded", "source": "PNG:tIME", "ms": ms, "iso": iso_utc(ms), "precision": "1s"})
        if ctype == b"IEND":
            break
        pos += 12 + length
    return out


def parse_pdf_stamps(raw: bytes) -> list[dict]:
    out: list[dict] = []
    if not raw.startswith(b"%PDF-"):
        return out
    sample = raw if len(raw) <= 98304 else (raw[:49152] + b"\n" + raw[-49152:])
    text = sample.decode("latin1", errors="ignore")
    seen: set[tuple[str, int]] = set()
    for m in PDF_DATE_RE.finditer(text):
        field = m.group(1)
        y = int(m.group(2))
        mo = int(m.group(3) or 1)
        d = int(m.group(4) or 1)
        h = int(m.group(5) or 0)
        mi = int(m.group(6) or 0)
        s = int(m.group(7) or 0)
        dt = datetime(y, mo, d, h, mi, s, tzinfo=timezone.utc)
        ms = dt.timestamp() * 1000.0
        tz_sign = m.group(8)
        if tz_sign in ("+", "-"):
            off_min = int(m.group(9) or 0) * 60 + int(m.group(10) or 0)
            ms += (-1 if tz_sign == "+" else 1) * off_min * 60000.0
        key = (field, int(ms))
        if key not in seen:
            seen.add(key)
            out.append({"lane": "embedded", "source": f"PDF:{field}", "ms": ms, "iso": iso_utc(ms), "precision": "1s"})
    return out


def parse_jpeg_exif(raw: bytes) -> list[dict]:
    out: list[dict] = []
    if len(raw) < 14 or raw[:2] != b"\xff\xd8":
        return out
    pos = 2
    while pos + 4 <= len(raw) and raw[pos] == 0xFF:
        marker = raw[pos + 1]
        if marker in (0xDA, 0xD9):
            break
        seg_len = struct.unpack(">H", raw[pos + 2:pos + 4])[0]
        if seg_len < 2 or pos + 2 + seg_len > len(raw):
            break
        if marker == 0xE1 and seg_len >= 14 and raw[pos + 4:pos + 10] == b"Exif\x00\x00":
            _parse_tiff(raw[pos + 10:pos + 2 + seg_len], out)
        pos += 2 + seg_len
    return out


def _parse_tiff(tiff: bytes, out: list[dict]) -> None:
    if len(tiff) < 8 or tiff[:2] not in (b"II", b"MM"):
        return
    end = "<" if tiff[:2] == b"II" else ">"
    if struct.unpack(end + "H", tiff[2:4])[0] != 42:
        return
    ifd0 = struct.unpack(end + "I", tiff[4:8])[0]
    strings: dict[int, str] = {}

    def walk(off: int, depth: int) -> None:
        if depth > 3 or off + 2 > len(tiff):
            return
        cnt = struct.unpack(end + "H", tiff[off:off + 2])[0]
        for i in range(cnt):
            e = off + 2 + i * 12
            if e + 12 > len(tiff):
                break
            tag, typ, num, voff = struct.unpack(end + "HHII", tiff[e:e + 12])
            if tag == 0x8769 and typ in (4, 13):
                walk(voff, depth + 1)
            elif typ == 2 and 0 < num < 64:
                spos = e + 8 if num <= 4 else voff
                if spos + num <= len(tiff):
                    strings[tag] = tiff[spos:spos + num].split(b"\x00", 1)[0].decode("ascii", errors="ignore")

    walk(ifd0, 0)
    tz_str = strings.get(0x9011) or strings.get(0x9010)
    for tag, label in ((0x9003, "EXIF:DateTimeOriginal"), (0x9004, "EXIF:DateTimeDigitized"), (0x0132, "EXIF:ModifyDate")):
        val = strings.get(tag, "").strip()
        m = EXIF_DATE_RE.match(val)
        if not m:
            continue
        dt = datetime(*(int(g) for g in m.groups()), tzinfo=timezone.utc)
        ms = dt.timestamp() * 1000.0
        if tz_str and re.match(r"^[+-]\d{2}:\d{2}$", tz_str.strip()):
            sign = -1 if tz_str[0] == "+" else 1
            hh, mm = int(tz_str[1:3]), int(tz_str[4:6])
            ms += sign * (hh * 60 + mm) * 60000.0
        out.append({"lane": "embedded", "source": label, "ms": ms, "iso": iso_utc(ms), "precision": "1s"})


def classify_record(rec: dict, now_ms: float | None = None) -> dict:
    ref = now_ms if now_ms is not None else datetime.now(timezone.utc).timestamp() * 1000.0
    anomalies: list[dict] = []
    fs_stamps = [s for s in rec["stamps"] if s["lane"] == "fs"]
    inner = [s for s in rec["stamps"] if s["lane"] in ("embedded", "archive")]
    for s in rec["stamps"]:
        if s["ms"] > ref + 300000:
            anomalies.append({"code": "FUTURE_STAMP", "severity": "fault", "deltaMs": s["ms"] - ref,
                              "summary": f"{s['source']} lies in the future ({format_delta(s['ms'] - ref)})"})
        elif s["ms"] <= 315532800000:
            anomalies.append({"code": "EPOCH_ZERO", "severity": "fault", "deltaMs": s["ms"],
                              "summary": f"{s['source']} reset to epoch floor ({s['iso'][:10]})"})
    if fs_stamps and inner:
        canonical = next((s for s in inner if any(k in s["source"] for k in ("UT-0x5455", "PAX", "PDF:ModDate", "DateTimeOriginal", "CreationDate", "tIME"))), inner[0])
        delta = fs_stamps[0]["ms"] - canonical["ms"]
        ad = abs(delta)
        if ad > 60000:
            if delta > 3600000:
                anomalies.append({"code": "CLOBBERED_MTIME", "severity": "fault", "deltaMs": delta,
                                  "summary": f"Outer mtime is {format_delta(delta)} newer than {canonical['source']}"})
            else:
                anomalies.append({"code": "STAMP_DRIFT", "severity": "warn", "deltaMs": delta,
                                  "summary": f"Outer mtime differs from {canonical['source']} by {format_delta(delta)}"})
        elif 0 < ad <= 2000:
            anomalies.append({"code": "DOS_2S_ROUNDING", "severity": "warn", "deltaMs": delta,
                              "summary": f"Sub-2s quantization drift ({format_delta(delta)})"})
    rec["anomalies"] = anomalies
    rec["status"] = "FAULT" if any(a["severity"] == "fault" for a in anomalies) else ("WARN" if anomalies else "PRESERVED")
    ms_vals = [s["ms"] for s in rec["stamps"]]
    rec["minMs"] = min(ms_vals) if ms_vals else ref
    rec["maxMs"] = max(ms_vals) if ms_vals else ref
    rec["spanMs"] = rec["maxMs"] - rec["minMs"]
    return rec


def audit_path(path: Path, now_ms: float | None = None) -> list[dict]:
    records: list[dict] = []
    targets = sorted(p for p in path.rglob("*") if p.is_file()) if path.is_dir() else [path]
    for fpath in targets:
        st = fpath.stat()
        fs_ms = st.st_mtime_ns / 1_000_000.0
        raw = fpath.read_bytes()
        digest = hashlib.sha256(raw).hexdigest()
        rel = str(fpath.relative_to(path)) if path.is_dir() else fpath.name

        if zipfile.is_zipfile(fpath):
            with zipfile.ZipFile(fpath, "r") as zf:
                for zi in zf.infolist():
                    if zi.is_dir():
                        continue
                    dt = datetime(*zi.date_time, tzinfo=timezone.utc)
                    dos_ms = dt.timestamp() * 1000.0
                    stamps = [
                        {"lane": "fs", "source": "Container:FS-mtime", "ms": fs_ms, "iso": iso_utc(fs_ms), "precision": "1ns"},
                        {"lane": "archive", "source": "ZIP:DOS-Header", "ms": dos_ms, "iso": iso_utc(dos_ms), "precision": "2s"},
                    ]
                    extra = zi.extra
                    ep = 0
                    while ep + 4 <= len(extra):
                        tag, sz = struct.unpack("<HH", extra[ep:ep + 4])
                        if ep + 4 + sz > len(extra):
                            break
                        if tag == 0x5455 and sz >= 5 and (extra[ep + 4] & 1):
                            ut_sec = struct.unpack("<i", extra[ep + 5:ep + 9])[0]
                            stamps.append({"lane": "archive", "source": "ZIP:UT-0x5455(mtime)",
                                           "ms": ut_sec * 1000.0, "iso": iso_utc(ut_sec * 1000.0), "precision": "1s"})
                        ep += 4 + sz
                    records.append(classify_record({
                        "name": f"{rel} :: {zi.filename}",
                        "size": zi.file_size,
                        "sha256": f"zip-crc32:{zi.CRC:08x} (container:{digest[:16]})",
                        "kind": "zip-entry",
                        "stamps": stamps,
                    }, now_ms))
            continue

        if fpath.suffix.lower() == ".tar":
            try:
                with tarfile.open(fpath, "r:") as tf:
                    for ti in tf.getmembers():
                        if not ti.isfile():
                            continue
                        stamps = [
                            {"lane": "fs", "source": "Container:FS-mtime", "ms": fs_ms, "iso": iso_utc(fs_ms), "precision": "1ns"},
                            {"lane": "archive", "source": "TAR:USTAR-mtime", "ms": ti.mtime * 1000.0, "iso": iso_utc(ti.mtime * 1000.0), "precision": "1s"},
                        ]
                        records.append(classify_record({
                            "name": f"{rel} :: {ti.name}",
                            "size": ti.size,
                            "sha256": f"tar-member (container:{digest[:16]})",
                            "kind": "tar-entry",
                            "stamps": stamps,
                        }, now_ms))
                continue
            except tarfile.TarError:
                pass

        stamps = [{"lane": "fs", "source": "FS:st_mtime_ns", "ms": fs_ms, "iso": iso_utc(fs_ms), "precision": "1ns"}]
        stamps.extend(parse_jpeg_exif(raw))
        stamps.extend(parse_png_stamps(raw))
        stamps.extend(parse_pdf_stamps(raw))
        records.append(classify_record({
            "name": rel,
            "size": len(raw),
            "sha256": digest,
            "kind": fpath.suffix.lstrip(".").lower() or "binary",
            "stamps": stamps,
        }, now_ms))
    return records


def compare_trees(src: Path, dst: Path, tolerance_ms: float = 1.0) -> dict:
    """Compare SHA-256 content identity AND mtime preservation across source and transferred trees."""
    src_files = {p.relative_to(src).as_posix(): p for p in src.rglob("*") if p.is_file()} if src.is_dir() else {src.name: src}
    dst_files = {p.relative_to(dst).as_posix(): p for p in dst.rglob("*") if p.is_file()} if dst.is_dir() else {dst.name: dst}
    results = []
    preserved = 0
    clobbered = 0
    content_mismatch = 0
    missing = 0
    for rel, sp in sorted(src_files.items()):
        dp = dst_files.get(rel)
        if dp is None:
            missing += 1
            results.append({"file": rel, "state": "MISSING_IN_DEST"})
            continue
        sh = hashlib.sha256(sp.read_bytes()).hexdigest()
        dh = hashlib.sha256(dp.read_bytes()).hexdigest()
        if sh != dh:
            content_mismatch += 1
            results.append({"file": rel, "state": "CONTENT_MISMATCH", "srcSha256": sh, "dstSha256": dh})
            continue
        s_ms = sp.stat().st_mtime_ns / 1_000_000.0
        d_ms = dp.stat().st_mtime_ns / 1_000_000.0
        delta = d_ms - s_ms
        if abs(delta) <= tolerance_ms:
            preserved += 1
            results.append({"file": rel, "state": "PRESERVED", "sha256": sh, "deltaMs": round(delta, 3)})
        elif abs(delta) <= 2000.0:
            results.append({"file": rel, "state": "DOS_2S_ROUNDED", "sha256": sh, "deltaMs": round(delta, 3)})
        else:
            clobbered += 1
            results.append({"file": rel, "state": "MTIME_CLOBBERED", "sha256": sh,
                            "srcIso": iso_utc(s_ms), "dstIso": iso_utc(d_ms), "deltaMs": round(delta, 3)})
    return {
        "totalSourceFiles": len(src_files),
        "preserved": preserved,
        "clobbered": clobbered,
        "contentMismatch": content_mismatch,
        "missing": missing,
        "files": results,
    }


_V2_TIMESTAMP = re.compile(
    r"(\d{4})-(0[1-9]|1[0-2])-(\d{2})[Tt](?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d"
    r"(?:\.\d+)?(?:[Zz]|[+-](?:[01]\d|2[0-3]):[0-5]\d)",
    re.ASCII,
)


def _valid_v2_timestamp(value: object) -> bool:
    match = _V2_TIMESTAMP.fullmatch(value) if isinstance(value, str) else None
    if not match:
        return False
    # The proleptic Gregorian calendar supports year 0000, which datetime rejects.
    year, month, day = map(int, match.groups())
    return 1 <= day <= monthrange(year, month)[1]


def validate_localsend_v2(payload: dict) -> dict:
    """Count valid metadata.modified fields on the wire, independent of disk writes."""
    if not isinstance(payload, dict) or not isinstance(payload.get("files"), dict):
        raise ValueError("Missing 'files' object in LocalSend v2 prepare-upload payload.")
    files_map = payload["files"]
    issues = []
    preserved = 0
    for fid, entry in files_map.items():
        if not isinstance(entry, dict):
            raise ValueError(f"Expected file object for {fid}.")
        metadata = entry.get("metadata")
        if metadata is not None and not isinstance(metadata, dict):
            raise ValueError(f"Expected metadata object or null for {fid}.")
        fname = str(entry.get("fileName", fid))
        mod = metadata.get("modified") if metadata is not None else None
        if mod is None:
            issues.append({"id": fid, "fileName": fname, "code": "MISSING_MTIME_FIELD"})
        elif _valid_v2_timestamp(mod):
            preserved += 1
        else:
            issues.append({"id": fid, "fileName": fname, "code": "INVALID_MODIFIED_ISO", "value": str(mod)})
    info = payload.get("info")
    return {
        "protocol": "LocalSend-v2",
        "alias": info.get("alias", "unknown") if isinstance(info, dict) else "unknown",
        "fileCount": len(files_map),
        "preservedCount": preserved,
        "issues": issues,
    }


def probe_localsend_udp(port: int = 53317, timeout_s: float = 1.2) -> list[dict]:
    """Passively listen for LocalSend v2 UDP multicast/broadcast announcements on 224.0.0.167:53317."""
    peers = []
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM, socket.IPPROTO_UDP) as sock:
        sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        sock.settimeout(timeout_s)
        sock.bind(("", port))
        try:
            mreq = struct.pack("4sl", socket.inet_aton("224.0.0.167"), socket.INADDR_ANY)
            sock.setsockopt(socket.IPPROTO_IP, socket.IP_ADD_MEMBERSHIP, mreq)
        except OSError:
            pass
        try:
            while True:
                data, addr = sock.recvfrom(8192)
                obj = json.loads(data.decode("utf-8", errors="replace"))
                peers.append({"ip": addr[0], "port": addr[1], "announce": obj})
        except TimeoutError:
            pass
    return peers


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="cmd", required=True)

    p_audit = sub.add_parser("audit", help="Inspect files/archives for multi-timestamp drift")
    p_audit.add_argument("path", type=Path)
    p_audit.add_argument("--json", dest="json_out", type=Path)

    p_cmp = sub.add_parser("compare", help="Verify SHA-256 + mtime fidelity between source and transferred directory")
    p_cmp.add_argument("source", type=Path)
    p_cmp.add_argument("dest", type=Path)
    p_cmp.add_argument("--tolerance-ms", type=float, default=1.0)

    p_ls = sub.add_parser("localsend-v2", help="Validate LocalSend Protocol v2 prepare-upload JSON")
    p_ls.add_argument("payload", type=Path)

    p_probe = sub.add_parser("localsend-listen", help="Listen briefly for LocalSend v2 UDP 53317 announcements")
    p_probe.add_argument("--port", type=int, default=53317)
    p_probe.add_argument("--timeout", type=float, default=1.2)

    args = parser.parse_args(argv)
    if args.cmd == "audit":
        recs = audit_path(args.path)
        out = json.dumps({"schema": "zaki-zzz/mtimescope-receipt@1", "records": recs}, indent=2)
        if args.json_out:
            args.json_out.write_text(out, encoding="utf-8")
        else:
            print(out)
        return 0
    if args.cmd == "compare":
        res = compare_trees(args.source, args.dest, args.tolerance_ms)
        print(json.dumps(res, indent=2))
        return 0 if (res["clobbered"] == 0 and res["contentMismatch"] == 0 and res["missing"] == 0) else 2
    if args.cmd == "localsend-v2":
        data = json.loads(args.payload.read_text(encoding="utf-8"))
        res = validate_localsend_v2(data)
        print(json.dumps(res, indent=2))
        return 0 if not res["issues"] else 2
    if args.cmd == "localsend-listen":
        print(json.dumps({"peers": probe_localsend_udp(args.port, args.timeout)}, indent=2))
        return 0
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
