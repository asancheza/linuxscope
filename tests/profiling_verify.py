"""Strict real-Linux stack verification. A denied/unsupported run exits 2, never PASS.

Run: python3 tests/profiling_verify.py /absolute/path/to/current/linuxscope
Requires an approved isolated initial-PID-namespace Linux VM, installed perf and
C compiler, accessible scheduler tracepoints, existing CPU-clock/system-wide
filtered scheduler/kernel-callchain permissions. Does not provision any of these.
"""
import json
from pathlib import Path
import socket
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request


class VerificationBlocked(RuntimeError):
    pass


def verify_report(report, mode):
    """Strict acceptance thresholds; parser fixtures never establish native success."""
    if report.get("state") != "completed":
        raise VerificationBlocked(f"{mode} did not complete: {report.get('diagnostics', [])}")
    assert report.get("schema_version") == 1 and report.get("session_id", 0) > 0, "not a native profiling session"
    assert report["mode"] == mode, "mode mismatch"
    coverage = report["coverage"]
    assert coverage["raw_bytes"] > 0 and coverage["decoded_bytes"] > 0, "no actual recording/decoded output"
    for key in ("lost_events", "unparsed_records"):
        assert coverage[key] == 0, f"{mode}: {key} makes this strict verification incomplete"
    for key in ("output_limit_reached", "sample_limit_reached"):
        assert not coverage[key], f"{mode}: {key}"
    stacks = report["stacks"]
    assert stacks, f"{mode}: no weighted stacks"
    resolved = [frame for stack in stacks for frame in stack["frames"]
                if not any(marker in frame for marker in ("[unresolved", "[unknown]", "[stack unavailable]"))]
    assert resolved, f"{mode}: no resolved call-chain frames"
    if mode == "on_cpu":
        assert report["weight_unit"] == "samples"
        samples = sum(int(stack["weight"]) for stack in stacks if stack["category"] == "on_cpu")
        assert samples >= 20, f"only {samples} CPU samples; require >=20 in 3000ms"
        owned_samples = sum(int(stack["weight"]) for stack in stacks if stack["category"] == "on_cpu"
                            and any("burn_cpu" in frame and not any(marker in frame for marker in ("[unresolved", "[unknown]"))
                                    for frame in stack["frames"]))
        assert owned_samples >= 20, f"only {owned_samples} samples resolve owned burn_cpu; require >=20"
    else:
        assert report["weight_unit"] == "nanoseconds"
        assert coverage["scheduler_events"] >= 10, "require >=10 observed scheduler events"
        blocked = sum(int(stack["weight"]) for stack in stacks if stack["category"] == "blocked")
        runnable = sum(int(stack["weight"]) for stack in stacks if stack["category"] == "runnable")
        assert blocked >= 100_000_000, f"only {blocked}ns observed blocked timing; require >=100ms"
        assert runnable > 0, "no positive observed wakeup-to-switch-in runnable timing"
        assert any(any(symbol in frame for symbol in ("schedule", "nanosleep", "wait_slice")) for frame in resolved), \
            "no resolved owned wait/scheduler stack"
    return {"mode": mode, "state": report["state"], "coverage": coverage,
            "weighted_stacks": len(stacks), "resolved_frames": len(resolved)}


def stop(child, deadline=5):
    if child.poll() is None:
        child.terminate()
    try:
        child.wait(timeout=deadline)
    except subprocess.TimeoutExpired:
        child.kill()
        child.wait(timeout=5)


def run(binary):
    if sys.platform != "linux":
        raise VerificationBlocked("Native verification requires Linux; this host is not a compatible VM")
    with tempfile.TemporaryDirectory(prefix="linuxscope-verify-") as directory:
        workload_binary = str(Path(directory) / "owned-workload")
        source = Path(__file__).resolve().parent / "fixtures/profiling/owned_workload.c"
        try:
            built = subprocess.run(["cc", "-O1", "-g", "-rdynamic", "-fno-omit-frame-pointer",
                                    "-fno-optimize-sibling-calls", str(source), "-o", workload_binary],
                                   stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=30)
        except (OSError, subprocess.TimeoutExpired) as error:
            raise VerificationBlocked(f"Installed C compiler unavailable: {error}") from error
        if built.returncode:
            raise VerificationBlocked("Owned frame-pointer workload compilation failed; no compiler installation attempted")
        with socket.socket() as reserve:
            reserve.bind(("127.0.0.1", 0))
            port = reserve.getsockname()[1]
        base = f"http://127.0.0.1:{port}"
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        with tempfile.TemporaryFile() as log:
            try:
                server = subprocess.Popen([binary, "web", "--listen", f"127.0.0.1:{port}", "--enable-tracing"],
                                          stdout=log, stderr=log)
            except OSError as error:
                raise VerificationBlocked(f"Explicit current LinuxScope binary is unavailable: {error}") from error
            proofs = []
            try:
                def request(route, body=None):
                    headers = {"Origin": base}
                    if body is not None:
                        headers["Content-Type"] = "application/json"
                    req = urllib.request.Request(base + route, headers=headers,
                                                 data=None if body is None else json.dumps(body).encode())
                    try:
                        with opener.open(req, timeout=8) as response:
                            return json.load(response)
                    except urllib.error.HTTPError as error:
                        text = error.read(8192).decode(errors="replace")
                        raise VerificationBlocked(f"Current native API {route} returned {error.code}: {text}") from error

                deadline = time.monotonic() + 8
                while True:
                    if server.poll() is not None:
                        raise VerificationBlocked("Current server exited during startup")
                    try:
                        request("/api/profile")
                        break
                    except (OSError, urllib.error.URLError):
                        if time.monotonic() >= deadline:
                            raise VerificationBlocked("Current native server did not become ready")
                        time.sleep(0.05)
                diagnostics = request("/api/capabilities/probe", {})
                print(json.dumps({"source": "explicit_native_environment_probe", "diagnostics": diagnostics}))
                for mode in ("on_cpu", "off_cpu"):
                    workload = subprocess.Popen([workload_binary, mode], stdin=subprocess.DEVNULL,
                                                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                    try:
                        ticks = Path(f"/proc/{workload.pid}/stat").read_text().rsplit(")", 1)[1].split()[19]
                        report = request("/api/profile/start", {"pid": workload.pid, "start_ticks": ticks,
                                         "mode": mode, "duration_ms": 3000, "max_samples": 10000,
                                         "max_output_bytes": 4194304})
                        deadline = time.monotonic() + 12
                        while report["state"] == "running":
                            if time.monotonic() >= deadline:
                                raise VerificationBlocked(f"{mode} exceeded its bounded completion deadline")
                            time.sleep(0.1)
                            report = request("/api/profile")
                        assert report["target"]["pid"] == workload.pid
                        assert report["target"]["start_ticks"] == ticks
                        assert workload.poll() is None, "profiling killed its owned target"
                        proofs.append(verify_report(report, mode))
                        stopped = request("/api/profile/stop", {})
                        assert stopped["session_id"] == report["session_id"]
                    finally:
                        stop(workload)
                print(json.dumps({"source": "real_native_owned_workloads", "result": "PASS", "proofs": proofs}))
            finally:
                stop(server, deadline=12)


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit("Usage: python3 tests/profiling_verify.py /absolute/path/to/current/linuxscope")
    try:
        run(str(Path(sys.argv[1]).resolve()))
    except VerificationBlocked as error:
        print(json.dumps({"result": "BLOCKED", "native_success_verified": False, "reason": str(error)}))
        raise SystemExit(2)
    except AssertionError as error:
        print(json.dumps({"result": "FAIL", "native_success_verified": False, "reason": str(error)}))
        raise SystemExit(1)
