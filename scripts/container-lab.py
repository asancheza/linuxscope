"""Fixed, bounded LinuxScope workloads. Executed only inside a disposable container."""
import errno
import fcntl
import json
import os
import resource
import signal
import socket
import struct
import sys
import time


def emit(event, **evidence):
    print(json.dumps({"event": event, **evidence}), flush=True)


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def hold(seconds):
    emit("observe", seconds=seconds, pid=os.getpid(),
         scope="container PID/mount/network namespaces, not host PIDs")
    time.sleep(seconds)


def fd_exhaustion(seconds):
    soft, hard = resource.getrlimit(resource.RLIMIT_NOFILE)
    require(soft == 64 and hard == 64, "expected container RLIMIT_NOFILE=64")
    descriptors = []
    try:
        while True:
            try:
                descriptors.append(os.open("/dev/null", os.O_RDONLY))
            except OSError as error:
                require(error.errno == errno.EMFILE, f"expected EMFILE, got {error}")
                emit("fd-exhaustion", errno=error.errno, soft_limit=soft,
                     opened=len(descriptors), highest_fd=max(descriptors))
                require(max(descriptors) == 63, "did not exhaust allocatable descriptor numbers")
                break
        hold(seconds)
    finally:
        for fd in descriptors:
            os.close(fd)
    probe = os.open("/dev/null", os.O_RDONLY)
    reopened_fd = probe
    os.fstat(probe)
    os.close(probe)
    emit("recovered", open_succeeded=True, released=len(descriptors), reopened_fd=reopened_fd)


def zombies(seconds):
    child = os.fork()
    if child == 0:
        os._exit(23)
    try:
        deadline = time.monotonic() + 3
        state = ""
        while time.monotonic() < deadline:
            with open(f"/proc/{child}/stat") as source:
                state = source.read().rsplit(")", 1)[1].split()[0]
            if state == "Z":
                break
            time.sleep(0.02)
        require(state == "Z", "child did not reach observed Z state")
        emit("zombie", child_pid=child, parent_pid=os.getpid(), state=state,
             explanation="exited child retains wait status; it no longer executes")
        hold(seconds)
    finally:
        waited, status = os.waitpid(child, 0)
    require(waited == child and os.waitstatus_to_exitcode(status) == 23, "unexpected wait status")
    require(not os.path.exists(f"/proc/{child}"), "reaped child still has a proc entry")
    emit("recovered", waited_pid=waited, raw_wait_status=status,
         wait_exit_status=23, proc_entry_exists=False)


def deleted_open(seconds):
    path = "/tmp/linuxscope-unlinked"
    with open(path, "x+b") as source:
        source.write(b"L" * (1024 * 1024))
        source.flush()
        os.fsync(source.fileno())
        os.unlink(path)
        stat = os.fstat(source.fileno())
        source.seek(0)
        byte = source.read(1)
        require(stat.st_nlink == 0 and byte == b"L" and not os.path.exists(path),
                "unlink did not preserve readable open reference")
        emit("deleted-open", fd=source.fileno(), nlink=stat.st_nlink,
             size_bytes=stat.st_size, allocated_blocks_512=stat.st_blocks,
             path_exists=False, read_after_unlink=byte.decode(),
             target=os.readlink(f"/proc/self/fd/{source.fileno()}"))
        hold(seconds)
        fd = source.fileno()
    try:
        os.fstat(fd)
    except OSError as error:
        require(error.errno == errno.EBADF, "unexpected close result")
        close_errno = error.errno
    else:
        raise RuntimeError("closed descriptor remained valid")
    emit("recovered", descriptor_closed=True, closed_fd=fd, close_probe_errno=close_errno,
         boundary="close releases this reference; no claim about host disk reclaimed bytes")


def cpu_stat():
    with open("/sys/fs/cgroup/cpu.stat") as source:
        return {key: int(value) for key, value in (line.split() for line in source)}


def cpu_throttling(seconds):
    with open("/sys/fs/cgroup/cpu.max") as source:
        quota, period = source.read().split()
    require(quota != "max" and int(quota) / int(period) == 0.25,
            "unsupported CPU controller: expected cgroup v2 0.25-CPU quota")
    before = cpu_stat()
    started = time.monotonic()
    cpu_started = time.process_time()
    value = 0
    while time.monotonic() - started < 3:
        value = (value + 1) % 1000003
    wall = time.monotonic() - started
    cpu = time.process_time() - cpu_started
    after = cpu_stat()
    delta = {key: after[key] - before[key] for key in ("nr_periods", "nr_throttled", "throttled_usec")}
    require(delta["nr_throttled"] > 0 and delta["throttled_usec"] > 0,
            "CPU workload produced no interval throttling evidence")
    require(cpu / wall < 0.55, "measured CPU exceeded the bounded quota expectation")
    emit("cpu-throttling", quota_us=int(quota), period_us=int(period),
         wall_seconds=wall, process_cpu_seconds=cpu, interval=delta, before=before, after=after,
         boundary="container-cgroup interval, not individual request attribution")
    hold(seconds)
    quiet_started, quiet_cpu_started = time.monotonic(), time.process_time()
    time.sleep(0.6)
    emit("recovered", busy_loop_stopped=True,
         quiet_wall_seconds=time.monotonic() - quiet_started,
         quiet_cpu_seconds=time.process_time() - quiet_cpu_started,
         boundary="quota remains in place until disposable container exits")


def main():
    family, seconds_text = sys.argv[1:]
    seconds = int(seconds_text)
    require(0 <= seconds <= 20, "hold must be 0..20 seconds")
    require(os.getuid() != 0, "refusing root container workload")
    with open("/proc/self/status") as source:
        status = source.read()
    require("NoNewPrivs:\t1" in status and "CapEff:\t0000000000000000" in status,
            "container must have no new privileges and no effective capabilities")
    with open("/sys/fs/cgroup/memory.max") as source:
        require(source.read().strip() == str(64 * 1024 * 1024),
                "unsupported memory controller: expected memory.max=64 MiB")
    with open("/sys/fs/cgroup/pids.max") as source:
        require(source.read().strip() == "32", "unsupported PID controller: expected pids.max=32")
    with open("/proc/net/dev") as source:
        interfaces = [line.split(":", 1)[0].strip() for line in source if ":" in line]
    # Linux can create inactive fallback tunnel devices even in --network none.
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as probe:
        active = [name for name in interfaces if name != "lo" and
                  struct.unpack_from("H", fcntl.ioctl(
                      probe, 0x8913, struct.pack("256s", name.encode())), 16)[0] & 1]
    require(not active, f"expected no active non-loopback network interfaces, got {active}")
    # Container-side lifetime survives interruption of the host CLI.
    signal.alarm(seconds + 12)
    families = {"fd-exhaustion": fd_exhaustion, "zombies": zombies,
                "deleted-open": deleted_open, "cpu-throttling": cpu_throttling}
    require(family in families, "unsupported lab family")
    emit("started", schema=1, family=family, uid=os.getuid(), pid=os.getpid(),
         deadline_seconds=seconds + 12, native=True, active_non_loopback_interfaces=active)
    # Reserve an inspection window even for --hold 0; the host checks actual Docker controls.
    time.sleep(1)
    families[family](seconds)
    emit("complete", family=family)


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        emit("failed", reason=str(error))
        sys.exit(1)
