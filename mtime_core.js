"use strict";
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.MtimeCore = factory();
})(typeof globalThis !== "undefined" ? globalThis : this, function () {

  // Pure-JS SHA-256 fallback so file:// origins without WebCrypto still compute exact digests.
  const K = new Uint32Array([
    0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
    0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
    0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
    0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
    0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
    0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
    0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
    0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2
  ]);

  function sha256HexSync(bytes) {
    const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    const len = u8.length;
    const bitHi = Math.floor((len * 8) / 0x100000000);
    const bitLo = (len * 8) >>> 0;
    const padLen = ((len + 9 + 63) & ~63);
    const buf = new Uint8Array(padLen);
    buf.set(u8);
    buf[len] = 0x80;
    const dv = new DataView(buf.buffer);
    dv.setUint32(padLen - 8, bitHi, false);
    dv.setUint32(padLen - 4, bitLo, false);
    let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
    let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
    const w = new Uint32Array(64);
    for (let off = 0; off < padLen; off += 64) {
      for (let i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4, false);
      for (let i = 16; i < 64; i++) {
        const s0 = ((w[i - 15] >>> 7) | (w[i - 15] << 25)) ^ ((w[i - 15] >>> 18) | (w[i - 15] << 14)) ^ (w[i - 15] >>> 3);
        const s1 = ((w[i - 2] >>> 17) | (w[i - 2] << 15)) ^ ((w[i - 2] >>> 19) | (w[i - 2] << 13)) ^ (w[i - 2] >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
      }
      let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
      for (let i = 0; i < 64; i++) {
        const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
        const ch = (e & f) ^ (~e & g);
        const t1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
        const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
        const maj = (a & b) ^ (a & c) ^ (b & c);
        const t2 = (S0 + maj) >>> 0;
        h = g; g = f; f = e; e = (d + t1) >>> 0;
        d = c; c = b; b = a; a = (t1 + t2) >>> 0;
      }
      h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
      h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
    }
    return [h0, h1, h2, h3, h4, h5, h6, h7].map(x => x.toString(16).padStart(8, "0")).join("");
  }

  async function sha256Hex(bytes) {
    const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    if (globalThis.crypto && globalThis.crypto.subtle) {
      try {
        const copy = u8.byteOffset === 0 && u8.byteLength === u8.buffer.byteLength ? u8.buffer : u8.slice().buffer;
        const buf = await globalThis.crypto.subtle.digest("SHA-256", copy);
        return Array.from(new Uint8Array(buf), b => b.toString(16).padStart(2, "0")).join("");
      } catch (_) {}
    }
    return sha256HexSync(u8);
  }

  function ascii(u8, start, end) {
    let s = "";
    const lim = Math.min(u8.length, end);
    for (let i = start; i < lim; i++) {
      if (u8[i] === 0) break;
      s += String.fromCharCode(u8[i]);
    }
    return s;
  }

  function utf8(u8, start, len) {
    const slice = u8.subarray(start, Math.min(u8.length, start + len));
    if (typeof TextDecoder !== "undefined") return new TextDecoder("utf-8", {fatal: false}).decode(slice);
    return ascii(slice, 0, slice.length);
  }

  // Parse EXIF date "YYYY:MM:DD HH:MM:SS" + optional offset "+08:00"
  function parseExifDate(raw, offsetStr) {
    if (!raw) return null;
    const m = String(raw).trim().match(/^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/);
    if (!m) return null;
    const tz = offsetStr && /^[+-]\d{2}:\d{2}$/.test(offsetStr.trim()) ? offsetStr.trim() : "Z";
    const iso = `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}${tz}`;
    const ms = Date.parse(iso);
    return Number.isFinite(ms) ? {ms, iso: new Date(ms).toISOString(), rawTz: tz, localLiteral: tz === "Z"} : null;
  }

  // Parse JPEG EXIF timestamps (DateTime, DateTimeOriginal, DateTimeDigitized, OffsetTimeOriginal)
  function extractJpegStamps(u8) {
    const out = [];
    if (u8.length < 12 || u8[0] !== 0xff || u8[1] !== 0xd8) return out;
    let pos = 2;
    while (pos + 4 <= u8.length && u8[pos] === 0xff) {
      const marker = u8[pos + 1];
      if (marker === 0xda || marker === 0xd9) break;
      const segLen = (u8[pos + 2] << 8) | u8[pos + 3];
      if (segLen < 2 || pos + 2 + segLen > u8.length) break;
      if (marker === 0xe1 && segLen >= 14 && ascii(u8, pos + 4, pos + 10) === "Exif") {
        parseTiffExif(u8.subarray(pos + 10, pos + 2 + segLen), out);
      }
      pos += 2 + segLen;
    }
    return out;
  }

  function parseTiffExif(tiff, out) {
    if (tiff.length < 8) return;
    const le = tiff[0] === 0x49 && tiff[1] === 0x49;
    const be = tiff[0] === 0x4d && tiff[1] === 0x4d;
    if (!le && !be) return;
    const dv = new DataView(tiff.buffer, tiff.byteOffset, tiff.byteLength);
    if (dv.getUint16(2, le) !== 42) return;
    const ifd0 = dv.getUint32(4, le);
    const strings = {};
    function readIfd(offset, depth) {
      if (depth > 3 || offset + 2 > tiff.length) return;
      const count = dv.getUint16(offset, le);
      for (let i = 0; i < count; i++) {
        const entry = offset + 2 + i * 12;
        if (entry + 12 > tiff.length) break;
        const tag = dv.getUint16(entry, le);
        const type = dv.getUint16(entry + 2, le);
        const num = dv.getUint32(entry + 4, le);
        const valOff = dv.getUint32(entry + 8, le);
        if (tag === 0x8769 && (type === 4 || type === 13)) {
          readIfd(valOff, depth + 1);
        } else if (type === 2 && num > 0 && num < 64) {
          const strPos = num <= 4 ? entry + 8 : valOff;
          if (strPos + num <= tiff.length) strings[tag] = ascii(tiff, strPos, strPos + num);
        }
      }
    }
    readIfd(ifd0, 0);
    const tzOrig = strings[0x9011] || strings[0x9010] || null;
    const pairs = [
      [0x9003, "EXIF:DateTimeOriginal", tzOrig],
      [0x9004, "EXIF:DateTimeDigitized", strings[0x9012] || tzOrig],
      [0x0132, "EXIF:ModifyDate", strings[0x9010] || tzOrig]
    ];
    for (const [tag, source, tz] of pairs) {
      const parsed = parseExifDate(strings[tag], tz);
      if (parsed) {
        out.push({
          lane: "embedded",
          source,
          ms: parsed.ms,
          iso: parsed.iso,
          precision: "1s",
          note: parsed.localLiteral ? "No OffsetTime tag (treated as UTC literal)" : `Offset ${parsed.rawTz}`
        });
      }
    }
  }

  // Parse PNG tIME (chunk 0x74494d45) and eXIf (chunk 0x65584966)
  function extractPngStamps(u8) {
    const out = [];
    const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    if (u8.length < 24 || !sig.every((b, i) => u8[i] === b)) return out;
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    let pos = 8;
    while (pos + 12 <= u8.length) {
      const len = dv.getUint32(pos, false);
      const type = ascii(u8, pos + 4, pos + 8);
      if (len > u8.length || pos + 12 + len > u8.length) break;
      if (type === "tIME" && len === 7) {
        const y = dv.getUint16(pos + 8, false);
        const mo = u8[pos + 10], d = u8[pos + 11], h = u8[pos + 12], mi = u8[pos + 13], s = u8[pos + 14];
        const ms = Date.UTC(y, mo - 1, d, h, mi, s);
        if (Number.isFinite(ms)) {
          out.push({lane: "embedded", source: "PNG:tIME", ms, iso: new Date(ms).toISOString(), precision: "1s", note: "PNG UTC chunk"});
        }
      } else if (type === "eXIf" && len >= 8) {
        parseTiffExif(u8.subarray(pos + 8, pos + 8 + len), out);
      }
      if (type === "IEND") break;
      pos += 12 + len;
    }
    return out;
  }

  // Parse PDF /CreationDate and /ModDate: (D:YYYYMMDDHHmmSS+HH'mm')
  function parsePdfDate(raw) {
    const m = raw.match(/D:(\d{4})(\d{2})?(\d{2})?(\d{2})?(\d{2})?(\d{2})?(?:([Z+-])(\d{2})'?(\d{2})'?)?/);
    if (!m) return null;
    const y = +m[1], mo = +(m[2] || 1), d = +(m[3] || 1), h = +(m[4] || 0), mi = +(m[5] || 0), s = +(m[6] || 0);
    let ms = Date.UTC(y, mo - 1, d, h, mi, s);
    if (m[7] === "+" || m[7] === "-") {
      const offMin = (+(m[8] || 0)) * 60 + (+(m[9] || 0));
      ms += (m[7] === "+" ? -1 : 1) * offMin * 60000;
    }
    return Number.isFinite(ms) ? ms : null;
  }

  function extractPdfStamps(u8) {
    const out = [];
    if (u8.length < 16 || ascii(u8, 0, 5) !== "%PDF-") return out;
    // Scan head (first 48 KiB) and tail (last 48 KiB) where Info dicts live
    const chunks = u8.length <= 98304
      ? [asciiLatin1(u8, 0, u8.length)]
      : [asciiLatin1(u8, 0, 49152), asciiLatin1(u8, u8.length - 49152, u8.length)];
    const seen = new Set();
    for (const text of chunks) {
      const re = /\/(CreationDate|ModDate)\s*\(([^)]{6,40})\)/g;
      let m;
      while ((m = re.exec(text)) !== null) {
        const ms = parsePdfDate(m[2]);
        const key = m[1] + ":" + ms;
        if (ms !== null && !seen.has(key)) {
          seen.add(key);
          out.push({
            lane: "embedded",
            source: "PDF:" + m[1],
            ms,
            iso: new Date(ms).toISOString(),
            precision: "1s",
            note: m[2]
          });
        }
      }
    }
    return out;
  }

  function asciiLatin1(u8, start, end) {
    let s = "";
    for (let i = start; i < end; i++) s += String.fromCharCode(u8[i]);
    return s;
  }

  // Parse ZIP Central Directory timestamps: DOS 2s vs 0x5455 Extended Timestamp vs 0x000a NTFS FILETIME
  function extractZipEntries(u8) {
    if (u8.length < 22) return null;
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    if (dv.getUint32(0, true) !== 0x04034b50 && dv.getUint32(0, true) !== 0x06054b50) return null;
    let eocd = -1;
    const minPos = Math.max(0, u8.length - 65558);
    for (let i = u8.length - 22; i >= minPos; i--) {
      if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) return null;
    const total = dv.getUint16(eocd + 10, true);
    const cdSize = dv.getUint32(eocd + 12, true);
    const cdOff = dv.getUint32(eocd + 16, true);
    if (cdOff + cdSize > u8.length) return null;
    const entries = [];
    let pos = cdOff;
    for (let idx = 0; idx < total && idx < 400 && pos + 46 <= u8.length; idx++) {
      if (dv.getUint32(pos, true) !== 0x02014b50) break;
      const dosTime = dv.getUint16(pos + 12, true);
      const dosDate = dv.getUint16(pos + 14, true);
      const crc32 = dv.getUint32(pos + 16, true) >>> 0;
      const uncompSize = dv.getUint32(pos + 24, true);
      const nameLen = dv.getUint16(pos + 28, true);
      const extraLen = dv.getUint16(pos + 30, true);
      const commentLen = dv.getUint16(pos + 32, true);
      if (pos + 46 + nameLen + extraLen + commentLen > u8.length) break;
      const entryName = utf8(u8, pos + 46, nameLen);
      const stamps = [];
      // DOS timestamp (local literal treated in UTC baseline to measure 2s quantization & TZ offset)
      const dy = ((dosDate >> 9) & 0x7f) + 1980;
      const dmo = (dosDate >> 5) & 0x0f;
      const dd = dosDate & 0x1f;
      const dh = (dosTime >> 11) & 0x1f;
      const dmi = (dosTime >> 5) & 0x3f;
      const ds = (dosTime & 0x1f) * 2;
      const dosMs = Date.UTC(dy, Math.max(0, dmo - 1), Math.max(1, dd), dh, dmi, ds);
      stamps.push({
        lane: "archive",
        source: "ZIP:DOS-Header",
        ms: dosMs,
        iso: new Date(dosMs).toISOString(),
        precision: "2s",
        note: "MS-DOS 2-second quantized local field"
      });
      // Parse Extra Fields (0x5455 Extended Timestamp, 0x000a NTFS, 0x7875 Info-ZIP Unix)
      let ep = pos + 46 + nameLen;
      const eEnd = ep + extraLen;
      while (ep + 4 <= eEnd) {
        const tag = dv.getUint16(ep, true);
        const sz = dv.getUint16(ep + 2, true);
        if (ep + 4 + sz > eEnd) break;
        if (tag === 0x5455 && sz >= 5) {
          const flags = u8[ep + 4];
          if ((flags & 1) && sz >= 5) {
            const utSec = dv.getInt32(ep + 5, true);
            const utMs = utSec * 1000;
            stamps.push({
              lane: "archive",
              source: "ZIP:UT-0x5455(mtime)",
              ms: utMs,
              iso: new Date(utMs).toISOString(),
              precision: "1s",
              note: "UTC Extended Timestamp"
            });
          }
        } else if (tag === 0x000a && sz >= 32) {
          // NTFS attribute tag 0x0001 holds 3 x 64-bit FILETIME (100ns ticks since 1601-01-01)
          const attrTag = dv.getUint16(ep + 8, true);
          const attrSz = dv.getUint16(ep + 10, true);
          if (attrTag === 0x0001 && attrSz >= 24) {
            const lo = dv.getUint32(ep + 12, true);
            const hi = dv.getUint32(ep + 16, true);
            const ticks = hi * 4294967296 + lo;
            const ntfsMs = Math.round((ticks - 116444736000000000) / 10000);
            if (ntfsMs > 0 && ntfsMs < 4102444800000) {
              stamps.push({
                lane: "archive",
                source: "ZIP:NTFS-0x000a(mtime)",
                ms: ntfsMs,
                iso: new Date(ntfsMs).toISOString(),
                precision: "100ns",
                note: "NTFS 64-bit FILETIME"
              });
            }
          }
        }
        ep += 4 + sz;
      }
      if (!entryName.endsWith("/")) {
        entries.push({entryName, size: uncompSize, crc32: crc32.toString(16).padStart(8, "0"), stamps});
      }
      pos += 46 + nameLen + extraLen + commentLen;
    }
    return entries;
  }

  // Parse POSIX USTAR / PAX TAR headers
  function extractTarEntries(u8) {
    if (u8.length < 512 || (ascii(u8, 257, 262) !== "ustar" && u8[156] !== 0x78)) return null;
    const entries = [];
    let pos = 0;
    let paxMtime = null;
    while (pos + 512 <= u8.length && entries.length < 400) {
      if (u8[pos] === 0) break;
      const name = ascii(u8, pos, pos + 100);
      const sizeOct = ascii(u8, pos + 124, pos + 136).trim();
      const mtimeOct = ascii(u8, pos + 136, pos + 148).trim();
      const typeFlag = u8[pos + 156];
      const size = parseInt(sizeOct || "0", 8);
      if (!Number.isFinite(size) || size < 0) break;
      const dataStart = pos + 512;
      const blocks = Math.ceil(size / 512);
      if (typeFlag === 0x78 && dataStart + size <= u8.length) {
        // PAX extended header: "<len> key=value\n"
        const paxText = utf8(u8, dataStart, size);
        const m = paxText.match(/\bmtime=([0-9]+(?:\.[0-9]+)?)/);
        if (m) paxMtime = Math.round(parseFloat(m[1]) * 1000);
      } else if (typeFlag === 0 || typeFlag === 0x30) {
        const stamps = [];
        const sec = parseInt(mtimeOct || "0", 8);
        if (Number.isFinite(sec)) {
          stamps.push({
            lane: "archive",
            source: "TAR:USTAR-mtime",
            ms: sec * 1000,
            iso: new Date(sec * 1000).toISOString(),
            precision: "1s",
            note: "Octal header seconds"
          });
        }
        if (paxMtime !== null) {
          stamps.push({
            lane: "archive",
            source: "TAR:PAX-mtime",
            ms: paxMtime,
            iso: new Date(paxMtime).toISOString(),
            precision: "sub-ms",
            note: "PAX sub-second extended header"
          });
          paxMtime = null;
        }
        entries.push({entryName: name, size, stamps});
      }
      pos = dataStart + blocks * 512;
    }
    return entries.length ? entries : null;
  }

  // Classify forensic timestamp anomalies for a single artifact record
  function classifyRecord(rec, nowMs) {
    const refNow = nowMs || Date.now();
    const anomalies = [];
    const fsStamps = rec.stamps.filter(s => s.lane === "fs");
    const innerStamps = rec.stamps.filter(s => (s.lane === "embedded" || s.lane === "archive") && !/accessed/i.test(s.source));
    const fsMs = fsStamps.length ? fsStamps[0].ms : null;

    for (const s of rec.stamps) {
      if (s.ms > refNow + 300000) {
        anomalies.push({
          code: "FUTURE_STAMP",
          severity: "fault",
          deltaMs: s.ms - refNow,
          summary: `${s.source} lies in the future (+${formatDelta(s.ms - refNow)})`
        });
      } else if (rec.kind !== "localsend-v2" && s.ms <= 315532800000) {
        // <= 1980-01-01 (epoch 0 or DOS epoch floor)
        anomalies.push({
          code: "EPOCH_ZERO",
          severity: "fault",
          deltaMs: s.ms,
          summary: `${s.source} reset to epoch floor (${s.iso.slice(0, 10)})`
        });
      }
    }

    if (fsMs !== null && innerStamps.length) {
      // Find canonical modification/origin timestamp in explicit priority order
      const PRIORITY = [/UT-0x5455/, /NTFS/, /PAX/, /PDF:ModDate/, /EXIF:ModifyDate/, /DateTimeOriginal/, /CreationDate/, /tIME/];
      let canonical = null;
      for (const pat of PRIORITY) {
        canonical = innerStamps.find(s => pat.test(s.source));
        if (canonical) break;
      }
      if (!canonical) canonical = innerStamps[0];
      const delta = fsMs - canonical.ms;
      const absDelta = Math.abs(delta);
      if (absDelta > 60000) {
        // Check exact timezone hour multiple (e.g. DOS local time vs UTC) vs clobbered upload/download mtime
        const remHour = absDelta % 3600000;
        const isDosOnly = canonical.source === "ZIP:DOS-Header" && absDelta <= 14 * 3600000 && (remHour <= 2000 || remHour >= 3598000);
        if (isDosOnly) {
          anomalies.push({
            code: "TZ_SKEW",
            severity: "warn",
            deltaMs: delta,
            summary: `DOS local timestamp differs from UTC by ${formatDelta(delta)} (no 0x5455 UTC tag)`
          });
        } else if (delta > 3600000) {
          anomalies.push({
            code: "CLOBBERED_MTIME",
            severity: "fault",
            deltaMs: delta,
            summary: `Outer mtime is ${formatDelta(delta)} newer than ${canonical.source} (typical unpreserved web upload/download)`
          });
        } else {
          anomalies.push({
            code: "STAMP_DRIFT",
            severity: "warn",
            deltaMs: delta,
            summary: `Outer mtime differs from ${canonical.source} by ${formatDelta(delta)}`
          });
        }
      } else if (absDelta > 0 && absDelta <= 2000) {
        anomalies.push({
          code: "DOS_2S_ROUNDING",
          severity: "warn",
          deltaMs: delta,
          summary: `Sub-2-second quantization drift (${delta > 0 ? "+" : ""}${delta} ms vs ${canonical.source})`
        });
      }
    }

    // Check internal ZIP DOS vs ZIP UT-0x5455 timezone / 2s drift
    const zipDos = rec.stamps.find(s => s.source === "ZIP:DOS-Header");
    const zipUt = rec.stamps.find(s => s.source === "ZIP:UT-0x5455(mtime)" || s.source === "ZIP:NTFS-0x000a(mtime)");
    if (zipDos && zipUt) {
      const d = zipDos.ms - zipUt.ms;
      const absD = Math.abs(d);
      if (absD > 0 && absD <= 2000 && !anomalies.some(a => a.code === "DOS_2S_ROUNDING")) {
        anomalies.push({
          code: "DOS_2S_ROUNDING",
          severity: "warn",
          deltaMs: d,
          summary: `DOS header rounded by ${d > 0 ? "+" : ""}${d} ms relative to ${zipUt.source}`
        });
      } else if (absD >= 1800000 && !anomalies.some(a => a.code === "TZ_SKEW")) {
        anomalies.push({
          code: "TZ_SKEW",
          severity: "warn",
          deltaMs: d,
          summary: `DOS local header shifted ${formatDelta(d)} vs UTC ${zipUt.source}`
        });
      }
    }

    rec.anomalies = anomalies;
    rec.status = anomalies.some(a => a.severity === "fault")
      ? "FAULT"
      : anomalies.length
        ? "WARN"
        : "PRESERVED";
    const allMs = rec.stamps.map(s => s.ms);
    rec.minMs = allMs.length ? Math.min(...allMs) : refNow;
    rec.maxMs = allMs.length ? Math.max(...allMs) : refNow;
    rec.spanMs = rec.maxMs - rec.minMs;
    return rec;
  }

  function formatDelta(ms) {
    const sign = ms >= 0 ? "+" : "-";
    const abs = Math.abs(ms);
    if (abs < 1000) return `${sign}${abs} ms`;
    if (abs < 60000) return `${sign}${(abs / 1000).toFixed(2)} s`;
    if (abs < 3600000) return `${sign}${(abs / 60000).toFixed(1)} min`;
    if (abs < 86400000) return `${sign}${(abs / 3600000).toFixed(2)} h`;
    return `${sign}${(abs / 86400000).toFixed(1)} d`;
  }

  async function inspectBytes(name, bytes, fsLastModifiedMs, nowMs) {
    const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    const digest = await sha256Hex(u8);
    const stamps = [];
    if (Number.isFinite(fsLastModifiedMs)) {
      stamps.push({
        lane: "fs",
        source: "FS:lastModified",
        ms: fsLastModifiedMs,
        iso: new Date(fsLastModifiedMs).toISOString(),
        precision: fsLastModifiedMs % 1000 === 0 ? "1s" : "1ms",
        note: "Outer filesystem / File.lastModified"
      });
    }
    for (const s of extractJpegStamps(u8)) stamps.push(s);
    for (const s of extractPngStamps(u8)) stamps.push(s);
    for (const s of extractPdfStamps(u8)) stamps.push(s);

    const records = [];
    const zipEntries = extractZipEntries(u8);
    const tarEntries = !zipEntries ? extractTarEntries(u8) : null;

    if (zipEntries && zipEntries.length) {
      for (const entry of zipEntries) {
        const entryStamps = [];
        if (Number.isFinite(fsLastModifiedMs)) {
          entryStamps.push({
            lane: "fs",
            source: "Container:FS-mtime",
            ms: fsLastModifiedMs,
            iso: new Date(fsLastModifiedMs).toISOString(),
            precision: "1ms",
            note: `Outer archive (${name})`
          });
        }
        entryStamps.push(...entry.stamps);
        records.push(classifyRecord({
          name: `${name} :: ${entry.entryName}`,
          size: entry.size,
          sha256: `zip-crc32:${entry.crc32} (container:${digest.slice(0, 16)})`,
          kind: "zip-entry",
          stamps: entryStamps
        }, nowMs));
      }
      return records;
    }

    if (tarEntries && tarEntries.length) {
      for (const entry of tarEntries) {
        const entryStamps = [];
        if (Number.isFinite(fsLastModifiedMs)) {
          entryStamps.push({
            lane: "fs",
            source: "Container:FS-mtime",
            ms: fsLastModifiedMs,
            iso: new Date(fsLastModifiedMs).toISOString(),
            precision: "1ms",
            note: `Outer archive (${name})`
          });
        }
        entryStamps.push(...entry.stamps);
        records.push(classifyRecord({
          name: `${name} :: ${entry.entryName}`,
          size: entry.size,
          sha256: `tar-member (container:${digest.slice(0, 16)})`,
          kind: "tar-entry",
          stamps: entryStamps
        }, nowMs));
      }
      return records;
    }

    records.push(classifyRecord({
      name,
      size: u8.length,
      sha256: digest,
      kind: detectKind(name, u8),
      stamps
    }, nowMs));
    return records;
  }

  function detectKind(name, u8) {
    if (u8.length >= 4 && u8[0] === 0xff && u8[1] === 0xd8) return "jpeg";
    if (u8.length >= 8 && u8[0] === 0x89 && u8[1] === 0x50) return "png";
    if (u8.length >= 5 && ascii(u8, 0, 5) === "%PDF-") return "pdf";
    const ext = (name.split(".").pop() || "").toLowerCase();
    return ext || "binary";
  }

  // Date.parse accepts local times and normalizes some invalid dates. Wire timestamps
  // must describe an instant. Validate the calendar before converting to milliseconds.
  function parseProtocolTime(value) {
    if (typeof value !== "string") return null;
    const parts = /^(\d{4})-(\d{2})-(\d{2})[Tt]([01]\d|2[0-3]):([0-5]\d):([0-5]\d)(?:\.(\d+))?([Zz]|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.exec(value);
    if (!parts || parts[0] !== value) return null;
    const [, yy, mm, dd, hour, minute, second, fraction = "", zone] = parts;
    const wall = new Date(0);
    wall.setUTCFullYear(+yy, +mm - 1, +dd);
    if (wall.getUTCMonth() !== +mm - 1 || wall.getUTCDate() !== +dd) return null;
    wall.setUTCHours(+hour, +minute, +second, +fraction.slice(0, 3).padEnd(3, "0"));
    const offset = zone.length === 1 ? 0 :
      (zone[0] === "-" ? -1 : 1) * (+zone.slice(1, 3) * 60 + +zone.slice(4));
    return wall.getTime() - offset * 60000;
  }

  // LocalSend v2, section 4.1. A prepare request is evidence of what was sent.
  // Only a separate observation of the destination can establish the disk mtime.
  function validateLocalSendV2(payload, nowMs) {
    const obj = typeof payload === "string" ? JSON.parse(payload) : payload;
    const dictionary = v => v && typeof v === "object" && !Array.isArray(v);
    if (!dictionary(obj?.files)) throw new Error("Expected a LocalSend v2 files object.");
    const issues = [];
    const records = [];
    let preservedCount = 0;
    for (const [id, file] of Object.entries(obj.files)) {
      if (!dictionary(file) || (file.metadata != null && !dictionary(file.metadata))) {
        throw new Error("Invalid file or metadata object.");
      }
      const fileName = String(file.fileName || id);
      const stamps = [];
      const meta = file.metadata ?? {};
      for (const key of ["modified", "accessed"]) {
        const value = meta[key];
        const ms = parseProtocolTime(value);
        if (ms === null) continue;
        stamps.push({
          lane: key === "modified" ? "fs" : "embedded",
          source: "LocalSend:v2.metadata." + key,
          ms,
          iso: new Date(ms).toISOString(),
          precision: value.includes(".") ? "sub-s" : "1s",
          note: value
        });
      }
      const rec = classifyRecord({
        name: "localsend://" + id + "/" + fileName,
        size: Number(file.size || 0),
        sha256: file.sha256 ? String(file.sha256) : "omitted-in-prepare-upload",
        kind: "localsend-v2",
        stamps
      }, nowMs);
      if (stamps.some(s => s.lane === "fs")) {
        // Field validity is independent of heuristics about its age.
        preservedCount += 1;
      } else {
        const missing = meta.modified == null;
        const code = missing ? "MISSING_MTIME_FIELD" : "INVALID_MODIFIED_ISO";
        const detail = missing ? "Missing metadata.modified" : "Invalid metadata.modified timestamp";
        issues.push({id, fileName, code, detail});
        rec.anomalies.push({code, severity: "fault", deltaMs: 0, summary: detail});
        rec.status = "FAULT";
      }
      records.push(rec);
    }
    return {
      protocol: "LocalSend-v2",
      alias: obj.info?.alias || "unknown-peer",
      version: obj.info?.version || "2.0",
      fileCount: records.length,
      preservedCount,
      issues,
      records
    };
  }


  // Construct deterministic in-memory binary forensic sample bundle (JPEG w/ EXIF, PDF w/ ModDate, ZIP w/ 0x5455 vs DOS)
  function buildSampleFixtures() {
    // 1. Minimal valid JPEG with EXIF DateTimeOriginal = 2026-05-14 09:12:08+00:00, but clobbered FS mtime = 2026-12-25 14:30:00Z (unpatched web upload)
    const jpegExif = buildMinimalExifJpeg("2026:05:14 09:12:08", "+00:00");
    // 2. Minimal valid PNG with tIME = 2026-05-14 09:15:22Z, and preserved FS mtime = 2026-05-14 09:15:22Z (patched PR #3991 upload!)
    const pngTime = buildMinimalTimePng(2026, 5, 14, 9, 15, 22);
    // 3. Minimal PDF with /CreationDate (D:20260510180000Z) & /ModDate (D:20260514091845Z), preserved within DOS 2s rounding (+1450 ms)
    const pdfText = "%PDF-1.4\n1 0 obj\n<< /CreationDate (D:20260510180000Z) /ModDate (D:20260514091845Z) >>\nendobj\n%%EOF\n";
    const pdfBytes = new Uint8Array([...pdfText].map(c => c.charCodeAt(0)));
    // 4. Minimal ZIP archive with central directory DOS time + 0x5455 UTC extended timestamp
    const zipBytes = buildMinimalZip("field-notes.txt", new Uint8Array([79, 75, 10]), Date.UTC(2026, 4, 14, 9, 20, 11));

    return [
      {name: "site-photo-unpatched-upload.jpg", bytes: jpegExif, lastModified: Date.UTC(2026, 11, 25, 14, 30, 0)},
      {name: "sensor-capture-localsend3991.png", bytes: pngTime, lastModified: Date.UTC(2026, 4, 14, 9, 15, 22)},
      {name: "calibration-certificate.pdf", bytes: pdfBytes, lastModified: Date.UTC(2026, 4, 14, 9, 18, 46) + 450},
      {name: "archive-bundle.zip", bytes: zipBytes, lastModified: Date.UTC(2026, 4, 14, 9, 20, 11)}
    ];
  }

  function buildMinimalExifJpeg(dateStr, offsetStr) {
    // SOI + APP1(Exif\0\0 + Little-Endian TIFF with IFD0 DateTime=0x0132, ExifIFD=0x8769 -> DateTimeOriginal=0x9003, OffsetTimeOriginal=0x9011) + EOI
    const dBytes = [...(dateStr + "\0")].map(c => c.charCodeAt(0)); // 20 bytes
    const oBytes = [...(offsetStr + "\0")].map(c => c.charCodeAt(0)); // 7 bytes
    const tiff = new Uint8Array(120);
    const dv = new DataView(tiff.buffer);
    tiff[0] = 0x49; tiff[1] = 0x49; // 'II'
    dv.setUint16(2, 42, true);
    dv.setUint32(4, 8, true); // IFD0 at 8
    // IFD0: 2 entries (8..34)
    dv.setUint16(8, 2, true);
    // Entry 0: 0x0132 DateTime (ASCII, 20, offset 76)
    dv.setUint16(10, 0x0132, true); dv.setUint16(12, 2, true); dv.setUint32(14, 20, true); dv.setUint32(18, 76, true);
    // Entry 1: 0x8769 ExifIFD pointer (LONG, 1, offset 38)
    dv.setUint16(22, 0x8769, true); dv.setUint16(24, 4, true); dv.setUint32(26, 1, true); dv.setUint32(30, 38, true);
    dv.setUint32(34, 0, true);
    // ExifIFD at 38: 2 entries (38..64)
    dv.setUint16(38, 2, true);
    // Entry 0: 0x9003 DateTimeOriginal (ASCII, 20, offset 76)
    dv.setUint16(40, 0x9003, true); dv.setUint16(42, 2, true); dv.setUint32(44, 20, true); dv.setUint32(48, 76, true);
    // Entry 1: 0x9011 OffsetTimeOriginal (ASCII, 7, offset 96)
    dv.setUint16(52, 0x9011, true); dv.setUint16(54, 2, true); dv.setUint32(56, 7, true); dv.setUint32(60, 96, true);
    dv.setUint32(64, 0, true);
    tiff.set(dBytes, 76);
    tiff.set(oBytes, 96);
    const segLen = 2 + 6 + tiff.length;
    const jpg = new Uint8Array(2 + 2 + segLen + 2);
    jpg[0] = 0xff; jpg[1] = 0xd8;
    jpg[2] = 0xff; jpg[3] = 0xe1;
    jpg[4] = (segLen >> 8) & 0xff; jpg[5] = segLen & 0xff;
    jpg.set([0x45, 0x78, 0x69, 0x66, 0x00, 0x00], 6);
    jpg.set(tiff, 12);
    jpg[jpg.length - 2] = 0xff; jpg[jpg.length - 1] = 0xd9;
    return jpg;
  }

  function buildMinimalTimePng(y, mo, d, h, mi, s) {
    const out = new Uint8Array(8 + 19 + 12);
    out.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
    const dv = new DataView(out.buffer);
    dv.setUint32(8, 7, false);
    out.set([0x74, 0x49, 0x4d, 0x45], 12); // tIME
    dv.setUint16(16, y, false);
    out[18] = mo; out[19] = d; out[20] = h; out[21] = mi; out[22] = s;
    dv.setUint32(23, 0, false); // dummy CRC (not needed for timestamp chunk scan)
    dv.setUint32(27, 0, false);
    out.set([0x49, 0x45, 0x4e, 0x44], 31); // IEND
    return out;
  }

  function buildMinimalZip(entryName, payload, utcMs) {
    const nameBytes = new Uint8Array([...entryName].map(c => c.charCodeAt(0)));
    const dt = new Date(utcMs);
    // Intentionally encode DOS header in UTC+8 (+8h skew) and odd second (11s -> quantized to 10s in DOS!) while 0x5455 holds exact UTC seconds!
    const plus8 = new Date(utcMs + 8 * 3600000);
    const dosTime = ((plus8.getUTCHours() & 0x1f) << 11) | ((plus8.getUTCMinutes() & 0x3f) << 5) | ((plus8.getUTCSeconds() >> 1) & 0x1f);
    const dosDate = (((plus8.getUTCFullYear() - 1980) & 0x7f) << 9) | (((plus8.getUTCMonth() + 1) & 0x0f) << 5) | (plus8.getUTCDate() & 0x1f);
    const extra = new Uint8Array(9);
    const edv = new DataView(extra.buffer);
    edv.setUint16(0, 0x5455, true);
    edv.setUint16(2, 5, true);
    extra[4] = 0x01;
    edv.setInt32(5, Math.floor(utcMs / 1000), true);

    const lfhLen = 30 + nameBytes.length + payload.length;
    const cdLen = 46 + nameBytes.length + extra.length;
    const buf = new Uint8Array(lfhLen + cdLen + 22);
    const dv = new DataView(buf.buffer);
    // Local file header
    dv.setUint32(0, 0x04034b50, true);
    dv.setUint16(4, 20, true);
    dv.setUint16(10, dosTime, true);
    dv.setUint16(12, dosDate, true);
    dv.setUint32(14, 0x12345678, true);
    dv.setUint32(18, payload.length, true);
    dv.setUint32(22, payload.length, true);
    dv.setUint16(26, nameBytes.length, true);
    buf.set(nameBytes, 30);
    buf.set(payload, 30 + nameBytes.length);
    // Central directory
    const cd = lfhLen;
    dv.setUint32(cd, 0x02014b50, true);
    dv.setUint16(cd + 4, 20, true);
    dv.setUint16(cd + 6, 20, true);
    dv.setUint16(cd + 12, dosTime, true);
    dv.setUint16(cd + 14, dosDate, true);
    dv.setUint32(cd + 16, 0x12345678, true);
    dv.setUint32(cd + 20, payload.length, true);
    dv.setUint32(cd + 24, payload.length, true);
    dv.setUint16(cd + 28, nameBytes.length, true);
    dv.setUint16(cd + 30, extra.length, true);
    dv.setUint32(cd + 42, 0, true);
    buf.set(nameBytes, cd + 46);
    buf.set(extra, cd + 46 + nameBytes.length);
    // EOCD
    const eo = lfhLen + cdLen;
    dv.setUint32(eo, 0x06054b50, true);
    dv.setUint16(eo + 8, 1, true);
    dv.setUint16(eo + 10, 1, true);
    dv.setUint32(eo + 12, cdLen, true);
    dv.setUint32(eo + 16, cd, true);
    return buf;
  }

  // Generate a self-verifying standalone single-HTML forensic receipt (embeds canonical JSON + SHA-256 self-check script)
  function buildSelfVerifyingHtml(records, title) {
    const cleanPayload = JSON.stringify({
      schema: "zaki-zzz/mtimescope-receipt@1",
      generatedAt: new Date().toISOString(),
      recordCount: records.length,
      records
    });
    const digest = sha256HexSync(new TextEncoder().encode(cleanPayload));
    const safeJson = cleanPayload.replace(/</g, "\\u003c");
    const safeTitle = String(title || "MtimeScope Forensic Timestamp Receipt").replace(/[<>&"]/g, c => ({"<":"&lt;",">":"&gt;","&":"&amp;",'"':"&quot;"}[c]));
    return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<title>${safeTitle}</title>
<style>
:root{--bg:#f6f7f4;--surface:#fff;--muted-bg:#edf1ed;--pine:#142f2d;--ink:#142825;--muted:#4b5e58;--lime:#d6eb83;--border:#cdd7d0;--green:#155e4b;--warn:#7d4d0b;--fault:#932d09}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:14.5px/1.55 system-ui,-apple-system,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;text-autospace:normal}
header{background:var(--pine);color:#fff;padding:12px 0;border-bottom:1px solid #0f1716}
.wrap{width:min(94%,1120px);margin:auto}header .wrap{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}
.badge{padding:4px 10px;border-radius:6px;font:600 12.5px ui-monospace,Consolas,monospace;background:var(--lime);color:var(--pine)}
.badge.bad{background:#fbe9d6;color:var(--fault)}
main{padding:20px 0 40px}h1{font-size:22px;margin:0 0 6px}p{color:var(--muted);margin:4px 0 14px}
table{width:100%;border-collapse:collapse;background:var(--surface);border:1px solid var(--border);font-variant-numeric:tabular-nums}
th,td{padding:9px 11px;border-bottom:1px solid var(--border);text-align:left;vertical-align:top;font-size:13.5px}
th{background:var(--muted-bg);font-weight:650}code{font:12.5px ui-monospace,Consolas,monospace;background:var(--muted-bg);padding:2px 5px;border-radius:4px}
.FAULT{color:var(--fault);font-weight:700}.WARN{color:var(--warn);font-weight:700}.PRESERVED{color:var(--green);font-weight:700}
</style></head><body>
<header><div class="wrap"><b>MtimeScope · Self-Verifying Timestamp Receipt</b><span id="verifyBadge" class="badge">Checking SHA-256…</span></div></header>
<main class="wrap">
<h1>${safeTitle}</h1>
<p>Expected Payload SHA-256: <code id="expectedHash">${digest}</code> · Offline standalone dossier (zero network requests).</p>
<table><thead><tr><th>Artifact</th><th>Status</th><th>Timestamps (UTC)</th><th>Drift / Anomalies</th><th>SHA-256</th></tr></thead><tbody id="rows"></tbody></table>
</main>
<script id="receiptData" type="application/json">${safeJson}</script>
<script>
(async()=>{
 const raw=document.getElementById("receiptData").textContent.replace(/\\u003c/g,"<");
 const expected=document.getElementById("expectedHash").textContent.trim();
 const badge=document.getElementById("verifyBadge");
 let actual="";
 if(crypto&&crypto.subtle){
  const buf=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(raw));
  actual=Array.from(new Uint8Array(buf),b=>b.toString(16).padStart(2,"0")).join("");
 }
 if(actual&&actual===expected){badge.textContent="SHA-256 VERIFIED · "+actual.slice(0,12)}
 else if(!actual){badge.textContent="OFFLINE FILE VIEW · "+expected.slice(0,12)}
 else{badge.textContent="TAMPERED ("+actual.slice(0,12)+")";badge.classList.add("bad")}
 const data=JSON.parse(raw),tb=document.getElementById("rows");
 for(const r of data.records){
  const tr=document.createElement("tr");
  const td=(t,cls)=>{const c=document.createElement("td");if(cls)c.className=cls;c.textContent=t;return c};
  tr.append(
   td(r.name+" ("+r.size+" B)"),
   td(r.kind === "localsend-v2" && r.status === "PRESERVED" ? "PRESENT" : r.status,r.status),
   td(r.stamps.map(s=>s.source+": "+s.iso).join(" | ")),
   td(r.anomalies.length?r.anomalies.map(a=>a.code+": "+a.summary).join("; "):r.kind === "localsend-v2" ? "Request metadata only" : "Exact preservation"),
   td(String(r.sha256).slice(0,24))
  );
  tb.append(tr);
 }
})();
</script></body></html>`;
  }

  return {
    sha256HexSync,
    sha256Hex,
    extractJpegStamps,
    extractPngStamps,
    extractPdfStamps,
    extractZipEntries,
    extractTarEntries,
    classifyRecord,
    formatDelta,
    inspectBytes,
    validateLocalSendV2,
    buildSampleFixtures,
    buildSelfVerifyingHtml
  };
});
