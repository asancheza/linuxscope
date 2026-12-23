// Generated from the Rust catalog by scripts/build-health-catalog.mjs.
window.LinuxScopeHealthCatalog = {
  "cases": [
    {
      "concept_id": "inodes",
      "do_not": [
        "Do not delete, restart, kill, close descriptors, flush caches, change quotas/limits/sysctls or broaden privileges automatically. Do not induce failures to test a live system."
      ],
      "evidence": [
        "Valid nonzero total/free inode counters on the exact mount",
        "Separate total/free/available bytes",
        "Existing operation errno and timestamp"
      ],
      "id": "inodes-investigation",
      "interpretation": "Zero inode headroom can explain allocation failure even with free data blocks, but the operation and filesystem must match. Unsupported inode accounting remains unknown.",
      "safe_checks": [
        "df -i -- /exact/mount",
        "df -h -- /exact/mount",
        "stat -- /known/path",
        "Inspect only an explicitly scoped directory; avoid an unbounded recursive scan."
      ],
      "symptom": "Creating tiny files fails although df shows free bytes"
    },
    {
      "concept_id": "space-quotas",
      "do_not": [
        "Do not delete, restart, kill, close descriptors, flush caches, change quotas/limits/sysctls or broaden privileges automatically. Do not induce failures to test a live system."
      ],
      "evidence": [
        "Exact observed errno, path/filesystem and process identity",
        "Free versus available blocks and valid inode counters",
        "Only safe/readable supported quota reports; otherwise explicitly unknown"
      ],
      "id": "space-quotas-investigation",
      "interpretation": "Distinguish inode/data/metadata/reservation pressure from a quota-related error. EDQUOT supports quota investigation but not an invented current quota configuration.",
      "safe_checks": [
        "df -h -- /exact/mount; df -i -- /exact/mount",
        "findmnt -T /known/path",
        "If already permitted and installed, inspect quota -s or filesystem-specific read-only quota reports for the actual UID/group/project.",
        "Correlate existing ENOSPC/EDQUOT evidence with its timestamp, operation and exact filesystem."
      ],
      "symptom": "A write fails with ENOSPC or EDQUOT, or free differs from available"
    },
    {
      "concept_id": "deleted-open",
      "do_not": [
        "Do not delete, restart, kill, close descriptors, flush caches, change quotas/limits/sysctls or broaden privileges automatically. Do not induce failures to test a live system."
      ],
      "evidence": [
        "Selected regular FD metadata nlink=0",
        "Filesystem/device plus inode and FD identity",
        "Application rotation behavior and possible other references"
      ],
      "id": "deleted-open-investigation",
      "interpretation": "An unlinked open object is a retention candidate, not an exclusive reference or reclaimable-byte guarantee. memfd may be intentional.",
      "safe_checks": [
        "Inspect /proc/PID/fd and metadata of a specific FD; verify PID start_ticks.",
        "stat -L -- /proc/PID/fd/FD",
        "If already available, lsof -a -p PID +L1; correlate device/inode and application log rotation behavior."
      ],
      "symptom": "Disk usage stays high after a pathname is removed"
    },
    {
      "concept_id": "fd-ofd",
      "do_not": [
        "Do not delete, restart, kill, close descriptors, flush caches, change quotas/limits/sysctls or broaden privileges automatically. Do not induce failures to test a live system."
      ],
      "evidence": [
        "Existing EMFILE or ENFILE with syscall context",
        "Selected process FD sample and numeric/unlimited soft limit",
        "Separate global file-nr/file-max accounting"
      ],
      "id": "fd-ofd-investigation",
      "interpretation": "Investigate the process limit and global table separately, allowing syscall-specific pipe/inotify/resource exceptions. FD and OFD counts are different.",
      "safe_checks": [
        "cat /proc/PID/limits",
        "ls -l /proc/PID/fd (selected process only)",
        "cat /proc/sys/fs/file-nr /proc/sys/fs/file-max",
        "Correlate existing syscall errno with operation and process lifetime."
      ],
      "symptom": "An application cannot open another descriptor"
    },
    {
      "concept_id": "memory",
      "do_not": [
        "Do not delete, restart, kill, close descriptors, flush caches, change quotas/limits/sysctls or broaden privileges automatically. Do not induce failures to test a live system."
      ],
      "evidence": [
        "MemAvailable, swap and PSI with scope",
        "Finite node memory.max/current and ancestor visibility limits",
        "Same-cgroup interval memory.events changes, fault/swap context",
        "Existing application/kernel evidence if already permitted"
      ],
      "id": "memory-investigation",
      "interpretation": "Separate cache/RSS/reclaim from pressure and OOM. A new counter increment is scoped event evidence; old totals or exit 137 alone do not identify a current OOM victim.",
      "safe_checks": [
        "cat /proc/meminfo; cat /proc/pressure/memory",
        "cat /proc/PID/status; cat /proc/PID/smaps_rollup if permitted",
        "Resolve /proc/PID/cgroup against collector mountinfo before reading cgroup files; do not concatenate untrusted membership paths.",
        "Compare timestamped memory.events and events.local for the same cgroup identity; correlate existing permitted logs and swap/fault intervals."
      ],
      "symptom": "Memory is high, a container stalls or a process exits 137"
    },
    {
      "concept_id": "cpu",
      "do_not": [
        "Do not delete, restart, kill, close descriptors, flush caches, change quotas/limits/sysctls or broaden privileges automatically. Do not induce failures to test a live system."
      ],
      "evidence": [
        "Selected affinity and logical CPU context",
        "Node cpu.max and actual monotonic throttling deltas",
        "CPU PSI, load and lifetime-matched CPU/thread interval"
      ],
      "id": "cpu-investigation",
      "interpretation": "Quota/affinity restrictions can differ from host capacity. Throttling or PSI is more specific than busy CPU; load also includes uninterruptible tasks.",
      "safe_checks": [
        "cat /proc/loadavg; cat /proc/pressure/cpu",
        "Inspect /proc/PID/status Cpus_allowed_list and a bounded /proc/PID/task set.",
        "Use existing CPU/thread interval sampling; keep PID/TID start_ticks.",
        "Resolve cgroup safely; compare cpu.stat counters over time and inspect cpu.max/cpuset.cpus.effective without changing them."
      ],
      "symptom": "A workload is slow despite a low host CPU average"
    },
    {
      "concept_id": "io",
      "do_not": [
        "Do not delete, restart, kill, close descriptors, flush caches, change quotas/limits/sysctls or broaden privileges automatically. Do not induce failures to test a live system."
      ],
      "evidence": [
        "Bounded interval disk completions, mean latency and weighted queue",
        "I/O PSI and exact device scope",
        "Process syscall-interface versus storage-accounting bytes"
      ],
      "id": "io-investigation",
      "interpretation": "Correlate waits with storage and application latency; neither iowait nor D alone proves a slow disk. No operations or reset counters means unavailable interval evidence.",
      "safe_checks": [
        "cat /proc/pressure/io",
        "Read bounded /proc/diskstats twice; use actual interval and 512-byte sectors.",
        "If already permitted, compare /proc/PID/io over a lifetime-matched interval.",
        "Correlate application latency with device/service scope; do not sum overlapping storage layers."
      ],
      "symptom": "Requests stall while iowait or D state is visible"
    },
    {
      "concept_id": "tcp",
      "do_not": [
        "Do not delete, restart, kill, close descriptors, flush caches, change quotas/limits/sysctls or broaden privileges automatically. Do not induce failures to test a live system."
      ],
      "evidence": [
        "Timestamped namespace TCP snapshots",
        "Selected socket FD inode candidates, not exclusive ownership",
        "Repeated lifetime-matched evidence for persistence and existing application failures"
      ],
      "id": "tcp-investigation",
      "interpretation": "TIME_WAIT is often normal. CLOSE_WAIT is a lifecycle clue; prove persistence and application ownership before diagnosing a leak.",
      "safe_checks": [
        "Read /proc/PID/net/tcp and tcp6 within stated row bounds.",
        "Correlate a selected /proc/PID/fd socket inode candidate and network namespace.",
        "If already permitted, ss -tanp; compare repeated timestamped samples and application lifecycle evidence.",
        "Use existing operation errno/workload evidence before diagnosing port or connection exhaustion."
      ],
      "symptom": "Many sockets remain in TIME_WAIT or CLOSE_WAIT"
    },
    {
      "concept_id": "process-states",
      "do_not": [
        "Do not delete, restart, kill, close descriptors, flush caches, change quotas/limits/sysctls or broaden privileges automatically. Do not induce failures to test a live system."
      ],
      "evidence": [
        "Selected PID/TID start_ticks and observed state",
        "Parent PID for Z; permitted wait context for D",
        "Repeated samples if persistence matters"
      ],
      "id": "process-states-investigation",
      "interpretation": "Z is dead-awaiting-parent reaping; D is uninterruptible sleep with multiple possible causes. A single snapshot is neither persistence nor root-cause proof.",
      "safe_checks": [
        "Read /proc/PID/stat and a bounded selected task inventory; retain start_ticks and parent PID.",
        "ps -o pid,ppid,stat,etimes,comm -p PID",
        "If already permitted, inspect /proc/PID/wchan or stack without broadening privileges.",
        "Compare repeated lifetime-matched samples and correlate PSI/storage/application evidence."
      ],
      "symptom": "Z or D appears in process monitoring"
    },
    {
      "concept_id": "permissions",
      "do_not": [
        "Do not delete, restart, kill, close descriptors, flush caches, change quotas/limits/sysctls or broaden privileges automatically. Do not induce failures to test a live system."
      ],
      "evidence": [
        "Actual EACCES/EPERM/EROFS with original operation and timestamp",
        "Target lifetime, UID/GID/capability/namespace context",
        "Exact mount/path permissions, ACL and existing permitted audit evidence"
      ],
      "id": "permissions-investigation",
      "interpretation": "Follow distinct mode/ACL, capability/namespace, MAC/seccomp and read-only policy branches. A denied collector read means unknown visibility, not an application incident.",
      "safe_checks": [
        "Inspect the exact failed operation, timestamp, PID/start_ticks and errno.",
        "namei -l -- /known/path; stat -- /known/path; getfacl -- /known/path if already available",
        "findmnt -T /known/path; inspect existing capability and namespace context.",
        "Read existing permitted audit/application logs for MAC/seccomp evidence; do not trigger failures or write probes."
      ],
      "symptom": "A syscall fails with Permission denied, Operation not permitted or Read-only filesystem"
    }
  ],
  "concepts": [
    {
      "explanation": "A pathname names a directory entry; an inode represents an object within one filesystem/device. Allocating a small file can require an inode even when many data bytes remain. Hard links share an inode; inode numbers alone are not globally unique.",
      "id": "inodes",
      "pitfalls": [
        "Zero/unsupported inode totals mean unknown accounting, not 100% full.",
        "A single low-headroom snapshot establishes neither growth nor time-to-full.",
        "Deleting one hard link need not free an inode or its data."
      ],
      "safe_checks": [
        "df -i -- /exact/mount",
        "df -h -- /exact/mount",
        "stat -- /known/path",
        "Inspect only an explicitly scoped directory; avoid an unbounded recursive scan."
      ],
      "title": "Inodes and directory entries"
    },
    {
      "explanation": "statvfs free blocks and blocks available for ordinary allocation differ. Reserved space and filesystem accounting can make available smaller than free. User/group/project quotas are separate from filesystem-wide capacity. ENOSPC and EDQUOT are distinct operation-specific evidence.",
      "id": "space-quotas",
      "pitfalls": [
        "free - available is not automatically a root-only reserve or a quota.",
        "Unknown quota metadata is not evidence that quotas are disabled or healthy.",
        "ENOSPC can involve inodes or metadata, not just data blocks.",
        "Read-only image filesystems being full is not automatically a defect."
      ],
      "safe_checks": [
        "df -h -- /exact/mount; df -i -- /exact/mount",
        "findmnt -T /known/path",
        "If already permitted and installed, inspect quota -s or filesystem-specific read-only quota reports for the actual UID/group/project.",
        "Correlate existing ENOSPC/EDQUOT evidence with its timestamp, operation and exact filesystem."
      ],
      "title": "Bytes, available blocks, reservations and quotas"
    },
    {
      "explanation": "unlink removes a name. An open regular object with metadata nlink=0 has no directory links, but references can retain it. FDs may share an OFD and other processes or mappings may retain the object. memfd and temporary anonymous objects can be intentional.",
      "id": "deleted-open",
      "pitfalls": [
        "A '(deleted)' name suffix is not link-count evidence.",
        "File size is not a reclaimable-byte estimate; sparse allocation, sharing and other references matter.",
        "Never sum repeated FDs as independent disk storage."
      ],
      "safe_checks": [
        "Inspect /proc/PID/fd and metadata of a specific FD; verify PID start_ticks.",
        "stat -L -- /proc/PID/fd/FD",
        "If already available, lsof -a -p PID +L1; correlate device/inode and application log rotation behavior."
      ],
      "title": "Unlinked but open objects"
    },
    {
      "explanation": "An FD is a per-process table index. An OFD is a kernel object with offset/status state; dup and fork can share it. RLIMIT_NOFILE is a process soft limit on descriptor allocation; file-nr/file-max concern global kernel file-description accounting. EMFILE and ENFILE are distinct, with syscall-specific exceptions.",
      "id": "fd-ofd",
      "pitfalls": [
        "FD count is not OFD count; identical inode/offset/flags do not prove sharing.",
        "Unlimited or inaccessible limits must not become zero.",
        "A count near a limit is not proof of an actual failed allocation.",
        "Sparse high FD numbers and limits changed after allocation can affect interpretation."
      ],
      "safe_checks": [
        "cat /proc/PID/limits",
        "ls -l /proc/PID/fd (selected process only)",
        "cat /proc/sys/fs/file-nr /proc/sys/fs/file-max",
        "Correlate existing syscall errno with operation and process lifetime."
      ],
      "title": "Descriptors, open file descriptions and kernel tables"
    },
    {
      "explanation": "MemAvailable estimates memory available without swapping, unlike MemFree. Cache can be reclaimed; high RSS is not proof of a leak. Minor faults need not involve storage; major faults are not byte counts. cgroup-v2 current/max/high/events/pressure have explicit node, hierarchical and local scopes. Ancestor limits can be stricter. Swap occupancy differs from swap activity.",
      "id": "memory",
      "pitfalls": [
        "RSS can double-count shared pages; PSS apportions them.",
        "A nonzero cumulative oom_kill total is historical unless a monotonic same-cgroup interval increase is observed.",
        "Exit 137 can result from SIGKILL for many reasons, not necessarily OOM.",
        "'max' means unlimited only at this node; effective ancestors are unmeasured.",
        "PSI measures stalled wall time, not leaked bytes or process CPU time."
      ],
      "safe_checks": [
        "cat /proc/meminfo; cat /proc/pressure/memory",
        "cat /proc/PID/status; cat /proc/PID/smaps_rollup if permitted",
        "Resolve /proc/PID/cgroup against collector mountinfo before reading cgroup files; do not concatenate untrusted membership paths.",
        "Compare timestamped memory.events and events.local for the same cgroup identity; correlate existing permitted logs and swap/fault intervals."
      ],
      "title": "Memory, reclaim, cgroups, faults, swap and OOM"
    },
    {
      "explanation": "A thread at 100% uses one logical CPU over the interval. Logical CPUs, physical cores and SMT siblings are different capacities. Load average includes runnable and uninterruptible tasks and is not CPU utilization. Affinity/cpusets constrain placement; cpu.max quota/period constrains aggregate CPU-time bandwidth. PSI and interval throttling offer distinct contention evidence.",
      "id": "cpu",
      "pitfalls": [
        "Busy CPU alone is not a fault.",
        "Do not compare host load blindly with a container quota or assume SMT doubles physical capacity.",
        "Cumulative nr_throttled is not evidence of current throttling without a valid delta.",
        "Node quota is not the effective ancestor minimum; throttled time is not process execution time."
      ],
      "safe_checks": [
        "cat /proc/loadavg; cat /proc/pressure/cpu",
        "Inspect /proc/PID/status Cpus_allowed_list and a bounded /proc/PID/task set.",
        "Use existing CPU/thread interval sampling; keep PID/TID start_ticks.",
        "Resolve cgroup safely; compare cpu.stat counters over time and inspect cpu.max/cpuset.cpus.effective without changing them."
      ],
      "title": "CPU time, load, affinity and bandwidth"
    },
    {
      "explanation": "Process rchar/wchar count syscall-interface bytes, including cache/terminal/pipe traffic; read_bytes/write_bytes use kernel storage accounting. Diskstats describes kernel block devices, including overlapping partitions/layers. Completed-operation mean latency and weighted queue estimates need a valid interval. Iowait is CPU accounting, not a process storage latency measurement.",
      "id": "io",
      "pitfalls": [
        "Iowait alone does not prove a slow disk; D state is not necessarily disk.",
        "Syscall duration includes blocking/scheduling and is not process CPU time.",
        "Means are not percentiles, and queues alone do not prove saturation.",
        "Counter resets and zero completions mean unknown rates/latencies, not zero-latency storage."
      ],
      "safe_checks": [
        "cat /proc/pressure/io",
        "Read bounded /proc/diskstats twice; use actual interval and 512-byte sectors.",
        "If already permitted, compare /proc/PID/io over a lifetime-matched interval.",
        "Correlate application latency with device/service scope; do not sum overlapping storage layers."
      ],
      "title": "I/O accounting, queues and wait time"
    },
    {
      "explanation": "TIME_WAIT protects the TCP lifecycle after active close and is commonly normal. CLOSE_WAIT means a peer FIN was received and the local application has not yet closed that endpoint. /proc/PID/net/tcp and tcp6 show a network namespace, not solely sockets owned by that PID. FD inode matches are non-exclusive ownership candidates in a racing snapshot.",
      "id": "tcp",
      "pitfalls": [
        "One CLOSE_WAIT observation is not a persistent socket leak.",
        "TIME_WAIT often has no process FD; its count alone is not port exhaustion.",
        "Matching inode does not establish exclusive ownership or OFD identity.",
        "No DNS, active connectivity probes or packet capture are needed for these passive observations."
      ],
      "safe_checks": [
        "Read /proc/PID/net/tcp and tcp6 within stated row bounds.",
        "Correlate a selected /proc/PID/fd socket inode candidate and network namespace.",
        "If already permitted, ss -tanp; compare repeated timestamped samples and application lifecycle evidence.",
        "Use existing operation errno/workload evidence before diagnosing port or connection exhaustion."
      ],
      "title": "TCP lifecycle, namespaces and ownership candidates"
    },
    {
      "explanation": "A zombie (Z) is dead and awaiting parent reaping, not a running RAM/CPU consumer. D denotes uninterruptible sleep and can reflect kernel, driver, network filesystem or storage waits. Process leaders and individual threads can have different states; identity and timestamps matter.",
      "id": "process-states",
      "pitfalls": [
        "One state snapshot does not establish persistence, growth or root cause.",
        "A zombie cannot be fixed by killing it again; investigate parent/supervisor reaping.",
        "D does not prove disk failure and a pending SIGKILL may wait for the kernel wait to finish."
      ],
      "safe_checks": [
        "Read /proc/PID/stat and a bounded selected task inventory; retain start_ticks and parent PID.",
        "ps -o pid,ppid,stat,etimes,comm -p PID",
        "If already permitted, inspect /proc/PID/wchan or stack without broadening privileges.",
        "Compare repeated lifetime-matched samples and correlate PSI/storage/application evidence."
      ],
      "title": "Zombie and uninterruptible task states"
    },
    {
      "explanation": "EACCES, EPERM and EROFS are actual operation results, not interchangeable diagnoses. Path traversal, UID/GID/mode/ACL, capabilities, namespaces, seccomp, MAC policy and read-only mount state are separate branches. A collector denied a procfs read has incomplete visibility, not proof the application failed identically.",
      "id": "permissions",
      "pitfalls": [
        "Do not chmod/chown blindly, disable MAC, remount read-write or run privileged to make a warning disappear.",
        "An intentionally read-only mount is not broken without a relevant failed operation.",
        "Historical trace errors retain original timestamps and target lifetime; they are not current incidents.",
        "No error observed under partial coverage is not a healthy verdict."
      ],
      "safe_checks": [
        "Inspect the exact failed operation, timestamp, PID/start_ticks and errno.",
        "namei -l -- /known/path; stat -- /known/path; getfacl -- /known/path if already available",
        "findmnt -T /known/path; inspect existing capability and namespace context.",
        "Read existing permitted audit/application logs for MAC/seccomp evidence; do not trigger failures or write probes."
      ],
      "title": "Permission failures and read-only policy"
    }
  ],
  "schema_version": 1
};
