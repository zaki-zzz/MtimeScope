---
schema: zaki-zzz/design-md@1
system: zaki-zzz-instrument-v1
posture: local-first-forensic-timestamp-workbench
tokens:
  --zz-space-label: "4px"
  --zz-space-control: "8px"
  --zz-space-row: "12px"
  --zz-target: "44px"
  --zz-bg-stone: "#f6f7f4"
  --zz-surface: "#ffffff"
  --zz-surface-muted: "#edf1ed"
  --zz-pine: "#142f2d"
  --zz-obsidian: "#0f1716"
  --zz-ink: "#142825"
  --zz-ink-muted: "#4b5e58"
  --zz-lime: "#d6eb83"
  --zz-lime-edge: "#99b743"
  --zz-accent-ink: "#155e4b"
  --zz-forest-ink: "#2d6a4f"
  --zz-warn-ink: "#7d4d0b"
  --zz-fault-ink: "#932d09"
  --zz-border: "#cdd7d0"
  --zz-border-strong: "#9db0a5"
  --zz-focus: "#0052a6"
radii:
  sm: "6px"
  md: "8px"
  lg: "12px"
shadows:
  cast_blur: "none"
  focus_ring: "2px solid var(--zz-focus)"
typography:
  sans: 'system-ui, -apple-system, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif'
  mono: '"JetBrains Mono", "IBM Plex Mono", Consolas, ui-monospace, monospace'
  cjk_enhancement: "text-autospace: normal; text-spacing-trim: space-first"
  numeric: "font-variant-numeric: tabular-nums"
omitted:
  - cloud-file-uploads
  - blurred-drop-shadows
  - decorative-purple-neon-gradients
  - external-audio-mp3-wav-assets
---

# MtimeScope Engineering & Interface Contract

> Concise machine-and-human design contract (`<= 110` lines).

## 1. Five-Layer Instrument Architecture
1. **01 Zero-Backend Substrate**: Pure browser `Uint8Array` parsing of filesystem `lastModified`, ZIP DOS/`0x5455`/`0x000a` headers, TAR PAX headers, JPEG EXIF, PNG `tIME`, PDF `/CreationDate` & `/ModDate`, and LocalSend Protocol v2 metadata. Zero bytes leave the machine.
2. **02 ISA-101 Visual Silence**: Neutral stone (`#f6f7f4`) canvas and Deep Pine (`#142f2d`) header/receipts. Normal preserved timestamps stay muted slate/green; high-energy `#d6eb83` Lime and semantic amber/rust highlight focal controls and timestamp anomalies (`CLOBBERED_MTIME`, `DOS_2S_ROUNDING`, `FUTURE_STAMP`).
3. **03 Swiss Cartographic Hierarchy**: Zero blurred `box-shadow` or `text-shadow`. Depth comes from `1px` crisp borders (`#cdd7d0` / `#9db0a5`) and radii `6px / 8px / 12px`.
4. **04 Native CJK & Tabular Precision**: `text-autospace: normal; text-spacing-trim: space-first`; `:lang(zh)` headings enforce `letter-spacing: 0`. Every timestamp, `Δ` drift, byte size, and SHA-256 digest uses `tabular-nums`.
5. **05 Procedural Audio & Hard CI Gates**: Opt-in zero-asset Web Audio tactile feedback (`<= 0.16` gain, default muted, respects `prefers-reduced-motion`). CI enforces `design_gate.py`.

## 2. WCAG 2.1 + APCA Contrast Rules
- **HARD BAN**: Never use `#d6eb83` as foreground ink on `#ffffff` (`1.31:1`) or `#f6f7f4` (`1.22:1`).
- **Polarity-Inverted Focus**: Light surfaces pair `#d6eb83` fill with `#142f2d` ink (`10.90:1` AAA, Lc `83.3`); dark surfaces (`#142f2d` / `#0f1716`) allow `#d6eb83` foreground signal (`10.90:1–13.92:1` AAA).
- **Color Redundancy**: Every anomaly badge pairs color with an explicit text code (`CLOBBERED`, `DOS_2S`, `TZ_SKEW`, `FUTURE`, `OK`) and geometric marker shape.

## 3. Touch layout

On narrow screens and coarse pointers, give key controls at least 44 × 44 CSS pixels. Keep labels and their readouts close together, with 8px between related actions. At 320px, keep Clear separate from the export buttons without adding a third row for the English sample. Preserve button order for keyboard users.
