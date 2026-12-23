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
    health(pid) {
      const selected = pid == null ? null : inspection(pid);
      const captured = "1797970560000";
      const mount = this.storage().mounts[0];
      const freePercent = Number(mount.free_inodes) / Number(mount.total_inodes) * 100;
      const evidence = (source, scope, values, interval_ms = null) => ({
        source: `ILLUSTRATIVE FIXTURE / ${source}`, scope, values, observed_unix_ms: captured, interval_ms,
      });
      const inodeEvidence = evidence("same Storage Explorer fixture, not statvfs", "demo mount / · device 252:1", {
        total_inodes: mount.total_inodes, free_inodes: mount.free_inodes,
        free_percent: freePercent.toFixed(2), policy_remaining_percent_lte: "5",
        warning_policy: "valid inode accounting; remaining <= total / 20; not exhaustion",
        available_bytes: mount.available_bytes, free_bytes: mount.free_bytes,
      });
      const observations = [inodeEvidence];
      const findings = [{
        id: "demo-inode-headroom", severity: "warning", concept_id: "inodes",
        title: "Illustrative / filesystem: low inode headroom, blocks still available",
        evidence: [inodeEvidence],
        interpretation: `${mount.free_inodes} of ${mount.total_inodes} inodes remain (${freePercent.toFixed(2)}%). This example meets the native <=5% headroom policy, not exhaustion.`,
        hypotheses: ["Many small files can consume inode slots before data blocks; this fixture does not establish a cause."],
        limitations: ["No write failure, file inventory, quota query or trend is observed.", "A positive inode count is not inode exhaustion."],
        next_steps: ["Compare free inodes and available blocks on this same filesystem; inspect the related concept and guided case."],
        do_not: ["Do not delete files or run recursive scans from this warning."],
      }];
      if (selected) {
        const deleted = selected.descriptors.filter((fd) => fd.unlinked);
        const observed = evidence("same descriptor fixture, not procfs", `demo PID ${pid} / start ${selected.process.start_ticks}`, {
          descriptor_count: String(selected.descriptors.length), fd_soft_limit: selected.fd_soft_limit,
          deleted_descriptor_count: String(deleted.length),
          deleted_descriptor_numbers: deleted.map((fd) => fd.fd).join(", "),
          reclaimable_bytes: "Unknown; no invented byte estimate",
        });
        observations.push(observed);
        if (deleted.length) findings.push({
          id: "demo-deleted-open", severity: "info", concept_id: "deleted-open",
          title: "Illustrative process still references an unlinked file",
          evidence: [observed], interpretation: "FDs 3 and 8 reference the same deleted device/inode target. Unlink removes a name, not all open references.",
          hypotheses: ["Log rotation is a possible explanation, not an observed event."],
          limitations: ["Matching inode/offset does not prove a shared OFD.", "The fixture does not measure allocated or reclaimable bytes."],
          next_steps: ["Inspect the existing descriptor rows and compare device/inode identity."],
          do_not: ["Do not close descriptors, restart processes or infer recoverable bytes."],
        });
      }
      const ids = ["inodes", "space-quotas", "deleted-open", "fd-ofd", "memory", "cpu", "io", "tcp", "process-states", "permissions"];
      return structuredClone({
        schema_version: 1, captured_unix_ms: captured, interval_ms: 200,
        target: selected ? { pid, start_ticks: String(selected.process.start_ticks), pid_namespace: "illustrative", network_namespace: "illustrative" } : null,
        findings, observations,
        coverage: ids.map((concept_id) => ({
          concept_id, scope: "Fixed illustrative fixture, not native collection",
          status: ["inodes", "space-quotas"].includes(concept_id) ? "partial"
            : ["deleted-open", "fd-ofd", "tcp"].includes(concept_id) ? (selected ? "partial" : "not_selected")
              : concept_id === "permissions" ? "unknown" : "unsupported",
          detail: ["inodes", "space-quotas"].includes(concept_id)
            ? "Existing mount fixture only. Quotas and actual errno evidence are not collected."
            : ["deleted-open", "fd-ofd", "tcp"].includes(concept_id)
              ? (selected ? "Selected-process fixture only. No live kernel or historical trace evidence." : "Select an illustrative process for its existing descriptor/socket fixture.")
              : "This demo health report makes no assessment in this category. Guided cases remain static educational content.",
        })),
        limitations: ["No host is contacted. All values are fixed illustrative data shared with existing demo panels.",
          "The ten guided investigations are not ten detected incidents. Partial coverage is not healthy."],
      });
    },
    resolver(pid) {
      const process = processes.find((entry) => entry.pid === pid);
      if (!process) throw new Error(`PID ${pid} is not in the demo dataset`);
      const ns = { device: "4", inode: "4026531840" };
      return structuredClone({
        schema_version: 1,
        context: { process: { pid, name: process.name, start_ticks: String(process.start_ticks) }, root: { device: "2049", inode: "2" }, mount_namespace: ns, network_namespace: ns, pid_namespace: ns },
        nsswitch: { path: "/etc/nsswitch.conf", text: "# Illustrative fixture only\nhosts: files resolve [!UNAVAIL=return] dns\n" },
        hosts: { path: "/etc/hosts", text: "# Illustrative fixture only\n127.0.0.1 localhost\n" },
        resolv_conf: { path: "/etc/resolv.conf", text: "# Illustrative fixture only\nnameserver 127.0.0.53\nsearch example.test\n" },
        hosts_policy: [{ service: "files", actions: [] }, { service: "resolve", actions: ["[!UNAVAIL=return]"] }, { service: "dns", actions: [] }],
        hosts_entries: [{ address: "127.0.0.1", names: ["localhost"] }],
        resolver: { nameservers: ["127.0.0.53"], search: ["example.test"], domain: null, options: [] },
        possible_resolution_path: ["Illustrative configuration/explanation, NOT an observed timeline.", "NSS may consult files, caches or a resolver; applications may ignore these files."],
        limitations: ["No DNS query or dynamic NSS/library observation. Wire DNS does not prove a getaddrinfo call.", "Fresh DNS sockets can be missed by initial-process-socket capture; namespace endpoint scope is broader and not PID attribution."],
        warnings: ["Illustrative resolver fixture; no files were read."],
      });
    },
    boot(unit) {
      if (unit && unit !== "example.service") throw new Error("The illustrative demo includes only example.service.");
      const process = processes.find((entry) => entry.pid === 2481);
      return structuredClone({
        schema_version: 1, scope: "ILLUSTRATIVE boot evidence map; not your host or a GRUB recording.",
        boot_id: "00000000-0000-0000-0000-000000000001", boot_unix_seconds: 1797710718,
        uptime_seconds: 259842, kernel_release: "6.8.0 (illustrative)", kernel_cmdline: "(illustrative; no host command line)",
        pid1: { process: { pid: 1, start_ticks: "112", name: "systemd" }, executable: "/usr/lib/systemd/systemd", pid_namespace: { device: "4", inode: "4026531840" }, mount_namespace: null },
        stages: [
          { stage: "Firmware / GRUB", availability: "unavailable", detail: "No GRUB execution recording or measured timing is provided by this fixture.", sources: [] },
          { stage: "Kernel", availability: "observed (illustrative)", detail: "Illustrative current-kernel identity; not a historical execution trace.", sources: ["/proc/cmdline", "/proc/uptime"] },
          { stage: "PID1 / services", availability: "observed (illustrative)", detail: "Illustrative namespace PID1. In a real container this need not be the host init.", sources: ["/proc/1/stat"] },
        ],
        systemd_timing: null, critical_chain: null, current_boot_journal: null, kernel_log: null,
        selected_unit: unit ? { name: unit, properties: { Description: "Illustrative API service" }, command: null, main_pid: process.pid, main_process: { pid: process.pid, start_ticks: String(process.start_ticks), name: process.name }, main_process_cgroup_verified: true } : null,
        limitations: ["Illustrative fixture only; earlier boot stages and systemd logs are not fabricated.", "No service operation or boot configuration edit is available."],
        warnings: ["Illustrative data; no boot commands or host reads occurred."],
      });
    },
    memory(pid) {
      const process = pid == null ? null : processes.find((p) => p.pid === pid);
      if (pid != null && !process) throw new Error(`PID ${pid} is not in the demo dataset`);
      const rss = BigInt(process?.rss_bytes ?? 0);
      return structuredClone({
        pid, process_start_ticks: process ? String(process.start_ticks) : null,
        host_bytes: { MemTotal: "17179869184", MemAvailable: "10995116278", MemFree: "4294967296",
          Cached: "4294967296", SReclaimable: "536870912", AnonPages: "4294967296",
          SwapTotal: "2147483648", SwapFree: "2147483648", Dirty: "40960", Slab: "805306368" },
        process_bytes: process ? { VmSize: String(rss * 4n), VmRSS: String(rss),
          RssAnon: String(rss * 3n / 4n), RssFile: String(rss / 4n), VmSwap: "0" } : null,
        rollup_bytes: process ? { Rss: String(rss), Pss: String(rss * 7n / 8n),
          Private_Dirty: String(rss * 3n / 4n), Shared_Clean: String(rss / 4n), Swap: "0" } : null,
        mappings: process ? [
          { start: "0x555555554000", end: "0x555555564000", size_bytes: "65536", permissions: "r-xp",
            offset: "0x2000", device: "08:01", inode: "8420", path: `/usr/bin/${process.name}`, kind: "file-backed" },
          { start: "0x555555800000", end: "0x555555a00000", size_bytes: "2097152", permissions: "rw-p",
            offset: "0x0", device: "00:00", inode: "0", path: "[heap]", kind: "brk heap" },
          { start: "0x7ffffffde000", end: "0x7ffffffff000", size_bytes: "135168", permissions: "rw-p",
            offset: "0x0", device: "00:00", inode: "0", path: "[stack]", kind: "main stack" },
        ] : null,
        pressure: { some: { avg10: 0.12, avg60: 0.08, avg300: 0.03, total_us: "120000" }, full: { avg10: 0, avg60: 0, avg300: 0, total_us: "2000" } },
        cgroup: process ? { version: "v2 (illustrative)", membership_path: "/demo.slice",
          bytes: { "memory.current": String(rss * 2n), "memory.max": "1073741824", "memory.high": "max", "memory.swap.current": "0" },
          events: { low: "0", high: "0", max: "0", oom: "0", oom_kill: "0" }, note: "Illustrative cgroup, not host-wide memory." } : null,
        fault_rates: process ? { interval_ms: 200, minor_faults: "4", major_faults: "0", minor_per_second: 20, major_per_second: 0 } : null,
        regions: process ? { partial: true, warnings: ["Representative illustrative region only; not a complete process."],
          regions: [{ mapping: { start: "0x555555800000", end: "0x555555a00000", size_bytes: "2097152", path: "[heap]", permissions: "rw-p" },
            bytes: { Rss: "1048576", Pss: "1048576", Private_Dirty: "1048576", Shared_Clean: "0" } }] } : null,
        warnings: ["Fixed illustrative memory data; mappings are representative, not a complete address space."],
        note: "Illustrative memory values, not your machine. Virtual size is not resident RAM. RSS includes shared pages; PSS apportions them. Cached/reclaimable counters overlap. [heap] does not include every allocation, and [stack] usually identifies only the main stack. Rollup values are process-wide; per-region values and cgroup/PSI/faults are separate illustrative examples. No memory contents or allocation stacks.",
      });
    },
    storage() {
      const activity = {
        read_iops: 100, write_iops: 40, read_bytes_per_second: 409600, write_bytes_per_second: 163840,
        mean_read_ms: 1.8, mean_write_ms: 2.4, average_queue: 0.3, in_flight: 2,
      };
      return structuredClone({
        interval_ms: 200,
        mounts: [
          { device: "252:1", root: "/", mountpoint: "/", fs_type: "ext4", source: "/dev/vda1", read_only: false,
            total_bytes: "107374182400", free_bytes: "21474836480", available_bytes: "19327352832",
            total_inodes: "6553600", free_inodes: "234567", capacity_note: null },
          { device: "0:20", root: "/", mountpoint: "/run", fs_type: "tmpfs", source: "tmpfs", read_only: false,
            total_bytes: "1073741824", free_bytes: "1063256064", available_bytes: "1063256064",
            total_inodes: "100000", free_inodes: "99900", capacity_note: null },
        ],
        devices: [{ name: "vda", device: "252:0", ...activity }, { name: "vda1", device: "252:1", ...activity }],
        warnings: ["Fixed illustrative storage activity, not your disks. vda and vda1 overlap."],
        note: "Mount-namespace filesystems and kernel block-device activity are different scopes. Partitions, stacked devices and repeated mounts overlap; do not sum all rows. Latency is a completed-read/write mean, not a percentile. No recursive directory scan or file contents are read. Network/FUSE/unknown capacity queries are skipped. Kernel counters are not a container's quota.",
      });
    },
    binary(pid) {
      const process = processes.find((p) => p.pid === pid);
      if (!process) throw new Error(`PID ${pid} is not in the demo dataset`);
      return structuredClone({
        path: `/usr/bin/${process.name}`, pid, process_start_ticks: String(process.start_ticks),
        file_bytes: 131072, class: "ELF64", byte_order: "little-endian", architecture: "x86_64",
        elf_type: "ET_DYN (PIE or shared object)", entry: "0x2380",
        interpreter: "/lib64/ld-linux-x86-64.so.2", needed_libraries: ["libc.so.6"],
        static_symbol_entries: 0, dynamic_symbol_entries: 122,
        segments: [
          { kind: "LOAD", permissions: "R--", offset: "0x0", virtual_address: "0x0", file_bytes: "8192", memory_bytes: "8192" },
          { kind: "LOAD", permissions: "R-X", offset: "0x2000", virtual_address: "0x2000", file_bytes: "65536", memory_bytes: "65536" },
          { kind: "LOAD", permissions: "RW-", offset: "0x12000", virtual_address: "0x12000", file_bytes: "4096", memory_bytes: "8192" },
        ],
        sections: [
          { name: ".text", address: "0x2380", offset: "0x2380", size_bytes: "32768" },
          { name: ".data", address: "0x12000", offset: "0x12000", size_bytes: "4096" },
          { name: ".bss", address: "0x13000", offset: "0x13000", size_bytes: "4096" },
        ],
        note: "Illustrative ELF layout only; no file was parsed or executed by this demo. ELF entry is not necessarily main or the first runtime instruction: the interpreter may run first. Runtime addresses may include a load bias. .bss occupies memory but has no corresponding initialized file contents.",
      });
    },
    cpu(pid) {
      const process = pid == null ? null : processes.find((p) => p.pid === pid);
      if (pid != null && !process) throw new Error(`PID ${pid} is not in the demo dataset`);
      const cpus = [25, 15, 12, 8, 99, 10, 90, 20].map((busy, i) => ({
        name: `cpu${i}`, busy_percent: busy, user_percent: busy * 0.8, system_percent: busy * 0.2,
        idle_percent: 100 - busy, iowait_percent: 0, steal_percent: 0,
      }));
      const aggregate = { name: "cpu" };
      for (const key of ["busy_percent", "user_percent", "system_percent", "idle_percent", "iowait_percent", "steal_percent"]) {
        aggregate[key] = cpus.reduce((sum, cpu) => sum + cpu[key], 0) / cpus.length;
      }
      return structuredClone({
        captured_unix_ms: 1797970560000, interval_ms: 200, logical_cpus: cpus.length,
        cpus: [aggregate, ...cpus], context_switches_per_second: 1240, pid,
        process_start_ticks: process ? String(process.start_ticks) : null,
        threads: process ? Array.from({ length: process.threads }, (_, index) => {
          const cpu = pid === 2481 ? [0.2, 98, 85.7, 0.1, 0.4, 0.3, 0.2, 0.1][index] : index ? 0 : 2;
          return {
            tid: process.pid + index, start_ticks: String(process.start_ticks + index),
            name: index ? `worker-${index}` : process.name, state: cpu > 80 ? "R" : "S",
            cpu_percent: cpu, last_cpu: index === 1 ? 4 : index === 2 ? 6 : index % 8,
            allowed_cpus: "0-7", nice: 0, voluntary_switches_per_second: index ? 12 : 42,
            involuntary_switches_per_second: cpu > 80 ? 8 : 0,
            wait_channel: cpu > 80 ? null : index ? "futex_wait_queue" : "do_epoll_wait",
          };
        }) : null,
        warnings: ["Fixed illustrative CPU/thread sample, not observed kernel activity."],
      });
    },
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
