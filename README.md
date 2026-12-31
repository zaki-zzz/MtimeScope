# MtimeScope

**Compare file modification times with the dates stored in photos, PDFs and archives.**

**[Compare four sample files](https://zaki-zzz.github.io/MtimeScope/?en)** · [简体中文](README.zh-CN.md) · [Design notes](DESIGN.md)

The four built-in examples include a JPEG whose timestamps differ by **225.2 days**. Select **Faults** to isolate it. Clear the examples before adding your own files. Processing stays in your browser.

[![File and embedded times for the synthetic JPEG, with the gap marked below](preview.png)](https://zaki-zzz.github.io/MtimeScope/?en)

Related protocol work · [LocalSend #3991](https://github.com/localsend/localsend/pull/3991) · [Replay the native file time tests](tests/README.md)

**Can the same file report two different times?** On two Windows systems a single file object in Playwright WebKit returned timestamps one second apart. [Inspect the blank-page experiment](tests/native/PICKER.md) or run `python -IB tests/native/picker_replay.py` offline.

---

## What It Detects Offline

| Timestamp Layer | Binary Headers Parsed Locally (`Uint8Array` / Python `stdlib`) | Exposed Failure Modes |
|---|---|---|
| **01 Outer FS / Transport** | Browser `File.lastModified` (`ms`), Python `os.stat().st_mtime_ns` (`ns`), LocalSend v2 `metadata.modified` (`RFC3339`) | `CLOBBERED_MTIME` when web upload/download resets `mtime` to "now" |
| **02 Archive Headers** | **ZIP** MS-DOS Central Directory (`2s` local) vs `0x5455` Extended UTC Timestamp (`1s`) vs `0x000a` NTFS `FILETIME` (`100ns`); **TAR** octal `USTAR` vs sub-second `PAX` | `DOS_2S_ROUNDING` (`±1–2s` odd-second quantization) & `TZ_SKEW` (local-time archive without `0x5455` UTC tag) |
| **03 Embedded Media & Docs** | **JPEG** `APP1` TIFF `ExifIFD` (`DateTimeOriginal`, `DateTimeDigitized`, `ModifyDate`, `OffsetTimeOriginal`); **PNG** `tIME` & `eXIf`; **PDF** `/CreationDate` & `/ModDate` | Multi-month gap between camera/document creation and outer file timestamp |
| **04 Self-Verifying Receipt** | Standalone single-file `.html` dossier with `default-src 'none'` CSP and embedded WebCrypto SHA-256 self-verification badge | Remains offline-verifiable years after any hosting server disappears |

---

## Quick Start

### 1. Zero-Install Browser Workbench
Open [`index.html`](index.html) directly from disk (`file:///...`) or visit **[zaki-zzz.github.io/MtimeScope](https://zaki-zzz.github.io/MtimeScope/?en)**:
- Click **Reset to sample** to inspect a synthesized 4-artifact incident bundle (unpatched JPEG web upload, PR `#3991`-preserved PNG, DOS-rounded PDF, and UTC+8 vs `0x5455` ZIP).
- Switch to **LocalSend v2** to validate `/api/localsend/v2/prepare-upload` JSON payloads before or during integration testing.
- Click **Export HTML** to package findings and SHA-256 digests into one offline HTML file.

### 2. Python 3 Standard-Library CLI (`mtimescope.py`)
Requires only Python 3.11+ (zero `pip` packages):

```bash
# Audit a local directory, photo batch, or .zip/.tar archive with nanosecond st_mtime_ns precision
python mtimescope.py audit ./incoming-drop

# Compare source vs. transferred folder: verify SHA-256 byte identity AND mtime preservation
python mtimescope.py compare ./source-folder ./received-folder

# Validate a LocalSend Protocol v2 prepare-upload metadata payload
python mtimescope.py localsend-v2 ./prepare-upload.json
```

---

## Verification & Evidentiary Boundaries

```bash
python -B design_gate.py
python -B -m unittest discover -v
node --test mtime_core_checks.cjs
node browser_smoke.cjs
```

- **Technical scope**: Timestamp discrepancies indicate metadata stripping, timezone serialization without UTC tags, or clock skew — they are technical signals requiring contextual verification, not standalone proof of tampering.
- **License**: [MIT](LICENSE)
