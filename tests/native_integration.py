"""Owned-process integration checks; run only in the isolated Docker test stage."""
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
    "Use the documented isolated Docker validation command, never host capture/tracing."
BINARY = "/src/target/release/linuxscope"


def command(*args, ok=True):
    result = subprocess.run([BINARY, *map(str, args)], capture_output=True, text=True, timeout=15)
    if ok:
        assert result.returncode == 0, (args, result.stderr, result.stdout)
    return result


def port():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


def request(base, path, body=None, status=200):
    data = None if body is None else json.dumps(body).encode()
    req = urllib.request.Request(base + path, data=data,
                                 headers={"Content-Type": "application/json"} if body is not None else {})
    try:
        response = urllib.request.urlopen(req, timeout=10)
    except urllib.error.HTTPError as error:
        response = error
    with response:
        payload = response.read()
        assert response.status == status, (path, response.status, payload)
        if response.headers.get_content_type() == "application/vnd.tcpdump.pcap":
            return payload
        return json.loads(payload)


def stop(process):
    if process.poll() is None:
        process.send_signal(signal.SIGINT)
        try:
            process.wait(timeout=10)
        except subprocess.TimeoutExpired:
            process.kill()
            process.wait()
            raise


with tempfile.TemporaryDirectory(prefix="linuxscope-integration-") as directory:
    root = Path(directory)
    (root / "data").mkdir()
    (root / "data" / "sparse").write_bytes(b"owned")
    with (root / "data" / "sparse").open("r+b") as output:
        output.truncate(1024 * 1024)
    (root / "data" / "escape").symlink_to("/etc")
    target_port = port()
    target_code = """
import ctypes, os, socket, sys
ctypes.CDLL(None).prctl(0x59616d61, -1, 0, 0, 0)
held = open(sys.argv[2], "w+b")
held.write(b"owned open-deleted evidence"); held.flush(); os.unlink(sys.argv[2])
s = socket.socket(); s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
s.bind(("127.0.0.1", int(sys.argv[1]))); s.listen()
print("ready", flush=True)
while True:
    c, _ = s.accept()
    c.recv(4096)
    c.sendall(b"HTTP/1.1 200 OK\\r\\nContent-Length: 2\\r\\nConnection: close\\r\\n\\r\\nOK")
    c.close()
"""
    target = subprocess.Popen(["python3", "-u", "-c", target_code, str(target_port), str(root / "held")],
                              stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    web = None
    try:
        assert target.stdout.readline().strip() == "ready"
        report = json.loads(command("memory", "--pid", target.pid, "--json", "--interval-ms", 50).stdout)
        assert report["process_start_ticks"] and report["regions"]["regions"]
        assert float(report["fault_rates"]["interval_ms"]) >= 50
        resolver = json.loads(command("resolver", target.pid).stdout)
        assert resolver["context"]["process"]["start_ticks"] == report["process_start_ticks"]
        assert "NOT an observed timeline" in resolver["possible_resolution_path"][0]
        boot = json.loads(command("boot").stdout)
        assert boot["boot_id"] and boot["pid1"]["process"]["pid"] == 1
        assert boot["stages"]
        listing = json.loads(command("files", "--root", root / "data").stdout)
        assert any(entry["name"] == "sparse" for entry in listing["entries"])
        scan = json.loads(command("files", "--root", root / "data", ".", "--scan").stdout)
        assert int(scan["apparent_bytes"]) >= 1024 * 1024
        assert int(scan["allocated_bytes"]) < int(scan["apparent_bytes"])
        assert command("files", "--root", root / "data", "../", ok=False).returncode != 0
        assert command("files", "--root", root / "data", "escape", ok=False).returncode != 0
        io = json.loads(command("io", target.pid, "--interval-ms", 50).stdout)
        assert io["open_deleted"]["descriptors"]
        assert io["io"]["process_start_ticks"] == report["process_start_ticks"]
        cli_capture = subprocess.Popen([BINARY, "capture", str(target.pid), "--duration-ms", "700",
                                        "--pcap", str(root / "owned.pcap")],
                                       stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
        try:
            time.sleep(0.2)
            with urllib.request.urlopen(f"http://127.0.0.1:{target_port}/cli-capture") as response:
                assert response.read() == b"OK"
            stdout, stderr = cli_capture.communicate(timeout=10)
            assert cli_capture.returncode == 0, (stdout, stderr)
            assert json.loads(stdout)["packets"]
            assert (root / "owned.pcap").stat().st_mode & 0o777 == 0o600
        finally:
            stop(cli_capture)
        cli_trace = subprocess.Popen([BINARY, "trace", str(target.pid), "--duration-ms", "10000"],
                                     stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
        try:
            time.sleep(0.25)
            with urllib.request.urlopen(f"http://127.0.0.1:{target_port}/cli-trace") as response:
                assert response.read() == b"OK"
            cli_trace.send_signal(signal.SIGINT)
            stdout, stderr = cli_trace.communicate(timeout=10)
            assert cli_trace.returncode == 0, (stdout, stderr)
            assert json.loads(stdout)["events"]
            assert target.poll() is None
        finally:
            stop(cli_trace)
        cli_perf = subprocess.Popen([BINARY, "trace", str(target.pid), "--backend", "perf-stat",
                                    "--duration-ms", "1000"],
                                   stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
        try:
            time.sleep(0.2)
            for _ in range(20):
                with urllib.request.urlopen(f"http://127.0.0.1:{target_port}/cli-perf") as response:
                    assert response.read() == b"OK"
                time.sleep(0.01)
            stdout, stderr = cli_perf.communicate(timeout=10)
            perf = json.loads(stdout)
            if cli_perf.returncode == 0:
                assert perf["state"] == "completed", perf
                assert any(counter["event"].split(":")[0] == "task-clock" and counter["value"] is not None
                           for counter in perf["counters"]), perf
            else:
                assert cli_perf.returncode == 1 and perf["state"] == "failed", (stdout, stderr)
                assert not perf["counters"], perf
                assert any("No permission to enable task-clock event" in item
                           for item in perf["diagnostics"]), perf
                assert "trace failed" in stderr
                print("OBSERVED LIMIT: kernel denied legacy perf-stat task-clock; explicit failure/no substitute counters.")
        finally:
            stop(cli_perf)

        web_port = port()
        base = f"http://127.0.0.1:{web_port}"
        web = subprocess.Popen([BINARY, "web", "--listen", f"127.0.0.1:{web_port}",
                                "--storage-root", str(root / "data"), "--enable-capture", "--enable-tracing"],
                               stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True)
        for _ in range(100):
            try:
                request(base, "/api/capabilities")
                break
            except urllib.error.URLError:
                time.sleep(0.05)
        else:
            raise AssertionError("web server did not become ready")
        identity = {"pid": target.pid, "start_ticks": report["process_start_ticks"]}
        assert request(base, "/api/traffic") is None
        assert request(base, "/api/trace") is None
        assert request(base, f"/api/resolver?pid={target.pid}&start_ticks={identity['start_ticks']}")["context"]["process"]["pid"] == target.pid
        request(base, f"/api/resolver?pid={target.pid}&start_ticks=0", status=422)
        request(base, "/api/boot?unit=not-a-service", status=422)
        assert request(base, "/api/boot")["boot_id"] == boot["boot_id"]
        assert request(base, "/api/storage/browse?path=.")["entries"]
        request(base, "/api/storage/browse?path=..", status=422)
        request(base, "/api/storage/scan", {"path": "escape"}, status=422)
        assert request(base, "/api/storage/scan", {"path": "."})["apparent_bytes"] == scan["apparent_bytes"]
        request(base, "/api/traffic/start", {**identity, "start_ticks": "0", "duration_ms": 1000}, status=422)
        capture = request(base, "/api/traffic/start", {**identity, "duration_ms": 1500})
        assert capture["status"] == "running"
        request(base, "/api/traffic/pcap", status=422)
        with urllib.request.urlopen(f"http://127.0.0.1:{target_port}/owned") as response:
            assert response.read() == b"OK"
        time.sleep(0.1)
        capture = request(base, "/api/traffic/stop", {})
        assert capture["packets"] and capture["status"] == "stopped"
        assert any(layer["name"].lower() == "http" for packet in capture["packets"] for layer in packet["layers"])
        pcap = request(base, "/api/traffic/pcap")
        assert pcap[:4] == b"\xd4\xc3\xb2\xa1" and len(pcap) > 24
        assert request(base, "/api/traffic") == capture
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as dns_server:
            dns_server.bind(("127.0.0.1", 53))
            dns_server.settimeout(2)
            endpoint = {"address": "127.0.0.1", "port": dns_server.getsockname()[1], "protocol": "udp"}
            request(base, "/api/traffic/start", {**identity, "duration_ms": 1500, "endpoint": endpoint})
            query = b"\x12\x34\x01\x00\x00\x01\x00\x00\x00\x00\x00\x00\x07example\x04test\x00\x00\x01\x00\x01"
            with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as new_client:
                new_client.settimeout(2)
                new_client.sendto(query, ("127.0.0.1", endpoint["port"]))
                received, address = dns_server.recvfrom(1024)
                assert received == query
                dns_server.sendto(query[:2] + b"\x81\x80" + query[4:], address)
                assert new_client.recv(1024)
            for _ in range(100):
                capture = request(base, "/api/traffic")
                if capture["packets"]:
                    break
                time.sleep(0.01)
            capture = request(base, "/api/traffic/stop", {})
            assert capture["scope"] == "namespace_endpoint" and capture["sockets"] == []
            assert capture["packets"], capture
            assert all(packet["matched_socket_inodes"] == [] for packet in capture["packets"])
            assert any(layer["name"] == "dns" for packet in capture["packets"] for layer in packet["layers"])

        trace = request(base, "/api/trace/start", {**identity, "backend": "strace", "tids": [], "duration_ms": 1000})
        assert trace["state"] == "running"
        for _ in range(100):
            trace = request(base, "/api/trace")
            if target.pid in trace["attached_tids"]:
                break
            assert trace["state"] == "running", trace
            time.sleep(0.01)
        else:
            raise AssertionError(("strace did not confirm attachment", trace))
        with urllib.request.urlopen(f"http://127.0.0.1:{target_port}/traced") as response:
            assert response.read() == b"OK"
        time.sleep(0.15)
        trace = request(base, "/api/trace/stop", {})
        assert trace["state"] == "completed", trace
        assert trace["events"] and trace["timeline"], trace
        assert request(base, "/api/trace") == trace
        assert target.poll() is None
        pid_io = request(base, f"/api/storage/process?pid={target.pid}&start_ticks={identity['start_ticks']}")
        assert pid_io["open_deleted"]["descriptors"]
        request(base, f"/api/storage/process?pid={target.pid}&start_ticks=0", status=422)
        request(base, "/api/traffic/start", {**identity, "duration_ms": 10000})
        request(base, "/api/trace/start", {**identity, "backend": "strace", "tids": [], "duration_ms": 10000})
        web.send_signal(signal.SIGTERM)
        assert web.wait(timeout=10) == 0
        assert target.poll() is None
        assert "TracerPid:\t0" in Path(f"/proc/{target.pid}/status").read_text()
        print("PASS: actual CLI/HTTP boot/resolver, advanced memory/rooted storage, process capture/PCAP, new-socket namespace DNS, strace timeline, software perf counters or explicit kernel permission denial, identity/frozen guards and Ctrl-C/SIGTERM cleanup.")
    finally:
        if web is not None:
            stop(web)
        stop(target)
