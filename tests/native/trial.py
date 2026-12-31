"""Collect paired observations with an isolated LocalSend checkout on a hosted runner."""
import hashlib
import itertools
import json
import os
import platform
import re
import subprocess as sp
import sys
import tempfile
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

HERE = Path(__file__).resolve().parent
BASE = "c9c3e3fc01fbf96a835838b067a30f51787344bc"
HEAD = "681c62b0f9dc31be67fce1fe1a46b542520b715a"
PAGE = "packages/core/assets/web/upload.html"
BIND = "packages/core/src/http/server/mod.rs"
FILES = ("dated.txt", "time.bin", "epoch.bin")
ZONES = ("Asia/Hong_Kong", "America/New_York")
ENGINES = ("chromium", "firefox", "webkit")


def digest(data):
    return hashlib.sha256(data).hexdigest()


def require(ok, detail):
    if not ok:
        raise ValueError(detail)


def prepare(root):
    # A fresh checkout only. The example reads the control HTML at compile time.
    src = root / "core"
    def git(*args):
        return sp.check_output(["git", *args], cwd=src)

    require(Path(git("rev-parse", "--show-toplevel").decode().strip()).resolve() == src, "checkout")
    require(git("rev-parse", "HEAD", "HEAD^").decode().splitlines() == [HEAD, BASE], "commits")
    require(not git("status", "--porcelain"), "dirty checkout")
    before = git("show", BASE + ":" + PAGE)
    after = (src / PAGE).read_bytes()
    require(digest(before.replace(b"\r\n", b"\n")) ==
            "2fd16e58e48c2752699d526e7fdfb501fcfb5989aa9e4062636d5ed6bd045285", "control")
    require(digest(after.replace(b"\r\n", b"\n")) ==
            "e23497e917d00b4fa9feeb8c46e5631cf9b299ccea8db06d7241a53cc8c3778d", "patch")
    path = src / BIND
    original = git("show", "HEAD:" + BIND)
    require(original == path.read_bytes().replace(b"\r\n", b"\n") and
            original.count(b"Addr::UNSPECIFIED") == 2, "binds")
    with (root / "before.html").open("xb") as out:
        out.write(before)
    example = src / "packages/core/examples/mtime_probe.rs"
    example.parent.mkdir(exist_ok=True)
    with example.open("xb") as out:
        out.write((HERE / "receiver.rs").read_bytes())
    path.write_bytes(original.replace(b"Addr::UNSPECIFIED", b"Addr::LOCALHOST"))
    require(git("diff", "HEAD", "--name-only").decode().splitlines() == [BIND], "extra edits")
    sp.run(["cargo", "build", "--locked", "-p", "localsend", "--features", "http",
            "--example", "mtime_probe", "--target-dir", str(root / "target")], cwd=src, check=True)
    name = "mtime_probe.exe" if os.name == "nt" else "mtime_probe"
    return root / "target/debug/examples" / name


def observe(exe, engine, zone, arm):
    with tempfile.TemporaryDirectory() as tmp:
        send, recv = Path(tmp) / "select", Path(tmp) / "save"
        send.mkdir()
        recv.mkdir()
        start = time.time_ns()
        with sp.Popen([str(exe), arm, str(recv)], stdin=sp.DEVNULL, stdout=sp.PIPE,
                      stderr=sp.PIPE) as proc, ThreadPoolExecutor(1) as reader:
            try:
                line = reader.submit(proc.stdout.readline).result(timeout=15).strip()
                require(re.fullmatch(rb"READY [0-9]{4,5}", line), "startup")
                origin = "http://127.0.0.1:" + line.split()[1].decode()
                cli = sp.run(["node", str(HERE / "send.cjs"), origin, arm, zone, str(send), engine],
                             capture_output=True, timeout=72)
                if cli.returncode:
                    error = cli.stderr.decode(errors="replace").strip()
                    raise ValueError(error if re.fullmatch("upload test failed at [a-z]+", error)
                                     else "browser error")
                browser = json.loads(cli.stdout)
                require([browser[k] for k in ("channel", "timezone", "mode")] ==
                        [engine, zone, arm], "identity")
                (recv / "DONE").touch(exist_ok=False)
                info, err = proc.communicate(timeout=15)
                require(proc.returncode == 0 and not err, "native receiver")
            finally:
                if proc.poll() is None:
                    proc.kill()
        require({p.name for p in recv.iterdir()} == {"DONE", *FILES}, "saved files")
        disk = {}
        for name in FILES:
            file = recv / name
            stat = file.stat()
            disk[name] = dict(bytes=stat.st_size, mtime_ns=stat.st_mtime_ns,
                              sha256=digest(file.read_bytes()))
        return dict(browser=browser, native=json.loads(info), disk=disk,
                    start_ns=start, end_ns=time.time_ns())


def main(root):
    system = platform.system()
    require(system in ("Linux", "Darwin", "Windows"), "unsupported runner")
    exe = prepare(root)
    lock = (root / "core/Cargo.lock").read_bytes()
    record = dict(schema=1, system=system, machine=platform.machine(),
                  rustc=sp.check_output(["rustc", "--version"], cwd=root / "core", text=True).strip(),
                  executable_sha256=digest(exe.read_bytes()),
                  lock_sha256=digest(lock.replace(b"\r\n", b"\n")),
                  head=HEAD, base=BASE, run_id=int(os.environ["GITHUB_RUN_ID"]),
                  attempt=int(os.environ["GITHUB_RUN_ATTEMPT"]),
                  revision=os.environ["GITHUB_SHA"], cases=[])
    collect(exe, root / (system + ".json"), record)


def collect(exe, out, record):
    cases = record["cases"]
    require(not cases and not out.exists(), "fresh output required")
    errors = 0
    for i, (engine, zone) in enumerate(itertools.product(ENGINES, ZONES)):
        for arm in (("after", "before") if i % 2 else ("before", "after")):
            print(engine, zone, arm, flush=True)
            try:
                case = observe(exe, engine, zone, arm)
            except Exception as exc:
                errors += 1
                reason = str(exc) if type(exc) is ValueError else type(exc).__name__
                print("Failed:", reason, flush=True)
                case = dict(engine=engine, zone=zone, arm=arm, error=reason)
            cases.append(case)
            out.write_text(json.dumps(record, indent=2, sort_keys=True) + "\n", encoding="utf8")
    require(not errors, f"{errors} trial(s) failed")


if __name__ == "__main__":
    main(Path(sys.argv[1]).resolve())
