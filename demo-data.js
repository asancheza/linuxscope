"use strict";

// Fixed educational fixtures. They are never substituted for a failed live request.
window.LinuxScopeDemo = (() => {
  const rows = [
    [1, 0, "systemd", "S", 1, 14680064, 42],
    [612, 1, "systemd-journald", "S", 1, 33554432, 27],
    [840, 1, "sshd", "S", 1, 12582912, 8],
    [1024, 1, "nginx", "S", 4, 50331648, 34],
    [1802, 1, "postgres", "S", 6, 805306368, 51],
    [2481, 1, "api-server", "S", 8, 536870912, 12],
    [2604, 2481, "worker", "R", 4, 201326592, 9],
    [3012, 1, "redis-server", "S", 4, 134217728, 16],
    [4200, 840, "bash", "S", 1, 8388608, 4],
    [4208, 4200, "linuxscope", "R", 3, 25165824, 11],
  ];
  const processes = rows.map(([pid, parent_pid, name, state, threads, rss_bytes, fd_count]) => ({
    pid, parent_pid, name, state, threads, rss_bytes, fd_count, start_ticks: pid * 13 + 99,
  }));
  const descriptor = (fd, target, kind, inode, position = "0", unlinked = false) => ({
    fd, target, kind, inode: String(inode), position, device: kind === "socket" ? "9" : "2049",
    flags_octal: "02100002", mount_id: "31", unlinked,
  });
  const apiDescriptors = [
    descriptor(0, "/dev/null", "file", 5),
    descriptor(1, "pipe:[91020]", "pipe", 91020),
    descriptor(2, "pipe:[91021]", "pipe", 91021),
    descriptor(3, "/var/log/demo-api/access.log (deleted)", "file", 8421, "18432000", true),
    descriptor(4, "socket:[92104]", "socket", 92104),
    descriptor(5, "socket:[92105]", "socket", 92105),
    descriptor(6, "anon_inode:[eventpoll]", "anonymous", 1066),
    descriptor(7, "/etc/demo-api/config.toml", "file", 8422, "224"),
    descriptor(8, "/var/log/demo-api/access.log (deleted)", "file", 8421, "18432000", true),
    descriptor(9, "socket:[92109]", "socket", 92109),
    descriptor(10, "anon_inode:[eventfd]", "anonymous", 1066),
    descriptor(11, "/var/lib/demo-api/cache.db", "file", 8424, "4096"),
  ];

  function graph(process, descriptors) {
    const processId = `process:${process.pid}:${process.start_ticks}`;
    const nodes = [{ id: processId, kind: "process", label: `${process.name} (${process.pid})` }];
    const edges = [];
    const seen = new Set();
    for (const fd of descriptors) {
      const fdId = `${processId}:fd:${fd.fd}`;
      const objectId = fd.kind === "anonymous" ? `${fdId}:anonymous-target` : `object:${fd.device}:${fd.inode}`;
      nodes.push({ id: fdId, kind: "descriptor", label: `FD ${fd.fd}` });
      edges.push({ from: processId, to: fdId, relation: "has_descriptor" });
      if (!seen.has(objectId)) {
        seen.add(objectId);
        nodes.push({ id: objectId, kind: fd.kind, label: `${fd.target} (dev ${fd.device}, inode ${fd.inode})` });
      }
      edges.push({ from: fdId, to: objectId, relation: "observed_target_not_ofd_identity" });
    }
    return { nodes, edges, note: "Illustrative target relationships. OFD sharing is unknown, even when offsets match." };
  }

  function inspection(pid) {
    const process = processes.find((p) => p.pid === pid);
    if (!process) throw new Error(`PID ${pid} is not in the demo dataset`);
    const descriptors = pid === 2481 ? apiDescriptors : Array.from({ length: process.fd_count }, (_, fd) => {
      if (fd < 3) return descriptor(fd, fd ? `pipe:[${pid * 100 + fd}]` : "/dev/null",
        fd ? "pipe" : "file", fd ? pid * 100 + fd : 5);
      return descriptor(fd, `/var/lib/demo/${process.name}/resource-${fd}`, "file", pid * 100 + fd, String(fd * 128));
    });
    return {
      process, descriptors, executable: `/usr/bin/${process.name}`, fd_soft_limit: "1024",
      sockets: pid === 2481 ? [
        { fd: 4, inode: "92104", protocol: "tcp", local: "127.0.0.1:8080", remote: "0.0.0.0:0", state: "LISTEN" },
        { fd: 5, inode: "92105", protocol: "tcp", local: "127.0.0.1:8080", remote: "127.0.0.1:51234", state: "ESTABLISHED" },
        { fd: 9, inode: "92109", protocol: "tcp", local: "127.0.0.1:48216", remote: "127.0.0.1:5432", state: "ESTABLISHED" },
      ] : [],
      graph: graph(process, descriptors), warnings: [],
    };
  }

  return {
    defaultPid: 2481,
    snapshot(pid) {
      return structuredClone({
        schema_version: 1, captured_unix_ms: 1797970560000,
        system: {
          hostname: "demo-linux", kernel: "6.8.0 (illustrative)", uptime_seconds: 259842,
          load_average: [0.84, 0.66, 0.57], memory_total_bytes: 17179869184,
          memory_available_bytes: 10995116278,
        },
        processes, selected: pid == null ? null : inspection(pid), warnings: [],
      });
    },
    explanation: `A file descriptor is an index in a process's descriptor table.
An open file description is a kernel object that holds an offset and file status flags.
An inode represents a filesystem object, not its name.

open(path) twice creates two OFDs, usually referencing the same inode.
dup(fd) creates a descriptor referencing the same OFD.
fork() inherits descriptors that reference the same OFDs as the parent.
FD_CLOEXEC is per descriptor, not a shared OFD status flag.

unlink(path) removes a directory entry. Other hard links and open references
may keep the inode and data alive.

Inode numbers need filesystem/device identity. Matching inode, position and
flags DOES NOT prove OFD sharing. The resource explorer does not infer OFDs.
Anonymous kernel objects may also share device/inode pairs.

The browser playground is a controlled simulation, not kernel instrumentation.
Run the CLI lab on Linux to observe real open/dup/fork/unlink behavior.
No GitHub Pages page can inspect the processes or kernel on your computer.`,
  };
})();
