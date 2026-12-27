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


# Check author declarations, including token aliases. The browser test also
# checks inherited values and the computed background through ancestors.
VARIABLE = re.compile(r"var\(\s*(--[\w-]+)\s*(?:,\s*([^()]*))?\)")
LIME = re.compile(r"#d6eb83(?![\da-f])|rgb\(\s*214[,\s]+235[,\s]+131\s*\)", re.I)
DARK = re.compile(r"#(?:142f2d|0f1716|153833)(?![\da-f])", re.I)


def declarations(body):
    for entry in body.split(";"):
        name, sep, val = entry.partition(":")
        if sep:
            yield name.strip(), re.sub(r"\s*!important\s*$", "", val.strip(), flags=re.I)


def resolve_tokens(value, tokens):
    for _ in range(8):
        result = VARIABLE.sub(lambda m: tokens.get(m[1], m[2] or m[0]), value)
        if result == value or len(result) > 4096:
            break
        value = result
    return value


def check_contract(selector, body, palette):
    rules = list(declarations(body))
    local = {**palette, **{k: v for k, v in rules if k.startswith("--")}}
    props = [(k.lower(), resolve_tokens(v, local)) for k, v in rules if not k.startswith("--")]
    background = next((v for k, v in reversed(props) if k in ("background", "background-color")), "")
    for name, value in props:
        ink = name in ("color", "stroke", "fill", "outline", "outline-color") or name.startswith("border")
        if ink and LIME.search(value) and not DARK.search(background):
            yield f"lime foreground needs a dark background ({name})"
        if name == "letter-spacing" and re.search(r"-\s*(?:\d|\.\d)", value):
            english_only = all(re.search(r"""(?:\[lang=["']en["']\]|:lang\(en\))""", s) for s in selector.split(","))
            if not english_only:
                yield "negative letter-spacing outside English-only selector"
        if name.startswith("border-") and name.endswith("radius"):
            for part in value.replace("/", " ").split():
                if part not in ("0", "0px", "6px", "8px", "12px"):
                    yield f"unsupported corner radius {part}"


def root_tokens(css):
    tokens = {}
    for match in RULE_RE.finditer(css):
        if match[1].strip() == ":root":
            tokens.update((k, v) for k, v in declarations(match[2]) if k.startswith("--"))
    return tokens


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

    base = root_tokens(style)
    for css in sorted(root.glob("*.css")):
        clean = re.sub(r"/\*.*?\*/", "", css.read_text(encoding="utf-8"), flags=re.DOTALL)
        for m in BOX_SHADOW_RE.finditer(clean):
            if _shadow_has_blur(m.group(1)):
                errors.append(f"{css.name}: blurred box-shadow ({m.group(0)})")
        for m in TEXT_SHADOW_RE.finditer(clean):
            if m.group(1).strip().lower() not in ("none", "inherit", "initial", "unset"):
                errors.append(f"{css.name}: decorative text-shadow ({m.group(0)})")
        sheet = root_tokens(clean)
        for rule in RULE_RE.finditer(clean):
            sel, body = rule.group(1).strip(), rule.group(2)
            for error in check_contract(sel, body, {**base, **sheet}):
                errors.append(f"{css.name}: {error} in '{sel}'")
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
