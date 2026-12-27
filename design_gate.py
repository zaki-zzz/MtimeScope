"""Deterministic CI gate for the MtimeScope 5-layer engineering design contract."""
from __future__ import annotations

from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parent
MAX_DESIGN_LINES = 115

REQUIRED_TOKENS = (
    "--zz-bg-stone",
    "--zz-surface",
    "--zz-surface-muted",
    "--zz-pine",
    "--zz-obsidian",
    "--zz-ink",
    "--zz-ink-muted",
    "--zz-lime",
    "--zz-accent-ink",
    "--zz-border",
    "--zz-focus",
)

BOX_SHADOW_RE = re.compile(r"box-shadow\s*:\s*([^;\}]+)", re.IGNORECASE)
TEXT_SHADOW_RE = re.compile(r"text-shadow\s*:\s*([^;\}]+)", re.IGNORECASE)
RULE_RE = re.compile(r"([^{}]+)\{([^{}]*)\}")


def _shadow_has_blur(expr: str) -> bool:
    val = expr.strip().lower()
    if val in ("none", "inherit", "initial", "unset"):
        return False
    for layer in val.split(","):
        tokens = [
            tok for tok in layer.strip().split()
            if tok != "inset" and not tok.startswith(("#", "rgb", "hsl", "var("))
        ]
        lengths = [tok for tok in tokens if re.match(r"^-?\d+(?:\.\d+)?(?:px|rem|em)?$", tok)]
        if len(lengths) >= 3 and float(re.match(r"^(-?\d+(?:\.\d+)?)", lengths[2]).group(1)) > 0:
            return True
    return False


def run_all(root: Path = ROOT) -> list[str]:
    errors: list[str] = []
    design = root / "DESIGN.md"
    if not design.is_file():
        return ["Missing DESIGN.md"]
    text = design.read_text(encoding="utf-8")
    lines = text.splitlines()
    if len(lines) > MAX_DESIGN_LINES:
        errors.append(f"DESIGN.md has {len(lines)} lines (limit {MAX_DESIGN_LINES})")
    if not (lines and lines[0].strip() == "---"):
        errors.append("DESIGN.md missing YAML frontmatter")
    if not (root / "llms.txt").is_file():
        errors.append("Missing llms.txt")

    style = (root / "style.css").read_text(encoding="utf-8")
    for tok in REQUIRED_TOKENS:
        if tok + ":" not in style:
            errors.append(f"style.css missing {tok}")
    if "text-autospace" not in style:
        errors.append("style.css missing text-autospace")
    if ":focus-visible" not in style:
        errors.append("style.css missing :focus-visible")

    for css in sorted(root.glob("*.css")):
        clean = re.sub(r"/\*.*?\*/", "", css.read_text(encoding="utf-8"), flags=re.DOTALL)
        for m in BOX_SHADOW_RE.finditer(clean):
            if _shadow_has_blur(m.group(1)):
                errors.append(f"{css.name}: blurred box-shadow ({m.group(0)})")
        for m in TEXT_SHADOW_RE.finditer(clean):
            if m.group(1).strip().lower() not in ("none", "inherit", "initial", "unset"):
                errors.append(f"{css.name}: decorative text-shadow ({m.group(0)})")
        for rule in RULE_RE.finditer(clean):
            sel, body = rule.group(1).strip(), rule.group(2)
            if re.search(r"(?:^|;)\s*color\s*:\s*(?:#d6eb83|var\(--zz-lime\))\b", body, re.I):
                if not re.search(r"background(?:-color)?\s*:\s*(?:#142f2d|#0f1716|var\(--zz-pine\)|var\(--zz-obsidian\))", body, re.I):
                    errors.append(f"{css.name}: light-surface lime ink forbidden in '{sel}'")
    return errors


def main() -> int:
    errs = run_all(ROOT)
    if errs:
        for e in errs:
            print(f"[DESIGN-GATE FAIL] {e}", file=sys.stderr)
        return 1
    print("DESIGN-GATE OK")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
