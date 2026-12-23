"use strict";

// Static teaching material. Commands and diagrams are never executed or live evidence.
window.LinuxScopeCourse = {
  title: "Linux internals: from mental models to evidence",
  introduction: "Follow a request from a user program into the kernel, through tasks, memory, files and networking. Then use that model to investigate a symptom without confusing a measurement with its explanation.",
  safety: "Commands are reading suggestions, never executed by this course. $$ means your current shell; replace PID, TID, FD, PATH and MOUNT only with authorized targets. Tools may be absent or access denied. Even read-only inspection can have overhead or block on a remote filesystem; keep the scope small. Opening an evidence view can collect read-only observations, but capture, tracing, scans and native pahole inspection still require their explicit controls. Previously started capture/trace sessions can continue until their own stop or limit; opening the course does not stop them. The public demo is illustrative or recorded, never your machine.",
  modules: [
    {
      id: "foundations", title: "1. User space and the kernel",
      outcome: "Distinguish execution boundaries, system calls and the path from boot to a running program.",
      references: [
        { label: "Linux system calls", url: "https://man7.org/linux/man-pages/man2/syscalls.2.html" },
        { label: "ELF and execution", url: "https://man7.org/linux/man-pages/man2/execve.2.html" },
      ],
      lessons: [
        {
          id: "user-kernel", title: "Two execution domains, one operating system",
          outcome: "Explain what a user program owns and which operations the kernel mediates.",
          model: [
            "A user program executes instructions in a virtual address space with restricted privileges. The kernel manages scheduling, address-space mappings, filesystems, devices and network stacks. A library function is usually user-space code: calling a library does not automatically mean entering the kernel.",
            "System calls are deliberate entries into kernel services. Exceptions such as page faults and hardware interrupts are other entry paths. Entering the kernel is not the same as switching to another task: a syscall can run on behalf of the same thread and return to it without a scheduler context switch.",
          ],
          diagram: "USER SPACE: application -> library code\n                             |\n                       syscall entry\n                             v\nKERNEL: validate request -> resource operation\n                             |\n                       return / errno\n                             v\nUSER SPACE: the calling thread continues",
          observe: { view: "trace", steps: ["Find the separate entry, return and elapsed-time fields in a recorded syscall.", "Notice that a user-space function is not automatically a syscall event."], limit: "The demo is illustrative. Live strace attachment is explicit, affects timing and does not expose every internal kernel function." },
          commands: [
            { text: "uname -sr", note: "Identify the collector-visible kernel, not the distribution release or container image." },
            { text: "cat /proc/$$/status", note: "Read a task's exposed status; this is a kernel interface, not a memory dump." },
          ],
          pitfalls: ["User time versus system time is CPU accounting, not an end-to-end request timeline.", "A mode transition does not prove a task switch, a disk operation or a privilege escalation."],
          question: { prompt: "A request takes 200 ms, but its process gains only 2 ms of system CPU. Does that rule out a kernel-related wait?", answer: "No. CPU time counts execution, not time blocked waiting for I/O, a timer, a lock or another task. Establish a matching time window, then compare syscall elapsed time, task states and resource-pressure evidence. Do not equate time spent waiting in a syscall with CPU spent executing kernel code." },
        },
        {
          id: "syscalls-errors", title: "System calls, file descriptors and errors",
          outcome: "Read a syscall result without inventing the operation that happened underneath.",
          model: [
            "A syscall is an interface contract, not one indivisible hardware action. openat returns a process-local descriptor, read returns a byte count and close releases a descriptor reference. A successful read may use cached data rather than reaching a storage device. Short reads, EOF and retryable errors have different meanings.",
            "On Linux, ordinary libc wrappers translate a failing syscall's error indication into a failure return and errno. Inspect the specific call and error: ENOENT can mean a missing path component, EACCES an access denial, EMFILE a per-process descriptor limit and ENFILE a system-wide open-file limit. These errors are not interchangeable diagnoses.",
          ],
          diagram: "openat(path) -> FD 3\nread(3, ...) -> bytes, EOF, or an error\nclose(3)    -> release this descriptor reference\n\nSame syscall name != same backing device or latency",
          observe: { view: "trace", steps: ["Read a syscall's arguments together with its result and error.", "Separate a pending entry from a completed return and inspect truncation diagnostics."], limit: "Observed errors belong to their original timestamp and target lifetime; an old error is not proof of a current incident." },
          commands: [
            { text: "ls -l /proc/$$/fd", note: "Inspect this shell's current descriptor targets without opening them through procfs." },
            { text: "cat /proc/$$/limits", note: "Compare descriptor-limit evidence with the actual error, not with a guessed limit." },
          ],
          pitfalls: ["read returning zero normally means EOF, not an allocation or permission failure.", "A successful write can be buffered; it does not by itself prove durable storage."],
          question: { prompt: "An application reports EMFILE, while the filesystem still has free inodes. Which evidence should you inspect next?", answer: "Inspect that process's descriptor count and RLIMIT_NOFILE, including sockets and pipes, and check its lifetime. EMFILE concerns descriptor allocation in a process, not filesystem inode capacity. Free filesystem inodes neither explain nor disprove descriptor exhaustion." },
          concept: "fd-ofd",
        },
        {
          id: "boot-elf", title: "From boot to exec and the dynamic loader",
          outcome: "Connect boot stages, a service manager and an executable without confusing their boundaries.",
          model: [
            "Firmware and a bootloader arrange to load the kernel and usually an initramfs. The kernel initializes enough infrastructure to start early user space. An initramfs is therefore not all kernel execution: its programs can prepare the real root filesystem before the eventual init/service manager runs.",
            "When a task successfully calls execve, its program image is replaced; exec is not a new PID by itself. ELF program headers describe loadable segments. A dynamically linked ELF can name a user-space interpreter that resolves libraries before normal application execution. Sections organize linking/debugging and are not the loader's primary mapping instructions.",
          ],
          diagram: "firmware -> bootloader -> kernel -> early user space\n                                      |\n                              init / service manager\n                                      |\n                           task -> execve(ELF)\n                                      |\n                         optional user-space loader\n                                      |\n                                  application",
          observe: { view: "boot", steps: ["Load current-boot evidence and identify which stages are actually observed.", "Then open Binary & ELF for a selected process and compare segments with declared interpreter/dependencies."], limit: "Boot is not a retrospective GRUB recording. The visible PID 1 can be a container init; DT_NEEDED is not a resolved transitive library graph." },
          commands: [
            { text: "cat /proc/sys/kernel/osrelease", note: "Read the running kernel release; it is not an executable's build identity." },
            { text: "readlink /proc/$$/exe", note: "Identify the current shell executable; a later exec can change the image while retaining a PID." },
          ],
          pitfalls: ["Namespace PID 1 need not be the host's service manager.", "The ELF entry point, main and the first instruction after all runtime initialization are not necessarily the same place."],
          question: { prompt: "A container shows PID 1 as an application instead of systemd. Does this mean the kernel skipped the normal boot process?", answer: "No. The container shares a running kernel while presenting a different PID namespace. Inspect the namespace and current-boot scope before making a host-boot claim. Absence of systemd evidence in the container does not reconstruct or disprove the host's firmware, bootloader or early-user-space history." },
        },
      ],
    },
    {
      id: "tasks", title: "2. Tasks, lifetimes and communication",
      outcome: "Separate processes, threads, inherited resources, waits and IPC.",
      references: [
        { label: "Linux threads", url: "https://man7.org/linux/man-pages/man7/pthreads.7.html" },
        { label: "Process creation", url: "https://man7.org/linux/man-pages/man2/fork.2.html" },
      ],
      lessons: [
        {
          id: "processes-threads", title: "A process is not just a PID",
          outcome: "Explain task identity and which resources threads can share.",
          model: [
            "Linux schedules tasks, commonly presented as threads. Each task has a task_struct and a thread ID. Threads in the same thread group share a thread-group ID, normally displayed as the process PID, and typically share an address space and descriptor table. Registers, scheduling state and stacks are still task-specific.",
            "A numeric PID can be reused after a task exits and can mean something different in another PID namespace. Attach evidence to a lifetime, using start time and namespace context, instead of assuming PID 1234 forever names the same workload. Shared resources also mean that a process tree alone does not reveal every ownership relationship.",
          ],
          diagram: "thread group / process\n  task A: TID A, registers, stack --+\n  task B: TID B, registers, stack --+--> shared mm_struct\n                                  +--> shared files_struct\n\nEach task still has its own task_struct",
          observe: { view: "threads", steps: ["Select a process and compare the process PID with individual thread IDs.", "Compare per-thread states/CPU and note the selected start-ticks lifetime guard."], limit: "A snapshot is not atomic, and last CPU is not a permanent thread-to-core binding." },
          commands: [
            { text: "ps -L -p $$ -o pid,tid,stat,comm", note: "List the current shell's threads; a single-threaded shell is a valid result." },
            { text: "ls /proc/$$/task", note: "The directory names are currently visible TIDs, not a historical thread inventory." },
          ],
          pitfalls: ["One process can consume more than one logical CPU through multiple runnable threads.", "Matching PID numbers across namespaces or different times does not establish identity."],
          question: { prompt: "After a restart, PID 2481 still exists but its start time changed. Can you append new observations to the old trace as the same process?", answer: "No. Treat it as a different lifetime even if its name and PID match. Freeze the old session, select the new target explicitly and keep namespace context. Otherwise an investigation can silently attribute another process's descriptors or latency to the old workload." },
          types: ["task_struct"],
        },
        {
          id: "fork-exec-wait", title: "fork, exec, exit and wait",
          outcome: "Track resource references through creation, replacement and reaping.",
          model: [
            "fork creates a child with a separate address-space view initially backed by copy-on-write mappings; it does not eagerly copy every physical page. Inherited descriptors refer to the same open file descriptions as the parent's corresponding descriptors. Resource-sharing choices can differ with clone-style creation.",
            "exec replaces the caller's program image. Descriptors remain open unless their close-on-exec flag applies. After exit, ordinary execution and resources are gone, but a small record can remain so a parent can obtain status with wait-family calls. That unreaped record is the zombie, not a task still running its old code.",
          ],
          diagram: "parent --fork--> child\n   |               |\n   +-- FD ------> shared open file description\n                   |\n                 exec: replace image, retain eligible FDs\n                   |\n                 exit -> status record -> parent wait -> reaped",
          observe: { view: "lab", steps: ["Use the explicitly simulated fork operation to follow inherited OFD references.", "Compare open again with dup; these operations create different sharing relationships."], limit: "The browser playground controls a model. It is not proof that arbitrary matching real descriptors share an OFD." },
          commands: [
            { text: "ps -p $$ -o pid,ppid,stat,comm", note: "Observe the shell and its parent without creating or signalling a test child." },
            { text: "cat /proc/$$/fdinfo/0", note: "Inspect one descriptor's current flags/offset; these values alone cannot prove inheritance." },
          ],
          pitfalls: ["exec is not synonymous with fork and does not itself allocate a new PID.", "FD_CLOEXEC is per descriptor; file offset and file status flags belong to the shared OFD."],
          question: { prompt: "A parent and child read from inherited descriptors and unexpectedly advance each other's file position. Is the inode incorrectly shared?", answer: "The inherited descriptors can reference one open file description, which holds the shared offset. Sharing an inode alone would not share offsets between separate opens. Distinguish the descriptor table, open file description and inode before looking for a filesystem defect." },
          concept: "fd-ofd",
        },
        {
          id: "states-signals", title: "Running, sleeping, stopped and zombie",
          outcome: "Use task states as clues, not complete explanations.",
          model: [
            "R includes both executing and runnable tasks. S is interruptible sleep; D is uninterruptible sleep, often but not exclusively associated with I/O. T denotes a job-control stop and lowercase t a tracing stop in procfs state displays. Z is an exited task whose status has not been reaped. State is a point observation and can change immediately.",
            "Signals communicate events and requests. Delivery, blocking and disposition matter; a pending signal is not proof that a handler has run. SIGKILL cannot be handled by the target, but it does not guarantee that an uninterruptible wait will end immediately. A zombie cannot be fixed by asking its already-exited code to execute a signal handler.",
          ],
          diagram: "runnable <-> running -> sleeping -> runnable\n                   |\n                  exit -> zombie record -> reaped\n\nstopped/traced is a different state, not CPU work",
          observe: { view: "processes", steps: ["Compare process and thread states, then inspect an available wait-channel symbol.", "Use Health's process-state evidence to separate a zombie observation from a D-state hypothesis."], limit: "A wait symbol can be restricted or unavailable. One sample does not establish how long a task has waited." },
          commands: [
            { text: "ps -p $$ -o pid,ppid,stat,wchan:24,comm", note: "The state can differ between samples; wchan is not a full stack trace." },
            { text: "grep -E '^(State|SigPnd|ShdPnd|SigBlk|SigIgn|SigCgt):' /proc/$$/status", note: "Read signal masks and state without sending any signal." },
          ],
          pitfalls: ["D does not prove a failed disk, and S does not prove that the application is idle or healthy.", "A zombie no longer executes user code; investigate its parent and reaping behavior."],
          question: { prompt: "You see a zombie and a separate task in D. Would sending stronger signals diagnose or repair both?", answer: "No. First verify lifetimes, parents and persistence. The zombie needs its exit status reaped; it is not executing work. The D-state task needs investigation of the wait and its backing resource, and may not react until that wait completes. Do not signal unrelated processes as a diagnostic shortcut." },
          concept: "process-states",
        },
        {
          id: "pipes-ipc", title: "Pipes, Unix sockets and backpressure",
          outcome: "Recognize when a resource wait is caused by another process, not a device.",
          model: [
            "A pipe is a bounded byte stream with descriptor references to read and write ends. A full pipe can block a writer; an empty pipe can block a reader while writers remain. EOF depends on all write-end references closing, including forgotten inherited copies, not just on the intended writer exiting.",
            "Unix-domain sockets provide local communication without IP packets. Shared memory is another IPC mechanism, but sharing bytes does not automatically coordinate access: applications need synchronization. A futex wait can be a normal implementation detail of a user-space lock or condition variable, not evidence that the kernel lock implementation is broken.",
          ],
          diagram: "producer FD -> bounded pipe buffer -> consumer FD\n                   full: writer waits\n                   empty + writers: reader waits\n                   empty + no writers: EOF\n\nUnix socket IPC need not enter an IP interface",
          observe: { view: "descriptors", steps: ["Look for pipe and Unix-socket descriptors in an authorized process.", "Relate waits to both endpoints or peer behavior rather than assuming block-device I/O."], limit: "The FD graph does not reconstruct every peer, message, lock owner or causal wait chain." },
          commands: [
            { text: "ls -l /proc/$$/fd", note: "A shell's targets depend on how the terminal or pipeline was started; no pipe need be present." },
            { text: "ss -xan", note: "Read Unix-socket state in the current network namespace; use a narrower filter for large systems." },
          ],
          pitfalls: ["No IP packets does not mean no inter-process communication.", "A waiting writer can be a symptom of a slow consumer, not of insufficient CPU for the writer."],
          question: { prompt: "A reader never receives EOF after its producer exits. What reference should you look for?", answer: "Look for another open write-end reference, often inherited by a child or retained by a supervisor. Verify the actual pipe identity and all authorized candidate holders. The producer's exit alone does not guarantee that the kernel's writer-reference count reached zero." },
        },
      ],
    },
    {
      id: "scheduling", title: "3. CPU, scheduling and waiting",
      outcome: "Separate CPU execution, runnable work, affinity, quotas and latency.",
      references: [
        { label: "Scheduling interfaces", url: "https://man7.org/linux/man-pages/man7/sched.7.html" },
        { label: "Kernel scheduler documentation", url: "https://docs.kernel.org/scheduler/index.html" },
      ],
      lessons: [
        {
          id: "cpu-load", title: "CPU utilization is not load average",
          outcome: "Interpret utilization and load without conflating runnable and blocked tasks.",
          model: [
            "Utilization is computed from changes in CPU-time counters over an interval. A thread's 100% commonly means one logical CPU, while a multithreaded process can exceed 100% under that convention. Logical CPUs can share physical-core resources through SMT; the count is not automatically a count of independent physical cores.",
            "Linux load averages smooth the number of runnable tasks and tasks in uninterruptible sleep over time. Load is not a utilization percentage. A high load with modest busy CPU can therefore be consistent with blocked work. Kernel iowait accounting is also not a stopwatch for one task's disk delay.",
          ],
          diagram: "interval CPU counters -> busy / idle / iowait / steal\n\nrunnable tasks + uninterruptible sleepers\n                  |\n             smoothed load average\n\nThese describe different quantities",
          observe: { view: "threads", steps: ["Compare logical-CPU busy, iowait and steal separately.", "Compare a selected thread's CPU rate with its state and the system load window."], limit: "Short intervals have tick noise. System-wide averages can hide one saturated logical CPU." },
          commands: [
            { text: "cat /proc/loadavg", note: "A smoothed load snapshot, not per-task utilization." },
            { text: "head -n 5 /proc/stat", note: "Cumulative CPU counters need another sample and correct accounting to become rates." },
          ],
          pitfalls: ["Do not divide load by CPU count and call the result measured CPU utilization.", "Do not double-count guest time already included in other CPU counters."],
          question: { prompt: "Load is 20 on an eight-CPU system, but busy CPU is 15%. Is CPU saturation established?", answer: "No. Check task states, runnable counts, CPU affinity/quota and I/O or memory pressure over matching intervals. Uninterruptible sleepers can raise load without consuming much CPU. Even if some CPUs are busy, a global average alone cannot identify the constrained workload." },
          concept: "cpu",
        },
        {
          id: "affinity-quota", title: "Where a task may run versus how much it may run",
          outcome: "Distinguish affinity, cpusets, weights and CPU-bandwidth limits.",
          model: [
            "Affinity and cpusets constrain the logical CPUs on which a task may execute. The last observed CPU is only where it was most recently scheduled. Neither tells you how much CPU bandwidth a cgroup is entitled to consume. A large allowed CPU set can coexist with a small bandwidth quota.",
            "In cgroup v2, cpu.max describes quota and period at a node, while cpu.weight influences relative sharing of fair-scheduled work under contention. Scheduling policy, nice and real-time priority are other distinct controls, not aliases for quota. Ancestor limits can impose a tighter effective budget. Throttling counters must be compared over an interval: a nonzero historical total is not proof that the current request was throttled.",
          ],
          diagram: "allowed CPU set: WHERE scheduling is eligible\ncpu.max / ancestors: HOW MUCH bandwidth is available\ncpu.weight: relative sharing when competing\n\nAll can constrain the same workload differently",
          observe: { view: "health", steps: ["Select a process and inspect CPU coverage, node quota and interval throttling evidence.", "Compare with its thread affinity in Threads & CPU."], limit: "LinuxScope's bounded node evidence does not establish every effective ancestor limit or reconstruct per-request throttling." },
          commands: [
            { text: "grep -E '^Cpus_allowed_list:' /proc/$$/status", note: "Read this task's allowed CPUs, not its quota." },
            { text: "cat /proc/$$/cgroup", note: "Identify cgroup membership; resolving its mount and ancestor constraints is a separate step." },
          ],
          pitfalls: ["Seeing eight allowed CPUs does not prove an eight-CPU bandwidth entitlement.", "A weight is not a hard reservation, and a node's unlimited value does not prove unlimited ancestors."],
          question: { prompt: "A service can run on 16 CPUs but is throttled near half a CPU of sustained work. Is the affinity mask inconsistent?", answer: "Not necessarily. A quota such as half a CPU of bandwidth can be consumed on any eligible CPUs, potentially in short parallel bursts. Verify cpu.max, ancestor policy and interval cpu.stat deltas before diagnosing a scheduler or affinity defect." },
          concept: "cpu",
        },
        {
          id: "latency-contention", title: "Execution time, queueing time and contention",
          outcome: "Build a latency hypothesis from matching intervals rather than a single busy metric.",
          model: [
            "A request's wall time can include user execution, kernel execution, runnable-but-not-running time and blocked time. Thread counts and context switches do not uniquely identify which component dominates. More workers can increase lock contention, cache pressure and queueing instead of improving throughput.",
            "Voluntary context switches often accompany waiting; involuntary switches often reflect preemption, but neither count is a complete explanation. Pressure Stall Information measures resource-stall time at a defined scope. Hardware-cache locality, NUMA placement and scheduler run-queue latency need more specific evidence than the current dashboard provides.",
          ],
          diagram: "request wall time\n  + user CPU\n  + kernel CPU\n  + runnable queueing\n  + blocked/resource/peer waits\n\nOne aggregate counter cannot separate all four",
          observe: { view: "threads", steps: ["Compare per-thread CPU, state and context-switch rates during the symptom.", "Use Health pressure/quota evidence to test one resource hypothesis at a time."], limit: "Wait channels and context-switch counters do not reveal full stacks, lock ownership, NUMA effects or scheduler latency distributions." },
          commands: [
            { text: "cat /proc/pressure/cpu", note: "Read CPU pressure where supported; scope and averaging window matter." },
            { text: "grep -E 'context_switches' /proc/$$/status", note: "These are cumulative counts, not contention rates or a request timeline." },
          ],
          pitfalls: ["A high context-switch rate can be normal; a low rate can coexist with a long blocked request.", "Do not add more threads or change scheduling policy before understanding the bottleneck."],
          question: { prompt: "Doubling worker threads raises context switches and worsens p99 latency while throughput stays flat. What has been proven?", answer: "Only that this change correlated with worse observed performance in that test. Investigate runnable pressure, locks/queues, quotas and downstream limits with matched windows and a controlled workload. The counters alone do not prove which lock or resource caused the regression." },
          concept: "cpu",
        },
      ],
    },
    {
      id: "memory", title: "4. Virtual memory and pressure",
      outcome: "Follow mappings to pages and distinguish residency, sharing, reclaim and OOM evidence.",
      references: [
        { label: "Memory-management concepts", url: "https://docs.kernel.org/admin-guide/mm/concepts.html" },
        { label: "procfs interfaces", url: "https://man7.org/linux/man-pages/man5/proc.5.html" },
      ],
      lessons: [
        {
          id: "virtual-memory", title: "Mappings, page tables and page faults",
          outcome: "Explain why reserving an address range is not the same as owning resident RAM.",
          model: [
            "An address space describes virtual regions and permissions. Page tables translate virtual addresses to backing pages when present. A VMA describes a range; it is not an array of guaranteed resident pages. Thread stacks, file mappings, allocator arenas and anonymous mmap allocations can all contribute regions.",
            "A page fault is an exception that lets the kernel resolve a missing or disallowed access. Minor faults do not require loading the page from storage; major faults do require I/O to bring data in. Copy-on-write can create a private page when a shared mapping is written. Not every fault is a crash, and not every heap allocation expands the traditional brk heap.",
          ],
          diagram: "virtual region / VMA\n          |\n     page-table entry\n          +--> present -> resident backing page\n          +--> not present -> page fault\n                              |\n                      resolve / COW / reject access",
          observe: { view: "memory", steps: ["Select a process and expand virtual mappings, permissions and backing paths.", "Compare virtual extent with collected residency and fault-rate evidence."], limit: "Missing per-region smaps data is unknown, not zero residency. The explorer does not read page contents or allocation stacks." },
          commands: [
            { text: "head -n 12 /proc/$$/maps", note: "Read virtual mappings, not physical addresses or RAM ownership." },
            { text: "getconf PAGESIZE", note: "Read the base page size; do not assume every mapping uses only base pages." },
          ],
          pitfalls: ["[heap] is not the entire allocator footprint, and virtual size is not allocated physical RAM.", "A page fault does not automatically mean a disk read or an invalid pointer."],
          question: { prompt: "A service reserves 20 GiB of virtual address space but has 400 MiB RSS. Is 20 GiB of RAM necessarily leaked?", answer: "No. The reservation can contain untouched, sparse or file-backed regions. Compare mapping sizes, residency, PSS and their trend against workload behavior. To establish an allocation leak, you need growing retained allocations or equivalent evidence, not VMA size alone." },
          types: ["mm_struct", "vm_area_struct"], concept: "memory",
        },
        {
          id: "rss-pss-cache", title: "RSS, PSS, page cache and swap",
          outcome: "Read memory numbers without double-counting shared or reclaimable pages.",
          model: [
            "RSS counts a process's resident mapped pages, including shared pages. Adding RSS across processes can count the same physical pages repeatedly. PSS apportions shared pages among their mappings and is often more useful for attribution, but it is still an observation rather than an application allocation profile.",
            "The page cache can back file reads and mappings; it is not automatically wasted memory. MemAvailable estimates what can be made available without swapping, rather than merely reporting currently free pages. Swap stores eligible anonymous-page contents outside RAM; swap usage alone does not prove active thrashing. Some counters overlap, and not all cache or kernel memory is immediately reclaimable.",
          ],
          diagram: "process A RSS --+\n                +--> one shared resident page\nprocess B RSS --+\n\nPSS: apportioned share, not two physical copies\npage cache: file-backed data that may be reclaimable",
          observe: { view: "memory", steps: ["Compare RSS with smaps-rollup PSS for an authorized process.", "Read MemAvailable, cache, swap and pressure together rather than summing every counter."], limit: "Kernel meminfo can describe the host kernel rather than a container's effective memory budget." },
          commands: [
            { text: "grep -E '^(MemFree|MemAvailable|Cached|SwapTotal|SwapFree):' /proc/meminfo", note: "Keep units and scope; these fields are not an additive partition of memory." },
            { text: "cat /proc/$$/smaps_rollup", note: "A process rollup can be denied or unsupported; do not replace unavailable PSS with zero." },
          ],
          pitfalls: ["Low MemFree can coexist with substantial available memory.", "Resident memory is not identical to live malloc allocations, and swap occupancy is not a swap-I/O rate."],
          question: { prompt: "Two workers each show 1 GiB RSS, including 800 MiB of shared mappings. Can you conclude they consume 2 GiB of unique physical memory?", answer: "No. Their RSS includes shared resident pages. Examine PSS/private residency and backing relationships instead of summing RSS as unique ownership. Even PSS should be interpreted with its collection scope and changing mappings, not as a perfect allocation ledger." },
          concept: "memory",
        },
        {
          id: "reclaim-oom", title: "Reclaim, cgroup limits, pressure and OOM",
          outcome: "Distinguish a tight memory budget from an observed OOM event.",
          model: [
            "When memory is constrained, the kernel may reclaim cache, write dirty pages or swap eligible pages. Reclaim can introduce latency before an OOM kill occurs. A cgroup can encounter its own memory policy while the host still has available memory. Node limits and host counters answer different questions.",
            "In cgroup v2, memory.high can throttle tasks through reclaim pressure, while memory.max is a hard limit with OOM behavior when reclaim cannot satisfy it. memory.events counters are historical; compare deltas and correlate time, victim and scope. PSI reports stalled execution, not the identity of an allocation that leaked.",
          ],
          diagram: "allocation demand -> available budget?\n      | yes                 | constrained\n      v                     v\n   proceed          reclaim / possible stalls\n                             |\n                  cannot satisfy limit -> OOM path",
          observe: { view: "health", steps: ["Inspect memory pressure and cgroup-node limits/events with their timestamps.", "Distinguish a new event delta from an old nonzero total."], limit: "Ancestor limits and all OOM-victim history are not fully reconstructed. Unknown events do not prove no OOM occurred." },
          commands: [
            { text: "cat /proc/pressure/memory", note: "Read stall evidence where PSI is available; avg10 is not a per-request latency." },
            { text: "cat /proc/$$/cgroup", note: "Locate membership before investigating the correctly resolved cgroup memory files." },
          ],
          pitfalls: ["Exit status 137 alone is not proof of OOM; it can result from another SIGKILL.", "Do not flush caches, disable swap or induce OOM to test a production hypothesis."],
          question: { prompt: "The host has free memory, but a container reports a new oom_kill event and a matching restart. Is this contradictory?", answer: "No. A container can hit a cgroup memory limit independently of host availability. Verify the event's node/ancestor scope, interval and affected workload; correlate the restart and any accessible OOM record. Do not infer the effective budget from host meminfo alone." },
          concept: "memory",
        },
      ],
    },
    {
      id: "vfs-storage", title: "5. VFS, file references and storage",
      outcome: "Follow descriptors to filesystem objects and separate capacity from I/O behavior.",
      references: [
        { label: "open and open file descriptions", url: "https://man7.org/linux/man-pages/man2/open.2.html" },
        { label: "unlink and object lifetime", url: "https://man7.org/linux/man-pages/man2/unlink.2.html" },
      ],
      lessons: [
        {
          id: "fd-ofd-inode", title: "FD -> open file description -> inode",
          outcome: "Keep the three identities and their independent lifetimes straight.",
          model: [
            "A file descriptor is an index in a process's descriptor table. An open file description is kernel open-file state, represented by struct file on Linux, and carries the current offset and file status flags. An inode represents a filesystem object, not its pathname.",
            "dup creates another descriptor reference to the same OFD; a separate open normally creates another OFD even when it reaches the same inode. Inherited descriptors after fork can share an OFD across processes. Descriptor flags such as FD_CLOEXEC are per descriptor. Inode identity needs filesystem/device context, not just an inode number.",
            "RLIMIT_NOFILE constrains allocatable descriptor numbers, not filesystem inodes. Counts are useful pressure clues, but sparse numbering and descriptors inherited before a limit change mean that count divided by limit is not an exact measure of the next allocation's success.",
          ],
          diagram: "process descriptor table             kernel\n FD 3 --+\n        +--> struct file / OFD ----> filesystem object\n FD 8 --+      offset + flags              inode\n                                          ^\n another open -> another struct file ------+",
          observe: { view: "graph", steps: ["Inspect a selected process's descriptor targets and device/inode identity.", "Use the FD playground separately to see OFD sharing in a model whose creation operations are known."], limit: "Matching inode, flags and offset does NOT prove shared OFD identity; the live graph intentionally does not invent these links." },
          commands: [
            { text: "ls -l /proc/$$/fd", note: "FD numbers are local to this descriptor table." },
            { text: "cat /proc/$$/fdinfo/0", note: "Offsets/flags are observations, not an OFD-identity test." },
          ],
          pitfalls: ["Two FDs naming the same file need not share an offset.", "A socket or pipe also consumes a descriptor; not every descriptor names an ordinary on-disk file."],
          question: { prompt: "Two descriptors have the same inode and offset. Can LinuxScope draw a proven shared-OFD edge?", answer: "No. Separate opens can independently have equal offsets and flags. Controlled creation history or an appropriate identity comparison is needed to establish sharing. Preserve the observed filesystem relationship and label OFD identity unknown rather than turning a plausible inference into evidence." },
          types: ["files_struct", "fdtable", "file", "inode"], concept: "fd-ofd",
        },
        {
          id: "paths-unlink", title: "Names, dentries, hard links and unlink",
          outcome: "Explain how a missing pathname can coexist with a usable open file.",
          model: [
            "Pathname lookup traverses mount context and directory entries. A dentry caches a name/parent relationship; the inode is the filesystem object. Multiple hard links can name the same inode, while a symbolic link stores a path to resolve and has its own object identity.",
            "unlink removes a directory entry. Removing the last name does not immediately destroy a file still held by open references. Its data can remain accessible through an already-open descriptor. Other references, including active file-backed mappings, can also extend its lifetime after an FD closes. Reclamation depends on remaining references and filesystem mechanisms; a pathname's absence is not a complete storage-accounting result.",
          ],
          diagram: "directory name -> dentry -> inode <- open struct file\n       |\n     unlink removes the name\n\nopen references can keep the unlinked object alive",
          observe: { view: "health", steps: ["Select a process with authorized deleted-open evidence, if one exists.", "Check actual link-count evidence, not just a target name ending in (deleted)."], limit: "Visible FD sizes are not automatically unique allocated or reclaimable bytes; aliases and filesystem features complicate totals." },
          commands: [
            { text: "lsof -a -p PID +L1", note: "Replace PID with an owned target. -a intersects the PID and low-link-count selections instead of broadening the query." },
            { text: "ls -l /proc/$$/fd", note: "A displayed deleted suffix is a clue, not a substitute for link-count evidence." },
          ],
          pitfalls: ["Deleting a log does not close an application's existing reference.", "Do not truncate procfs FD paths, kill services or delete more files as an automatic response."],
          question: { prompt: "df stays full after a large log is removed, and an owned process has an open file with link count zero. What can you conclude?", answer: "The open reference can keep that unlinked object alive and is a concrete reclamation hypothesis. Verify the correct filesystem, allocated-space accounting and other references before quantifying reclaimable bytes. Coordinate the application's normal rotation/reopen procedure rather than closing arbitrary FDs or killing it blindly." },
          types: ["dentry", "inode", "file"], concept: "deleted-open",
        },
        {
          id: "space-inodes-quotas", title: "Blocks, inodes, reserved space and quotas",
          outcome: "Distinguish several independent reasons a filesystem operation can fail.",
          model: [
            "A filesystem can run out of allocatable blocks, allocatable inodes or a relevant quota budget. Many tiny files can consume inode capacity while leaving data blocks free. Some filesystems allocate metadata dynamically, so a reported inode total is not universally a fixed on-disk table.",
            "Free blocks and blocks available to an unprivileged user can differ because of reservations or policy. Quotas can constrain a user, group or project even when global df counters look comfortable. ENOSPC and EDQUOT are useful distinctions, but the operation, filesystem and mount namespace still matter. A zero or unavailable total must not become a fabricated 100%-full reading.",
          ],
          diagram: "create / extend file\n        |\n        +-- filesystem block budget\n        +-- inode / metadata budget\n        +-- user / group / project quota\n        +-- mount and access policy\n\nOne free-space percentage cannot test all four",
          observe: { view: "disk", steps: ["Compare total, free and available bytes with inode headroom on the same mount.", "Use Health to read its explicit low-headroom policy and quota-coverage gaps."], limit: "Low headroom is a warning policy, not proof of exhaustion. LinuxScope does not collect every filesystem's quota metadata." },
          commands: [
            { text: "df -h .", note: "Check the filesystem containing the current directory; remote filesystem queries can block." },
            { text: "df -i .", note: "Check inode accounting separately; filesystem support and interpretation vary." },
          ],
          pitfalls: ["Free bytes do not rule out inode or quota exhaustion.", "du, apparent file size and df describe different scopes/accounting; snapshots, sparse files and deleted-open objects can matter."],
          question: { prompt: "File creation fails, df reports 40% byte usage, and df -i reports no available inodes. Should you expand the FD limit?", answer: "No. The evidence points to filesystem metadata/inode capacity, not a process descriptor-table limit. Confirm the failing path's mount and actual errno, then investigate file population and filesystem-specific policy through an approved plan. Raising RLIMIT_NOFILE would not create filesystem inodes." },
          concept: "inodes",
        },
        {
          id: "io-writeback", title: "Buffered I/O, writeback and latency",
          outcome: "Separate application bytes, storage traffic and durability.",
          model: [
            "Buffered reads can be satisfied from the page cache. Buffered writes can dirty cached pages and return before the device has persisted their contents. Later writeback, explicit synchronization and filesystem/device behavior determine when work reaches durable storage. A file's apparent size also differs from its allocated blocks.",
            "Process rchar/wchar-style counters describe logical I/O activity, while storage read/write byte counters have different accounting and attribution. Device completion rates, mean latency and queue estimates need interval deltas. A mean can hide tail latency; filesystem, network storage, writeback and application waits can introduce delay at different layers.",
          ],
          diagram: "application read/write\n        |\n     page cache <---- cache hit can avoid device I/O\n        |\n   dirty pages / misses\n        |\n filesystem -> block / remote storage -> completion",
          observe: { view: "disk", steps: ["Compare device interval rates and queue estimates with selected-process I/O evidence.", "Keep open-deleted allocation evidence separate from throughput and latency."], limit: "Device counters are not per-file causality, and iowait is not the selected thread's measured disk-wait duration." },
          commands: [
            { text: "cat /proc/$$/io", note: "Read process I/O accounting where permitted; cumulative values need time deltas." },
            { text: "cat /proc/pressure/io", note: "Check scoped stall evidence rather than treating one device mean as a request histogram." },
          ],
          pitfalls: ["Successful write is not a universal durability guarantee.", "Do not add logical bytes and physical storage bytes as if they were disjoint categories."],
          question: { prompt: "An application reports high read volume, but device read throughput remains low. Is the device counter necessarily broken?", answer: "No. Reads can be served from cache, and the two counters may describe different scopes and accounting. Match time windows, backing filesystems and process identity before comparing them. Use additional latency/error evidence before concluding that storage is slow or its accounting is wrong." },
          concept: "io",
        },
      ],
    },
    {
      id: "network", title: "6. Sockets, names and packets",
      outcome: "Connect descriptors to network state while keeping ownership, timing and protocol visibility honest.",
      references: [
        { label: "Socket interfaces", url: "https://man7.org/linux/man-pages/man7/socket.7.html" },
        { label: "TCP behavior", url: "https://man7.org/linux/man-pages/man7/tcp.7.html" },
        { label: "Name-service policy", url: "https://man7.org/linux/man-pages/man5/nsswitch.conf.5.html" },
      ],
      lessons: [
        {
          id: "socket-fds", title: "Sockets are descriptors, too",
          outcome: "Distinguish a descriptor, socket state, endpoint and packet.",
          model: [
            "socket returns a descriptor referring to kernel networking state. A TCP listener and each accepted connection are distinct sockets/descriptors. UDP also uses socket descriptors without TCP's connection lifecycle. Unix-domain sockets provide local communication and need not produce IP packets.",
            "Descriptor inheritance and duplication can make a socket visible through several tasks. Correlating a selected process's socket inode with a namespace table is useful, but it does not prove exclusive ownership of every matching packet. A selected PID is also not a universal scope boundary for packet capture in a shared network namespace.",
          ],
          diagram: "process FD -> struct file -> struct socket -> struct sock\n                                                    |\n                                             protocol state\n                                                    |\n                                          network-namespace tables",
          observe: { view: "sockets", steps: ["Select a process and follow matched socket descriptors, endpoints and states.", "Keep a listener separate from its accepted connections and from namespace-wide totals."], limit: "Missing procfs matches can be denied or transient. Matching tuples/inodes does not prove exclusive process ownership or application request identity." },
          commands: [
            { text: "ss -ltn", note: "Read TCP listeners in the current network namespace without requesting privileged process attribution." },
            { text: "ls -l /proc/$$/fd", note: "An ordinary shell may have no socket FDs; absence is a valid observation." },
          ],
          pitfalls: ["A port number is not a process identity, and a connection is not a single request.", "Opening a socket does not by itself mean any packet has been sent."],
          question: { prompt: "Two workers inherited the same listening socket. Can a packet matching its port be attributed exclusively to one worker from that match alone?", answer: "No. Shared references and namespace-level traffic make the match a candidate scope, not exclusive ownership. Connection acceptance and actual application work need additional evidence. Preserve this distinction in both captures and incident explanations." },
          types: ["file", "socket", "sock"],
        },
        {
          id: "tcp-lifecycle", title: "TCP lifecycle, queues and timeouts",
          outcome: "Interpret connection states as lifecycle evidence rather than automatic leak alarms.",
          model: [
            "TCP maintains protocol state around connection establishment, data transfer and shutdown. A listening socket has queues related to connection setup and acceptance. A slow connection can be delayed by routing, loss, retransmission, peer behavior, application acceptance or data consumption; one state label does not distinguish them all.",
            "TIME_WAIT is a normal mechanism after certain active closes and is not, by itself, an FD leak. CLOSE_WAIT means the peer's close was received while the local endpoint has not completed its close. A persistent accumulation can support an application-lifecycle hypothesis, but one sample does not prove persistence or identify the responsible code.",
          ],
          diagram: "LISTEN -> setup / accept -> ESTABLISHED\n                                |\n                   shutdown paths (intermediate states omitted)\n                     +--> CLOSE_WAIT: local close pending\n                     +--> TIME_WAIT: can be normal protocol cleanup",
          observe: { view: "health", steps: ["Inspect TCP state counts together with namespace and selected-FD scope.", "Recheck the same scope over time before calling a transient state a leak."], limit: "A snapshot does not measure persistence, retransmission causes, exclusive ownership or all connection-queue pressure." },
          commands: [
            { text: "ss -tan state close-wait", note: "Read current CLOSE_WAIT endpoints in this namespace; do not infer duration from one output." },
            { text: "ss -tan state time-wait", note: "Read normal lifecycle state without treating its existence as an incident." },
          ],
          pitfalls: ["Many TIME_WAIT entries do not automatically mean the application still holds the same number of FDs.", "A TCP timeout is not uniquely a DNS, firewall or remote-server diagnosis."],
          question: { prompt: "A deploy is followed by 50 CLOSE_WAIT sockets. Is an application FD leak proven?", answer: "No. Establish baseline, persistence, socket-to-process candidates and workload changes. Repeated growth in the same scope plus retained local references can strengthen the hypothesis. A single count cannot establish duration, code ownership or the correct remediation." },
          concept: "tcp",
        },
        {
          id: "dns-nss", title: "A hostname lookup is not always a DNS packet",
          outcome: "Separate naming policy, library execution, syscalls and wire evidence.",
          model: [
            "An application can ask a library resolver for an address. NSS hosts policy can consult local files, DNS and other configured services, with action rules that affect which source is tried next. Caches, a local stub, application-specific resolvers and language runtimes can change the path.",
            "Reading nsswitch.conf, hosts and resolv.conf shows possible configuration, not the exact lookup that ran. A successful result can come from hosts or cache without a DNS packet. Conversely, observing a DNS exchange in a shared namespace does not by itself identify the caller or prove how the application used the answer.",
          ],
          diagram: "application lookup\n        |\n library / runtime / cache\n        |\n configured policy -> hosts / resolver service / DNS\n                                             |\n                                     optional wire exchange",
          observe: { view: "resolver", steps: ["Select a process and inspect its rooted NSS/hosts/resolver configuration.", "Compare policy with separately observed syscall or packet evidence only when time and scope match."], limit: "The resolver view issues no queries and does not observe getaddrinfo internals, cache hits or an actual NSS execution path." },
          commands: [
            { text: "grep '^hosts:' /etc/nsswitch.conf", note: "This reads your current environment's policy, which may differ from a selected process's root." },
            { text: "cat /etc/resolv.conf", note: "This is configuration; a listed stub is not proof of the final upstream resolver used." },
          ],
          pitfalls: ["No DNS packets does not prove no hostname lookup occurred.", "Do not flush caches or send test queries before preserving the symptom's existing evidence."],
          question: { prompt: "An application resolves a hostname successfully, but capture shows no UDP/53 exchange. What are plausible explanations?", answer: "A hosts entry, cache, local resolver IPC, another namespace/interface, encrypted DNS, TCP DNS or incomplete capture can explain it. Inspect the application's configured and actual resolver path and capture coverage. Do not invent a wire exchange or claim the configuration proves execution." },
        },
        {
          id: "packet-evidence", title: "What packet capture can and cannot tell you",
          outcome: "Choose an explicit capture scope and recognize missing protocol evidence.",
          model: [
            "A packet capture records bytes visible at a capture point during a bounded interval. A selected process's initially observed socket tuples are narrower than a network-namespace endpoint filter, but can miss sockets created after capture starts. An endpoint filter can include those later sockets at the cost of including traffic from any process using that endpoint.",
            "Packet-local decoding is not stream reassembly or a full application transaction. Truncation, drops, fragments, offloads and unsupported headers can limit conclusions. Encrypted payloads do not become visible merely because a TCP connection is identified. Capture can expose sensitive traffic, so permission, scope and retention matter.",
          ],
          diagram: "explicit scope + time window + byte/packet limits\n                         |\n                  retained packet bytes\n                         |\n            packet-local protocol interpretation\n                         |\n          incomplete evidence != complete request history",
          observe: { view: "traffic", steps: ["Read the scope explanation before touching Start.", "In the demo, inspect recorded-style packet layers and the explanation that no actual PCAP exists."], limit: "Live capture requires startup opt-in and explicit Start. Endpoint mode is namespace-wide, not exclusive PID attribution; no TLS decryption or full stream reconstruction is provided." },
          commands: [
            { text: "readlink /proc/$$/ns/net", note: "Identify the current shell's network-namespace handle without entering another namespace." },
            { text: "ss -tun", note: "Read visible endpoints before deciding whether any authorized capture is necessary." },
          ],
          pitfalls: ["An empty bounded capture is not proof that the application sent nothing.", "Never broaden capture to a shared host namespace merely to make the view look populated."],
          question: { prompt: "Capture started before a short-lived DNS socket was created, using only initial process sockets. Is its missing packet evidence proof of a resolver failure?", answer: "No. The chosen correlation scope can exclude later sockets. Preserve that coverage limitation. If separately authorized, choose the explicit broader endpoint mode and acknowledge traffic from other processes; do not silently relabel namespace traffic as PID-owned." },
        },
      ],
    },
    {
      id: "isolation", title: "7. Permissions, namespaces and cgroups",
      outcome: "Separate access policy, visibility and resource control.",
      references: [
        { label: "Linux capabilities", url: "https://man7.org/linux/man-pages/man7/capabilities.7.html" },
        { label: "Namespaces", url: "https://man7.org/linux/man-pages/man7/namespaces.7.html" },
        { label: "Control Group v2", url: "https://docs.kernel.org/admin-guide/cgroup-v2.html" },
      ],
      lessons: [
        {
          id: "credentials-permissions", title: "Who may perform this operation?",
          outcome: "Investigate an access denial without equating every failure with mode bits.",
          model: [
            "Linux checks credentials and operation-specific policy. Real/effective IDs, supplementary groups, directory search permission and object mode bits are part of the picture. ACLs can refine discretionary access; capabilities split some privileged powers; security modules and filesystem/mount policies can impose additional restrictions.",
            "Opening, traversing, executing and modifying an object are different requests with different checks. A readable file can still be unreachable through a directory without search permission. An operation on a read-only mount can fail for a reason different from an ordinary ownership denial. A namespace's root identity is not an unrestricted grant over the host.",
          ],
          diagram: "operation + caller credentials\n            |\n path traversal / object permissions / ACL\n            |\n capability + mount + security-module policy\n            |\n allow or a specific error",
          observe: { view: "health", steps: ["Inspect the exact observed errno, target lifetime and original timestamp.", "Keep permission findings separate from read-only mounts and missing-source coverage."], limit: "LinuxScope does not perform a full ACL, security-module or capability audit; missing policy evidence remains a gap." },
          commands: [
            { text: "id", note: "Read your shell's identity/groups, not another process's complete effective authorization." },
            { text: "grep -E '^(Uid|Gid|Groups|CapEff|NoNewPrivs):' /proc/$$/status", note: "Read exposed credential fields without changing privileges." },
          ],
          pitfalls: ["chmod 777, root and broad capabilities are not diagnostic substitutes.", "EACCES, EPERM, EROFS and ENOENT have distinct meanings and still need operation context."],
          question: { prompt: "A configuration file is world-readable, yet opening it returns EACCES. Is that impossible?", answer: "No. Check search permission on each containing directory, actual process credentials, ACLs and relevant security policy in the correct mount/root context. The final file's read bit alone does not describe the complete access path. Do not weaken permissions globally to test the hypothesis." },
          concept: "permissions",
        },
        {
          id: "namespaces", title: "Namespaces change what you see",
          outcome: "Explain why two valid observations can disagree about PIDs, paths or sockets.",
          model: [
            "Namespaces give tasks different views of selected resources: PID numbering, mounts, networking, user IDs and other domains. They do not create a separate kernel for each container. A path or PID is meaningful only in the observer's context, and joining one namespace does not automatically join all the others.",
            "A process can see a different root and resolver configuration from the collector. Network tables describe a network namespace, not exclusive process ownership. Namespace identity therefore belongs alongside PID lifetime and source path in an evidence record. A missing object can be a scope mismatch rather than proof that it does not exist.",
          ],
          diagram: "shared running kernel\n  +-- PID / mount / net view A -> observer A\n  +-- PID / mount / net view B -> observer B\n\nsame textual PID or path != same object in every view",
          observe: { view: "resolver", steps: ["Compare selected-root configuration provenance with collector context.", "Read namespace qualifications in socket, capture and Health evidence."], limit: "LinuxScope does not silently enter arbitrary namespaces or substitute the collector's files for inaccessible selected-process sources." },
          commands: [
            { text: "ls -l /proc/$$/ns", note: "Read namespace handles; comparison needs both targets and the same observation context." },
            { text: "head -n 8 /proc/$$/mountinfo", note: "Mount roots and namespace-relative paths matter when resolving resources." },
          ],
          pitfalls: ["Container root and host root are not universally equivalent authorities.", "Sharing a network namespace does not mean every task owns every socket or packet in it."],
          question: { prompt: "The host's resolv.conf differs from an application's file inside a container. Which one explains the application's configured resolver?", answer: "Inspect the selected process's root/mount context and actual resolver behavior. The collector's file is not a valid fallback for an inaccessible target file. Even the correct file establishes configuration, not the exact runtime lookup path or cache result." },
        },
        {
          id: "cgroup-scopes", title: "Cgroups constrain resources, not names",
          outcome: "Resolve cgroup evidence with node, hierarchy and controller scope.",
          model: [
            "Cgroups organize tasks for accounting and resource control. A namespace changes visibility; a cgroup applies a resource-policy/accounting scope. A workload can share a kernel and namespace while having a distinct CPU or memory budget. The policies and counters differ by controller.",
            "A node's own configuration is not always the effective limit: ancestors, controller enablement and mount roots can matter. Membership paths must be resolved against the correct cgroup filesystem and mount context. CPU quotas, memory limits and PID limits also constrain different resources; pids.max counts tasks/threads, not only the process rows shown by a basic ps.",
          ],
          diagram: "cgroup hierarchy\n  ancestor policy\n       |\n   workload node -> tasks / threads\n       |\n  node counters + node limits\n\nEffective budget may be tighter than this node reports",
          observe: { view: "health", steps: ["Read each cgroup observation's source, scope and interval.", "Compare node evidence with coverage notes before describing an effective workload budget."], limit: "Effective ancestor constraints and all controller policies are not fully measured by the current bounded collector." },
          commands: [
            { text: "cat /proc/$$/cgroup", note: "Membership is a starting point, not the limit value itself." },
            { text: "grep ' - cgroup2 ' /proc/$$/mountinfo", note: "Read the mount context needed to interpret a v2 path; no match can be valid on another setup." },
          ],
          pitfalls: ["An unlimited child setting does not cancel a restrictive ancestor.", "A historical event count is not automatically an event during your measured request."],
          question: { prompt: "A child cgroup reports memory.max=max, yet its workload is constrained. Does this disprove cgroup involvement?", answer: "No. Resolve the hierarchy and inspect applicable ancestor constraints and the actual controller scope. The node's unlimited value only describes that node's setting. Keep the effective budget unknown until the relevant hierarchy has been established." },
          concept: "memory",
        },
      ],
    },
    {
      id: "investigation", title: "8. Evidence-led troubleshooting",
      outcome: "Use the model to test hypotheses, identify missing evidence and explain limits.",
      references: [
        { label: "Pressure Stall Information", url: "https://docs.kernel.org/accounting/psi.html" },
        { label: "pahole layout inspection", url: "https://manpages.debian.org/bookworm/pahole/pahole.1.en.html" },
      ],
      lessons: [
        {
          id: "kernel-layouts", title: "Read kernel blueprints with pahole",
          outcome: "Connect familiar resource models to actual type metadata without claiming live values.",
          model: [
            "After learning what tasks, address spaces and open files represent, inspect their type layouts. pahole reads debugging metadata such as running-kernel BTF or a selected DWARF file and prints declarations, member offsets, storage sizes and holes. This is a blueprint of a type, not a lookup of a selected process's live object.",
            "A pointer field's storage size is not the size of its pointee. Unions and bitfields can overlap. Padding is not automatically a performance defect or memory leak. Layouts vary by architecture, compiler, configuration and kernel build; an offline debug file must match the target before its offsets are treated as relevant. Tool diagnostics can make a report partial even when the process exits successfully.",
          ],
          diagram: "concept: task -> address space / descriptor table\n                    |\n          named types in BTF / DWARF\n                    |\n     pahole: declarations, offsets and storage sizes\n                    |\n         metadata ONLY, not live object values",
          observe: { view: "kernel", type: "task_struct", steps: ["Inspect task_struct, then follow mm_struct or files_struct as type links.", "Read the source/build context, partial-tool diagnostics and full padding/bitfield annotations."], limit: "No kernel addresses, object dereferencing, selected-PID task_struct lookup or live field values are provided. Public layouts come from one recorded kernel build." },
          commands: [
            { text: "pahole --version", note: "Check the explicitly installed tool before trusting format support." },
            { text: "pahole -F btf -C task_struct /sys/kernel/btf/vmlinux", note: "Read type metadata where BTF exists and is accessible; unsupported kinds and missing types need explicit handling." },
          ],
          pitfalls: ["Do not hard-code offsets from the public demo into another kernel build.", "Cacheline markers are pahole rendering assumptions, not measured CPU cache topology."],
          question: { prompt: "The demo shows a particular task_struct size. Does every process on your laptop allocate an object with exactly that size and those field offsets?", answer: "No. The demo is metadata from one kernel build, not your kernel or a live object census. Even matching release strings are not independent build-identity verification. Inspect an appropriate source, preserve tool diagnostics and distinguish type size from total live task-associated memory." },
          types: ["task_struct", "mm_struct", "files_struct", "file"],
        },
        {
          id: "evidence-method", title: "From a symptom to a falsifiable hypothesis",
          outcome: "State what is observed, what is inferred and which check could change your mind.",
          model: [
            "Begin with the symptom, impact, target and time window. Preserve process lifetime, namespaces and source provenance. Take a small set of bounded observations and form competing explanations. Choose the next check because it distinguishes those explanations, not because it adds another dashboard metric.",
            "A point value, an interval delta and a historical event describe different timescales. Unknown, denied, unsupported and not selected are not zeros and not a clean bill of health. An empty warning list means no rule fired on available evidence; it does not certify the system. Investigate before changing limits, killing tasks, deleting data or starting broader instrumentation.",
          ],
          diagram: "symptom + scope + time\n          |\n      observations\n          |\n competing hypotheses\n          |\n smallest discriminating check\n          |\n revise explanation / preserve uncertainty",
          observe: { view: "health", steps: ["Open a finding and separate evidence, interpretation, hypotheses and safe next checks.", "Inspect coverage and non-triggering observations before drawing a global conclusion."], limit: "Rule thresholds are investigation policies, not universal failure definitions. Several resource families can remain unmeasured." },
          commands: [
            { text: "date -Is", note: "Record wall-clock context; timestamps from different hosts still need clock-alignment care." },
            { text: "cat /proc/$$/limits", note: "An example of a scoped observation, not proof that limits explain the symptom." },
          ],
          pitfalls: ["Correlation, a warning severity and a plausible story are not a root-cause proof.", "Do not describe missing or denied evidence as a healthy measurement."],
          question: { prompt: "Health shows no findings, but filesystem and process access were denied. Can you write 'system healthy' in an incident report?", answer: "No. State that no rule fired within the successfully observed scope and identify denied coverage. The missing measurements may contain the relevant problem. A useful next step is obtaining the smallest authorized observation that tests a concrete hypothesis, not weakening protections or converting unknowns into zeros." },
        },
        {
          id: "case-disk-full", title: "Capstone: a service says the disk is full",
          outcome: "Choose between block, inode, quota and reference-lifetime explanations.",
          model: [
            "First identify the failing operation, exact errno and path in the application's mount context. Check blocks available to the caller, inode accounting and relevant quota evidence. Then explain discrepancies: an unlinked-open file, filesystem snapshots, sparse allocation and reserved space can make simple size comparisons misleading.",
            "Keep EMFILE and ENFILE on a separate descriptor/open-file branch; they are not byte or inode exhaustion. Avoid summing every visible FD's size as unique disk usage. If an open-deleted object is involved, verify actual link count, backing filesystem and reference scope before recommending an application-coordinated reopen or any other change.",
          ],
          diagram: "operation fails\n   +-- EMFILE / ENFILE -> descriptor / open-file limits\n   +-- ENOSPC --------> blocks OR inode/metadata capacity\n   +-- EDQUOT --------> applicable quota\n   +-- df/du mismatch -> allocation / links / snapshots / scope\n\nVerify the correct mount before comparing branches",
          observe: { view: "health", steps: ["Compare the inode-headroom and deleted-open demo findings as two separate pieces of evidence.", "Follow their guided cases and note that neither is a claim of actual demo exhaustion."], limit: "The demo has low inode headroom, not a real ENOSPC incident. Quota metadata and exact unique reclaimable bytes are not fully collected." },
          commands: [
            { text: "df -h .", note: "Use the actual failing mount instead of an unrelated root filesystem." },
            { text: "df -i .", note: "Differentiate inode pressure from byte capacity before planning any intervention." },
          ],
          pitfalls: ["Do not delete unrelated files, truncate open FDs or raise process limits without evidence.", "A threshold warning is not the same as an observed failing allocation."],
          question: { prompt: "A service gets EDQUOT, df -h and df -i both show headroom, and an unrelated process has an unlinked log. Which observation best directs the next check?", answer: "The exact EDQUOT from the service's operation directs investigation toward the applicable user/group/project quota in the correct filesystem context. Global headroom does not rule that out. The unrelated log can be a separate real issue but does not, without further evidence, explain this service's quota failure." },
          concept: "space-quotas",
        },
        {
          id: "case-slow-service", title: "Capstone: a slow service with idle host CPU",
          outcome: "Explain latency using scoped, time-aligned evidence across resource boundaries.",
          model: [
            "Low host-average CPU does not establish spare capacity for a particular workload. Its eligible CPUs, CPU quota, locks, memory reclaim, I/O, peer services and network phases can all constrain progress. Begin with which requests are slow and whether their time is execution, runnable queueing or blocked waiting.",
            "Use process/thread identity, interval CPU and pressure, cgroup events, I/O and socket state to narrow the branch. Resolver configuration is not lookup latency, a TCP state is not a complete request trace, and a syscall's elapsed time is not all kernel CPU. Choose explicit tracing/capture only when authorized and when its scoped evidence can distinguish the remaining hypotheses.",
          ],
          diagram: "slow request\n  +-- executing? -> per-thread CPU / eligible CPUs\n  +-- runnable?  -> contention / quota / CPU pressure\n  +-- blocked?   -> locks / reclaim / I/O / peers\n  +-- network?   -> naming / connect / transfer / application\n\nAlign target, interval and evidence before combining them",
          observe: { view: "health", steps: ["Inspect CPU, memory, I/O and TCP coverage before choosing one branch.", "Move to the corresponding evidence view; do not start every instrument as a default response."], limit: "LinuxScope does not provide complete allocation stacks, lock causality, scheduler-latency distributions or a full libc-to-kernel-to-wire request timeline." },
          commands: [
            { text: "cat /proc/pressure/cpu /proc/pressure/memory /proc/pressure/io", note: "Compare available stall evidence while preserving scope/window and unsupported-source errors." },
            { text: "ps -L -p $$ -o pid,tid,stat,wchan:24,comm", note: "Use an authorized service PID in place of $$ for its task snapshot; this alone is not a latency profile." },
          ],
          pitfalls: ["More metrics do not automatically mean a better explanation.", "A mitigation can improve the symptom without proving the original root cause; document the remaining uncertainty."],
          question: { prompt: "The host is mostly idle, the service has an interval throttling increase, and its CPU budget is much smaller than its allowed CPU set. What can you responsibly report?", answer: "Report observed CPU-bandwidth throttling in the measured cgroup scope/window as a supported hypothesis for the service's latency, not proof for every slow request. Correlate with request timing and inspect applicable ancestor policy. Rule out relevant competing waits and evaluate any change through an approved workload test rather than blindly adding threads or raising limits." },
          concept: "cpu",
        },
      ],
    },
  ],
};
