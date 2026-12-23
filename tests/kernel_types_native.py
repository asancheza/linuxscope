"""Owned-file DWARF/BTF and protected HTTP checks; no privileges or kernel memory."""
import json
import os
from pathlib import Path
import socket
import subprocess
import tempfile
import time
import urllib.error
import urllib.request


BIN = os.environ.get("LINUXSCOPE_BIN", "/src/target/debug/linuxscope")


def inspect(name, *args):
    return json.loads(subprocess.check_output([BIN, "kernel-type", name, "--json", *args]))


def reject(*args):
    result = subprocess.run([BIN, "kernel-type", *args], capture_output=True, text=True)
    assert result.returncode != 0, (args, result.stdout)
    return result.stderr


def request(port, path, *, method="GET", origin=None):
    headers = {"Origin": origin} if origin else {}
    req = urllib.request.Request(f"http://127.0.0.1:{port}{path}", method=method, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=15) as response:
            return response.status, json.load(response)
    except urllib.error.HTTPError as error:
        return error.code, error.read().decode()


with tempfile.TemporaryDirectory(prefix="linuxscope-types-") as directory:
    root = Path(directory)
    source = root / "layout.c"
    source.write_text("""
#include <stddef.h>
#include <stdio.h>
struct child { long value; };
struct linuxscope_layout {
    char tag;
    struct child *child;
    unsigned int flag:1;
    union { int number; char bytes[4]; } value;
};
struct linuxscope_layout owned;
int main(void) {
    printf("%zu %zu\\n", sizeof(owned), offsetof(struct linuxscope_layout, child));
}
""")
    elf = root / "layout"
    subprocess.run(["cc", "-g", "-O0", str(source), "-o", str(elf)], check=True)
    expected_size, expected_offset = subprocess.check_output([str(elf)], text=True).split()
    report = inspect("linuxscope_layout", "--source", str(elf), "--format", "dwarf")
    assert report["size_bytes"] == expected_size
    member = next(member for member in report["members"] if member["referenced_type"] == "child")
    assert member["offset"] == expected_offset
    assert "NOT verified" in report["source"]["relationship_to_running_kernel"]
    assert report["command"]["successful"] and not report["command"]["output_truncated"]
    btf = root / "layout.btf"
    subprocess.run(["pahole", "--btf_encode_detached", str(btf), str(elf)], check=True)
    btf_report = inspect("linuxscope_layout", "--source", str(btf))
    assert btf_report["size_bytes"] == expected_size
    assert "empty_output=true" in reject("definitely_missing_linuxscope_type", "--source", str(btf))
    malformed = root / "invalid.btf"
    malformed.write_bytes(b"not BTF")
    reject("task_struct", "--source", str(malformed))
    assert "not accepted" in reject("file://not-a-type")

    with socket.socket() as reservation:
        reservation.bind(("127.0.0.1", 0))
        port = reservation.getsockname()[1]
    server = subprocess.Popen(
        [BIN, "web", "--listen", f"127.0.0.1:{port}",
         "--kernel-types-source", str(elf), "--kernel-types-format", "dwarf"],
        stdout=subprocess.DEVNULL, stderr=subprocess.PIPE,
    )
    try:
        for _ in range(100):
            try:
                status, _ = request(port, "/api/capabilities")
                if status == 200:
                    break
            except urllib.error.URLError:
                time.sleep(0.05)
        else:
            raise AssertionError("web server did not become ready")
        status, data = request(port, "/api/kernel-types?name=linuxscope_layout")
        assert status == 200 and data["size_bytes"] == expected_size, (status, data)
        assert request(port, "/api/kernel-types?name=child")[0] == 200
        assert request(port, "/api/kernel-types?name=linuxscope_layout&source=/etc/passwd")[0] == 400
        assert request(port, "/api/kernel-types?name=linuxscope_layout&command=sh")[0] == 400
        assert request(port, "/api/kernel-types?name=--reorganize")[0] == 422
        assert request(port, "/api/kernel-types?name=linuxscope_layout", method="POST")[0] == 405
        assert request(port, "/api/kernel-types?name=linuxscope_layout", origin="https://foreign.example")[0] == 403
    finally:
        server.terminate()
        server.communicate(timeout=10)

if Path("/sys/kernel/btf/vmlinux").is_file():
    reports = {}
    for name in ["task_struct", "mm_struct", "files_struct", "fdtable", "file",
                 "inode", "dentry", "socket", "sock", "sk_buff", "vm_area_struct"]:
        report = inspect(name)
        assert int(report["size_bytes"]) > 0 and report["members"], name
        assert report["source"]["path"] == "/sys/kernel/btf/vmlinux"
        assert "Standard running-kernel BTF" in report["source"]["relationship_to_running_kernel"]
        reports[name] = report
    output = os.environ.get("LINUXSCOPE_KERNEL_TYPE_RECORDING")
    if output:
        Path(output).write_text(json.dumps(reports, indent=2) + "\n")
    print(f"Kernel types: owned DWARF/BTF, HTTP protections and {len(reports)} actual kernel layouts passed.")
else:
    print("Kernel types: owned DWARF/BTF and HTTP protections passed; running-kernel BTF unavailable.")
