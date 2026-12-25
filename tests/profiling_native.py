"""Explicit Linux-only owned-workload API checks; never changes host permissions."""
import json
import os
from pathlib import Path
import socket
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request


def stop(child):
    if child.poll() is None:
        child.terminate()
    try:
        child.wait(timeout=5)
    except subprocess.TimeoutExpired:
        child.kill()
        child.wait(timeout=5)


def check(binary, missing_tool=False):
    with socket.socket() as reservation:
        reservation.bind(("127.0.0.1", 0))
        port = reservation.getsockname()[1]
    base = f"http://127.0.0.1:{port}"
    env = dict(os.environ)
    if missing_tool:
        env["PATH"] = "/linuxscope-no-installed-tools"
    with tempfile.TemporaryFile() as log:
        server = subprocess.Popen([binary, "web", "--listen", f"127.0.0.1:{port}", "--enable-tracing"],
                                  env=env, stdout=log, stderr=log)
        workload = subprocess.Popen(["/bin/sh", "-c", "while :; do :; done"],
                                    stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        try:
            def request(route, body=None, origin=None):
                headers = {"Origin": origin or base}
                if body is not None:
                    headers["Content-Type"] = "application/json"
                req = urllib.request.Request(base + route, headers=headers,
                                             data=None if body is None else json.dumps(body).encode())
                try:
                    with urllib.request.urlopen(req, timeout=8) as response:
                        return response.status, json.load(response)
                except urllib.error.HTTPError as error:
                    content = error.read().decode()
                    try:
                        content = json.loads(content)
                    except json.JSONDecodeError:
                        pass
                    return error.code, content

            deadline = time.monotonic() + 8
            while True:
                try:
                    status, ready = request("/api/profile")
                    assert status == 200, (status, ready, "Use the explicitly built current binary, not an older image binary")
                    break
                except (OSError, urllib.error.URLError):
                    assert server.poll() is None, "server failed during startup"
                    if time.monotonic() >= deadline:
                        raise
                    time.sleep(0.05)
            ticks = Path(f"/proc/{workload.pid}/stat").read_text().rsplit(")", 1)[1].split()[19]
            body = {"pid": workload.pid, "start_ticks": ticks, "mode": "on_cpu", "duration_ms": 500,
                    "max_samples": 1000, "max_output_bytes": 1048576}
            assert request("/api/profile/start", body, "http://evil.example")[0] == 403
            assert request("/api/profile/start", {**body, "command": "sh"})[0] == 422
            assert request("/api/profile/start", {**body, "start_ticks": "0"})[0] == 422
            status, report = request("/api/profile/start", body)
            if missing_tool:
                assert status == 422 and "Starting installed perf" in report["error"], report
                print("REAL API missing installed perf: explicit 422; no report/fallback")
            else:
                assert status == 200, report
                assert report["options"]["max_samples"] == 10000
                assert report["options"]["max_output_bytes"] == 4194304
                deadline = time.monotonic() + 8
                while report["state"] == "running":
                    assert time.monotonic() < deadline, "bounded profile did not finish"
                    time.sleep(0.05)
                    status, report = request("/api/profile")
                    assert status == 200
                assert report["target"]["start_ticks"] == ticks
                assert report["state"] in ("completed", "failed")
                assert request("/api/profile/stop", {})[1]["session_id"] == report["session_id"]
                assert workload.poll() is None, "profile stopped target"
                if report["state"] == "failed":
                    assert report["diagnostics"] and not report["stacks"], report
                print("REAL API on_cpu:", report["state"], "stacks:", len(report["stacks"]),
                      "diagnostics:", report["diagnostics"])
                status, off = request("/api/profile/start", {**body, "mode": "off_cpu"})
                if status == 422:
                    assert "PID namespace" in off["error"], off
                    print("REAL API off_cpu: unsupported nested PID namespace:", off["error"])
                else:
                    assert status == 200
                    stopped = request("/api/profile/stop", {})[1]
                    print("REAL API off_cpu:", stopped["state"], stopped["diagnostics"])
        finally:
            stop(server)
            stop(workload)


if __name__ == "__main__":
    if sys.platform != "linux":
        raise SystemExit("profiling_native.py requires Linux; no synthetic native substitute")
    executable = str(Path(sys.argv[1] if len(sys.argv) > 1 else "target/debug/linuxscope").resolve())
    check(executable)
    check(executable, missing_tool=True)
