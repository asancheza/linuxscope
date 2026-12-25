"""Only owned processes and descriptors in an isolated disposable Linux container."""
import json
import os
from pathlib import Path
import signal
import socket
import subprocess
import tempfile
import time
import urllib.error
import urllib.request

assert os.environ.get("LINUXSCOPE_ISOLATED_TEST") == "1" and Path("/.dockerenv").exists()
BINARY = "/src/target/release/linuxscope"


def stop(process):
    if process and process.poll() is None:
        process.send_signal(signal.SIGINT)
        process.wait(timeout=15)


with tempfile.TemporaryDirectory(prefix="linuxscope-investigation-") as directory:
    target = subprocess.Popen(["python3", "-u", "-c", """
import sys, time
held = []
memory = []
print("ready", flush=True)
for line in sys.stdin:
    held.extend(open("/dev/null", "rb") for _ in range(3))
    memory.append(bytearray(8 * 1024 * 1024))
    until = time.monotonic() + 0.6
    while time.monotonic() < until:
        sum(range(1000))
    print("opened", flush=True)
"""], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
    web = None
    try:
        assert target.stdout.readline().strip() == "ready"
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            port = sock.getsockname()[1]
        base = f"http://127.0.0.1:{port}"
        web = subprocess.Popen([BINARY, "web", "--listen", f"127.0.0.1:{port}", "--storage-root", directory],
                               stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True)

        def request(path, body=None, status=200):
            req = urllib.request.Request(base + path, data=None if body is None else json.dumps(body).encode(),
                                         headers={} if body is None else {"Content-Type": "application/json"})
            try:
                response = urllib.request.urlopen(req, timeout=20)
            except urllib.error.HTTPError as error:
                response = error
            with response:
                data = response.read()
                assert response.status == status, (path, response.status, data)
                return json.loads(data)

        for _ in range(50):
            try:
                request("/api/capabilities")
                break
            except urllib.error.URLError:
                assert web.poll() is None
                time.sleep(0.1)
        else:
            raise AssertionError("Server not ready")
        assert request("/api/investigation") is None
        request("/api/investigation/sample", {}, 422)
        health = request(f"/api/health?pid={target.pid}&start_ticks=" +
                         Path(f"/proc/{target.pid}/stat").read_text().rsplit(")", 1)[1].split()[19])
        identity = health["target"]
        body = {"pid": target.pid, "start_ticks": identity["start_ticks"], "symptom": "fd_leak"}
        request("/api/investigation/start", {**body, "start_ticks": "0"}, 422)
        before = request("/api/investigation/start", body)
        assert before["identity"]["boot_id"]
        assert before["identity"]["mount_namespace"]
        assert before["identity"]["process"] == identity
        metrics = before["samples"][0]["metrics"]
        assert any(m["key"] == "VmRSS" and m["value"].isdigit() for m in metrics), metrics
        count = next(int(m["value"]) for m in metrics if m["kind"] == "process-fds" and m["key"] == "count")
        assert next(m["complete"] for m in metrics if m["kind"] == "process-fds" and m["key"] == "count")
        rss = next(int(m["value"]) for m in metrics if m["key"] == "VmRSS")
        assert any(m["key"] == "cpu_percent_one_logical_cpu" and m["interval_ms"] for m in metrics)
        request("/api/investigation/sample", {}, 422)
        target.stdin.write("open\n"); target.stdin.flush()
        assert target.stdout.readline().strip() == "opened"
        time.sleep(1.1)
        after = request("/api/investigation/sample", {})
        assert len(after["samples"]) == 2
        later = next(int(m["value"]) for m in after["samples"][1]["metrics"] if m["kind"] == "process-fds" and m["key"] == "count")
        assert later - count == 3, (count, later)
        assert next(int(m["value"]) for m in after["samples"][1]["metrics"] if m["key"] == "VmRSS") - rss >= 4 * 1024 * 1024
        throttle = [m for m in metrics if m["key"] == "cpu.stat.nr_throttled"]
        assert throttle, "Run this isolated test with a finite Docker CPU quota."
        latest_throttle = next(m for m in after["samples"][1]["metrics"] if m["id"] == throttle[0]["id"])
        assert int(latest_throttle["value"]) > int(throttle[0]["value"]), (throttle, latest_throttle)
        assert after["samples"][1]["elapsed_ms"] > after["samples"][0]["elapsed_ms"]
        exported = request("/api/investigation/export", {})
        assert exported["redaction"]["default"]
        assert exported["identity"] == after["identity"]
        assert all("scope" not in m and "source" not in m for s in exported["samples"] for m in s["metrics"])
        assert directory not in json.dumps(exported)
        if os.environ.get("LINUXSCOPE_EXPORT_TEST_PATH"):
            Path(os.environ["LINUXSCOPE_EXPORT_TEST_PATH"]).write_text(json.dumps(exported))
        request("/api/investigation/stop", {})
        for symptom in ["memory_growth", "cpu_quota", "slow_process", "disk_full", "failed_connection"]:
            report = request("/api/investigation/start", {**body, "symptom": symptom})
            assert report["hypotheses"] and report["hypotheses"][0]["next_verification"]
            request("/api/investigation/stop", {})
        periodic = {"interval_ms": 1000, "duration_ms": 5000, "max_samples": 3}
        started = request("/api/investigation/start", {**body, "periodic": periodic})
        assert started["periodic"] == periodic and len(started["samples"]) == 1
        request("/api/investigation/sample", {}, 422)
        for _ in range(10):
            assert len(request("/api/investigation")["samples"]) == 1, "GET must not collect"
        until = time.monotonic() + 6
        while time.monotonic() < until:
            bounded = request("/api/investigation")
            if bounded["status"] == "stopped":
                break
            time.sleep(0.1)
        assert bounded["status"] == "stopped" and len(bounded["samples"]) == 3, bounded
        assert all(a["elapsed_ms"] < b["elapsed_ms"] for a, b in zip(bounded["samples"], bounded["samples"][1:]))
        assert request("/api/investigation/export", {})["periodic"] == periodic
        request("/api/investigation/start", {**body, "periodic": {**periodic, "duration_ms": 1000}})
        time.sleep(1.1)
        deadline = request("/api/investigation")
        assert deadline["status"] == "stopped" and len(deadline["samples"]) == 1, deadline
        request("/api/investigation/start", {**body, "periodic": periodic})
        stopped = request("/api/investigation/stop", {})
        time.sleep(1.2)
        assert request("/api/investigation")["samples"] == stopped["samples"]
        request("/api/investigation/start", body)
        request("/api/investigation/stop", {})
        # Selected process exit must cancel a periodic worker without another POST.
        request("/api/investigation/start", {**body, "periodic": periodic})
        stop(target)
        time.sleep(1.3)
        exited = request("/api/investigation")
        assert exited["status"] == "stopped" and len(exited["samples"]) == 1, exited
        # Shutdown cancels a long-waiting worker rather than waiting for its slot.
        self_ticks = Path(f"/proc/{web.pid}/stat").read_text().rsplit(")", 1)[1].split()[19]
        request("/api/investigation/start", {"pid": web.pid, "start_ticks": self_ticks, "symptom": "memory_growth",
                "periodic": {"interval_ms": 60000, "duration_ms": 600000, "max_samples": 60}})
        shutdown_started = time.monotonic()
        stop(web)
        assert time.monotonic() - shutdown_started < 5
        print("Native periodic history: GET/manual separation, exact sample/deadline caps, monotonic elapsed, stop/restart, exited-target cancellation and prompt shutdown passed.")
        # The original manual exit guard is also exercised on an owned short-lived target.
        target = subprocess.Popen(["python3", "-c", "import time; time.sleep(30)"])
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            port = sock.getsockname()[1]
        base = f"http://127.0.0.1:{port}"
        web = subprocess.Popen([BINARY, "web", "--listen", f"127.0.0.1:{port}", "--storage-root", directory], stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True)
        for _ in range(50):
            try:
                request("/api/investigation")
                break
            except urllib.error.URLError:
                time.sleep(0.1)
        body = {"pid": target.pid, "start_ticks": Path(f"/proc/{target.pid}/stat").read_text().rsplit(")", 1)[1].split()[19], "symptom": "fd_leak"}
        request("/api/investigation/start", body)
        stop(target)
        time.sleep(1.1)
        request("/api/investigation/sample", {}, 422)
        retained = request("/api/investigation")
        assert retained["status"] == "stopped" and len(retained["samples"]) == 1
        assert "discarded" in retained["stop_reason"] or "failed" in retained["stop_reason"]
        print("Native history: real +3 FD retention, >=4MiB RSS growth, scoped CPU throttling counter growth, measured CPU window, identity guards, six symptom flows, redacted export and exited-target stop passed.")
    finally:
        stop(web)
        stop(target)
