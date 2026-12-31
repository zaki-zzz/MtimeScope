"""Repeat the fixed matrix using the local receiver from the original Windows study."""
from pathlib import Path
import os
import platform
import runpy
import subprocess
import sys


def main(root):
    here = Path(__file__).resolve().parent
    trial = runpy.run_path(str(here / "trial.py"))
    require, digest = trial["require"], trial["digest"]
    require(os.name == "nt", "Windows required")
    exe = root / "target/debug/examples/mtime_probe.exe"
    lock = (root / "core29/Cargo.lock").read_bytes()
    receiver = digest(exe.read_bytes())
    require(receiver == "c6c36397df90c5030f46b2bf4b473c894a096a5c7fefc0cb7452744a3d13676a",
            "expected the preserved binary from the Windows control")
    require(digest(lock) == "18d6ab74ee50d8dd8587e28d00789578d9eb5be4382212eabf7743ac46ca25f2",
            "control lock")
    require((root / "receiver.rs").read_text() == (here / "receiver.rs").read_text(), "receiver")
    revision = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=here, text=True).strip()
    subprocess.run(["git", "diff", "--exit-code", "HEAD", "--", "trial.py", "windows.py",
                    "receiver.rs", "send.cjs"], cwd=here, check=True)
    record = dict(schema=1, system="Windows", machine=platform.machine(),
                  build=sys.getwindowsversion().build, revision=revision,
                  rustc="rustc 1.97.1 (8bab26f4f 2026-07-14)",
                  executable_sha256=receiver, raw_lock_sha256=digest(lock),
                  lock_sha256=digest(lock.replace(b"\r\n", b"\n")),
                  head=trial["HEAD"], base=trial["BASE"], cases=[])
    trial["collect"](exe, Path.cwd() / "Windows.json", record)


if __name__ == "__main__":
    main(Path(sys.argv[1]).resolve())
