"""Health integration: only owned processes/files in an isolated Linux container."""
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

assert os.environ.get("LINUXSCOPE_ISOLATED_TEST") == "1" and Path("/.dockerenv").exists(), \
    "Run only in the documented isolated Docker test stage, never on a host."
BINARY = "/src/target/release/linuxscope"


def command(*args, ok=True):
    result = subprocess.run([BINARY, *map(str, args)], capture_output=True, text=True, timeout=20)
    if ok:
        assert result.returncode == 0, (args, result.stderr, result.stdout)
    return result


def request(base, path, status=200):
    try:
        response = urllib.request.urlopen(base + path, timeout=20)
    except urllib.error.HTTPError as error:
        response = error
    with response:
        data = response.read()
        assert response.status == status, (path, response.status, data)
        return json.loads(data)


def stop(process):
    if process and process.poll() is None:
        process.send_signal(signal.SIGINT)
        try:
            process.wait(timeout=10)
        except subprocess.TimeoutExpired:
            process.kill()
            process.wait()
            raise


with tempfile.TemporaryDirectory(prefix="linuxscope-health-") as directory:
    target = subprocess.Popen(["python3", "-u", "-c", """
import os, sys, time
held = open(sys.argv[1], "w+b")
held.write(b"owned health evidence"); held.flush()
os.unlink(sys.argv[1])
print("ready", flush=True)
while True: time.sleep(1)
""", str(Path(directory) / "held")], stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    web = None
    try:
        assert target.stdout.readline().strip() == "ready"
        report = json.loads(command("health", "--pid", target.pid, "--interval-ms", 50, "--json").stdout)
        identity = report["target"]
        assert identity["pid"] == target.pid and identity["start_ticks"]
        assert report["observations"] and report["coverage"]
        assert float(report["interval_ms"]) >= 50
        assert any(item["concept_id"] == "deleted-open" for item in report["findings"]), report["findings"]
        assert all(item["evidence"] and item["interpretation"] for item in report["findings"])
        assert all(item["observed_unix_ms"] and item["source"] and item["scope"] for item in report["observations"])
        assert "does NOT establish system health" in command("health", "--pid", target.pid, "--interval-ms", 50).stdout
        assert command("health", "--pid", 0, "--json", ok=False).returncode != 0
        catalog = json.loads(command("concepts", "--json").stdout)
        assert len(catalog["concepts"]) == len(catalog["cases"]) == 10
        for concept in catalog["concepts"]:
            assert json.loads(command("explain", concept["id"], "--json").stdout)["id"] == concept["id"]
            assert json.loads(command("cases", concept["id"], "--json").stdout)[0]["concept_id"] == concept["id"]
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            port = sock.getsockname()[1]
        base = f"http://127.0.0.1:{port}"
        web = subprocess.Popen([BINARY, "web", "--listen", f"127.0.0.1:{port}", "--storage-root", directory],
                               stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True)
        for attempt in range(50):
            try:
                request(base, "/api/capabilities")
                break
            except urllib.error.URLError:
                if web.poll() is not None:
                    raise AssertionError(web.stderr.read())
                time.sleep(0.1)
        else:
            raise AssertionError("web server never became responsive")
        query = f"/api/health?pid={target.pid}&start_ticks={identity['start_ticks']}"
        observed = request(base, query)
        assert observed["target"] == identity
        assert any(item["concept_id"] == "deleted-open" for item in observed["findings"])
        request(base, f"/api/health?pid={target.pid}&start_ticks=0", 422)
        request(base, f"/api/health?pid={target.pid}", 400)
        assert request(base, "/api/concepts") == catalog["concepts"]
        assert request(base, "/api/cases") == catalog["cases"]
        assert request(base, "/api/trace") is None
        assert request(base, "/api/traffic") is None
        system = request(base, "/api/health")
        assert system["target"] is None
        assert any(item["status"] == "not_selected" for item in system["coverage"])
        stop(target)
        request(base, query, 422)
        print("Health CLI, ten catalog/case paths, owned deleted-open evidence, HTTP identity guards and no instrumentation: passed")
    finally:
        stop(web)
        stop(target)
