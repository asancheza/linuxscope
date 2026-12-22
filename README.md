# LinuxScope

**Linux internals, made visible.** A Rust CLI, TUI and embedded local web dashboard sharing one read-only collector.

The goal is stronger *combined investigations* than switching between isolated
tools: follow a process into threads, memory, descriptors, files and sockets,
then connect explicit tracing evidence to kernel activity. This is a direction,
not a claim of feature parity with top, free, df, tcpdump, readelf or perf.

The web workspace uses a compact, Linear-inspired design: persistent navigation,
process inventory and inspector, resource relationships, dark/light themes,
keyboard navigation and a command palette. No frontend framework or runtime
dependencies are required.

[Project homepage](https://alejandrosanchezacosta.com/linuxscope/) ·
[Explore the interactive demo](https://alejandrosanchezacosta.com/linuxscope/demo/) ·
[Source on GitHub](https://github.com/asancheza/linuxscope)

## What works in this MVP

- System memory, uptime, load averages and visible processes.
- Process state, parent, threads, RSS, FD count and FD soft limit.
- Threads & CPU: sampled utilization per logical CPU and thread, user/kernel,
  idle/iowait/steal breakdown, thread affinity, last CPU, nice, context-switch
  rates and exposed wait-channel symbols.
- Native ELF file/process inspection: headers, entry, interpreter, loader
  segments, sections, symbol-table entry counts and DT_NEEDED declarations.
- Explicit CLI launch under installed GDB, stopped at the first instruction.
  This is a terminal debugger adapter, not an integrated browser debugger.
- Memory Explorer in CLI/web: kernel counters, process RSS/PSS rollup and
  expandable virtual mappings, without reading memory contents.
- Storage Explorer in CLI/web: filesystem capacity/inodes and sampled block
  IOPS, throughput, completed-read/write mean latency and weighted queue estimate.
- Descriptor targets, offsets, octal flags, mount IDs and device/inode identity.
- TCP/UDP (IPv4/IPv6) and Unix sockets correlated with process descriptors.
- Resource relationships in the web interface and JSON graph export.
- Real, bounded `open` / `dup` / `fork` / `unlink` educational experiment.

No eBPF, integrated syscall timeline, historical storage, automatic diagnosis,
fleet monitoring or resource-exhaustion injection yet. This is not a replacement
for `strace`, `perf`, `lsof` or a production monitoring system.

## Build and run

Requires a current stable Rust toolchain (Rust 1.96 or later recommended).

```sh
cargo build --release
./target/release/linuxscope                   # interactive TUI, Linux only
./target/release/linuxscope snapshot
./target/release/linuxscope snapshot --json
./target/release/linuxscope process 1234
./target/release/linuxscope fd 1234 --json
./target/release/linuxscope graph --pid 1234
./target/release/linuxscope cpu
./target/release/linuxscope threads 1234 --interval-ms 500 --json
./target/release/linuxscope binary /usr/bin/ls
./target/release/linuxscope binary --pid 1234 --json
./target/release/linuxscope debug /bin/echo -- hello
./target/release/linuxscope memory --pid 1234 --json
./target/release/linuxscope disk --interval-ms 500
./target/release/linuxscope web --listen 127.0.0.1:8080
./target/release/linuxscope explain fd
./target/release/linuxscope lab list
./target/release/linuxscope lab run fd-relations --hold 120
```

The web assets are embedded in the binary; Node.js and external CDNs are not required.
Open the **numeric loopback URL** printed by the server, not `localhost`.
The TUI supports arrows or `j`/`k`, Enter to inspect, Esc to return, `r` to refresh,
`t` to inspect the selected process's threads/CPU (or return to descriptors),
and `q` or Ctrl-C to quit. Processes are ordered by PID. CPU percentages use two
real samples, never a lifetime average or a single snapshot. CPU/thread commands
accept sampling intervals of 50–2000ms; the web and TUI sample for 200ms.
Web refresh is every 3 seconds; TUI every 2 seconds.

### Educational web demo and GitHub Pages

The GitHub Pages edition is a **static, illustrative dataset**, not a connection
to your host. It cannot inspect your operating system or execute commands.
The persistent demo banner identifies the data source; refreshing keeps the
same fixed fixture. The browser FD playground is also explicitly a simulation.

The same UI can be previewed locally with `linuxscope web`, then visiting
`http://127.0.0.1:8080/?demo=1`. Without that explicit parameter, the local app
uses the real collector and never substitutes demo data for collection errors.

Build the static site with Node.js 20 or later:

```sh
node scripts/build-pages.mjs
node --test tests/pages.test.mjs
```

`dist/` contains the project homepage at its root and the workspace at `/demo/`,
including actual TUI captures and the licensed Inter font, with relative
asset paths that work under a GitHub project Pages URL. Publish its contents to the
`gh-pages` branch and configure Pages to deploy that branch's root. No Linux APIs,
credentials or local process data are included. The source of truth remains `web/`;
do not manually maintain a second copy of the interface.

Navigation: `1`-`9` switch sections (`8` opens Threads & CPU, `9` Binary & ELF);
`M` opens Memory and `D` Storage. `/` filters processes, arrows move between
process rows, Enter inspects, `R` refreshes and Ctrl/Cmd-K opens navigation search.
The UI theme toggle is session-local and does not store browser preferences.

### Linux vs macOS

Live collection requires Linux with `/proc` mounted. On macOS, the help,
explanations and Unix FD lab work, but the lab skips its Linux fork demonstration.
The web interface also opens for educational content, with an explicit error
instead of live metrics. Monitoring fails rather than substituting simulated data.
Use a Linux VM for full host inspection. A container shows its own PID/mount/network
namespace view, **not your macOS host**.

With an already running Linux Docker engine:

```sh
docker build -t linuxscope .
docker run --rm -it linuxscope
docker run --rm linuxscope snapshot --json
docker run --rm linuxscope lab run fd-relations
```

The default container needs neither `--privileged` nor host `/proc` mounts. It sees
only container-visible processes; kernel/global memory counters may still reflect
the Linux VM host rather than the container's cgroup quota. For web access use a
Linux VM and an SSH tunnel, rather than exposing the container port:

```sh
# On the Linux VM:
linuxscope web --listen 127.0.0.1:8080
# On your laptop, in another terminal:
ssh -N -L 8080:127.0.0.1:8080 user@linux-vm
```

### FD lab

```sh
linuxscope lab run fd-relations --hold 120
# In a second terminal, use the PID printed by the lab:
linuxscope fd PID
cat /proc/PID/fdinfo/FD
lsof -p PID
```

The lab creates a private temporary directory and a ten-byte file, then verifies:

1. A cloned descriptor shares the original's offset; a separate open does not.
2. On Linux, a forked child can change the inherited OFD's offset seen by the parent.
3. After unlink, the pathname is gone but the open file is still readable.
4. All lab descriptors are closed and the directory is removed on normal completion.

`--hold` is bounded to 0–300 seconds. No limits are changed, no unrelated process
is touched, and no disk/memory/FD exhaustion is induced. Abrupt termination can
leave the tiny temporary directory; the kernel closes process FDs on exit.

## Interpret observations correctly

> A file descriptor belongs to a process's descriptor table, an open file
> description belongs to the kernel, and an inode represents a filesystem object.
> Multiple descriptors can reference one OFD; multiple OFDs can reference one inode.

Inode numbers need filesystem/device identity. Two FDs with the same inode,
offset and flags do **not** prove shared OFDs. The graph deliberately connects
descriptors to **observed targets** and does not invent OFD nodes or edges.
The lab can demonstrate sharing because it controls how the FDs were created.
The `unlinked` flag comes from link count, not a filename suffix.
FD flags include descriptor-specific close-on-exec as exposed by Linux fdinfo.

Collection is best-effort and non-atomic: processes exit, descriptors change,
and inodes/PIDs can be reused. Selected PIDs are checked for reuse during a sample
using start ticks. No cross-sample process lifetime identity is promised.
Permission failures are surfaced as warnings, not zero counts; process details
can fail independently. Use the same user as the target process where possible.
Do not run the web server as root to bypass restrictions.

Socket correlation reads the selected process's network namespace tables.
Sockets from other namespaces or protocols may not be resolvable; warnings identify
these gaps. The graph does not claim to reconstruct kernel reference counts.
JSON encodes device/inode/mount identities and FD offsets as decimal strings
(or `null`) so browser clients do not lose 64-bit precision.
Anonymous inode targets are kept separate per FD in the graph: different anonymous
kernel objects can expose the same device/inode pair.

The web server is read-only and loopback-only, rejects foreign Host/Origin and
cross-site browser requests, and has no authentication or TLS. It is intended for
a trusted single-user workstation/VM, not a multi-user hosted service. Local
software/users can still access it. It exposes process names, paths and endpoints;
handle JSON exports accordingly. Labs are CLI-only and never callable over HTTP.
Reading every visible process's FD directory costs work; refresh rates are fixed
and this MVP is not designed for very large hosts.

### Reading thread and CPU observations

`linuxscope cpu` samples `/proc/stat`; `linuxscope threads PID` additionally
samples `/proc/PID/task/TID/{stat,status,wchan}`. The web uses `/api/cpu?pid=PID`
only while its Threads & CPU view is open. CPU counters describe the visible
Linux kernel, not necessarily a container's quota or only its allowed CPUs.

Thread 100% means one logical CPU. Aggregate CPU percentages average the visible
logical CPUs; they are not physical-core counts. Guest time is already included
in user/nice accounting and is not added twice. Busy excludes idle, iowait and
steal, which are reported separately. Decreasing/unchanged CPU counters, new
threads and reused task identities produce unavailable rates, not fabricated zeros.
Short intervals have clock-tick granularity noise.

`R` means running **or runnable**; `D` is uninterruptible sleep, not proof of disk
I/O. Last CPU is not affinity. Allowed CPUs are the thread's current
affinity/cpuset, not its cgroup CPU quota. A wait channel may be hidden or zero for
an executing thread; a futex symbol does not prove contention. Context switches
alone do not establish a performance problem. Thread identity is checked during
sampling, but observations across files are not atomic.

### Memory and storage scope

`memory --pid PID` reads kernel meminfo, process status, smaps_rollup and maps.
Unavailable rollup/maps appear as null with warnings; a missing PSS is never
replaced by RSS. Addresses and byte counts use exact JSON strings. The browser
shows up to 1,000 expandable mappings; CLI JSON includes the collected map list
(an explicit 8 MiB maps input limit). Rollup RSS/PSS is process-wide, not
per-mapping residency. Cgroup limits, allocation call stacks and page-fault rates
remain planned.

`disk` reads the collector's mountinfo and samples diskstats, with statvfs
capacity only for known local filesystem types. Virtual, network, FUSE, autofs
and unknown filesystem types keep null capacity with an explicit note, avoiding
intentional remote/automount queries; local filesystem calls can still block.
Available space is distinct from free space. There is no recursive du scan,
directory/file browser or per-process I/O attribution yet. Mounts, partitions and
stacked devices may overlap, so rows are never summed as a unique total.
IOPS/throughput and mean read/write latency come from interval deltas. Missing
or reset counters are unknown; idle devices have zero IOPS but unknown latency.

### ELF to a stopped process

`binary PATH` parses ELF natively on any supported host without executing it
(regular files up to 128 MiB). `binary --pid PID` reads `/proc/PID/exe` on Linux.
Addresses and sizes preserve integer precision in JSON. DT_NEEDED lists declared
names, not a resolved/transitive dependency graph; LinuxScope never runs `ldd`.
Loader segments, not section names, control loading. ET_DYN alone does not
distinguish a PIE executable from a shared object.

`debug PATH -- ARGS...` explicitly launches the selected ELF under an already
installed **GDB on Linux**, using `starti`. GDB initialization files, automatic
script loading and startup through a shell are disabled. This executes your
program with your permissions, is **not a sandbox**, and requires an interactive
terminal. There is no automatic sudo or debugger installation. The standard
LinuxScope Docker image does not include GDB.

For dynamically linked executables the initial stop is often in the ELF
interpreter, not the executable's `_start` or `main`. The kernel has already
prepared the initial mappings/stack. In GDB:

```text
info inferiors            # inferior PID; inspect it from another LinuxScope terminal
info proc                 # process information
info proc mappings        # runtime mappings, unlike static ELF addresses
info registers
x/8i $pc
si                        # single instruction
ni                        # next instruction, stepping over calls
break main                # only if the symbol can be resolved
continue
catch syscall             # syscall entry/exit stops, not instruction stepping
info threads
thread apply all bt
```

Source stepping, variables and meaningful backtraces depend on symbols, DWARF,
optimization and unwind information. This adapter hands control to GDB; it does
not yet provide a LinuxScope timeline, graphical stepping or kernel debugging.
The read-only HTTP API accepts only a PID for ELF inspection and **never launches
a program or accepts an arbitrary file path**.

### Complementary tools

LinuxScope should connect evidence, not reimplement every mature specialist.
Apart from the GDB launcher above, these are researched integration candidates,
**not installed or active LinuxScope backends**:

| Tool | Complementary role | Important boundary |
|---|---|---|
| [Ghidra](https://ghidra.re/ghidra_docs/GhidraClass/Debugger/A1-GettingStarted.html) | Static disassembly/decompilation and a debugger connected to GDB on Linux | Decompiled pseudocode is not recovered original source; native LinuxScope/Ghidra synchronization is not implemented |
| [rr](https://rr-project.org/) | Record a failure and replay it deterministically with reverse execution in GDB | Requires supported CPU/performance-counter and kernel configuration; do not assume VM compatibility or use recordings as native multicore performance measurements |
| [perf](https://perfwiki.github.io/main/) | CPU profiles, hardware counters and call stacks | Kernel permissions, hardware events, symbols and sampling overhead must be checked |
| [Valgrind Helgrind](https://valgrind.org/docs/manual/hg-manual.html) | pthread misuse, lock-order problems and potential data races | Instrumented execution changes timing; custom synchronization may need annotations |
| [Valgrind Massif](https://valgrind.org/docs/manual/ms-manual.html) | Heap growth and allocation-time profiles | Heap is not equivalent to process RSS/PSS; stack profiling is optional |

Use the ELF/process identity to move between these views. Exported traces, core
dumps and memory recordings may contain sensitive process data; sharing them
must be explicit.

## Development

```sh
cargo fmt --check
cargo clippy --all-targets -- -D warnings
cargo test
node --test tests/pages.test.mjs
```

Linux tests include actual duplicate/unlinked file and listening-socket collection.
macOS tests cover parsing, graph semantics and the portable part of the FD lab.
Browser fixtures and the project-Pages asset layout have dependency-free Node tests.

## Layout

`collector` and `model` form the shared library; `main`, `tui` and `web` consume it.
`lab` holds the bounded experiment. `web/` contains dependency-free embedded assets.
Keep this single crate until real module boundaries justify a Cargo workspace.

## Terminal screenshots

These are real ANSI terminal captures from the Ratatui app in an unprivileged
Linux container, rendered to PNG. Metrics describe the Linux VM/container view,
not the macOS host. The descriptor capture targets the lab's own temporary file.

![Process explorer](site/media/tui-processes.png)
![Descriptor inspection](site/media/tui-descriptors.png)

## Troubleshooting roadmap

Troubleshooting is the primary purpose; educational explanations support
investigation rather than turning the product into a lab platform.

The following are planned, **not implemented in v0.1**:

- Scheduler/run-queue latency, CPU topology/NUMA, cgroup quotas/throttling and
  CPU/memory/I/O PSI, beyond the implemented CPU/thread counters.
- Memory cgroup limits/pressure, per-region residency, allocation stacks,
  page-fault rates and temporal comparisons, beyond the implemented maps/rollup.
- Per-process storage I/O attribution, bounded explicit directory-size analysis
  and filesystem/device graph relationships, beyond the implemented capacity/I/O.
- Interface throughput/errors/drops and TCP retransmission/queue evidence.
- Traffic Inspector: select a process/connection, explicitly start and stop a
  bounded capture, then inspect a frozen packet timeline with expandable
  Ethernet/IP/TCP/UDP and visible DNS/HTTP fields. Include capture duration/size
  limits, drop/truncation indicators and PCAP export.
- ELF symbol browsing, disassembly, DWARF and runtime mapping correlation, beyond
  the implemented static headers/segments/sections and symbol-table counts.
- Both native Aya eBPF instrumentation and optional strace/perf/bpftrace adapters.
- Evidence-backed diagnostic hypotheses and next investigation steps.
- User-to-kernel evidence navigation: PID/TID to syscall, VFS/socket and traced
  kernel events, preserving namespaces, lifetimes and attribution uncertainty.

Instrumented tracing will need explicit permission and kernel capability checks;
it must not silently auto-elevate, execute through a shell, or claim unsupported
kernel features. Basic collection should remain useful without those backends.

Traffic capture is planned, not currently available. `tcpdump` has no native PID
filter: process attribution requires socket/flow correlation, with namespace
and process-lifetime caveats, or explicitly permissioned eBPF instrumentation.
Encrypted TLS application payloads must remain identified as encrypted, not
presented as decoded HTTP. Capture privileges belong in an explicit helper, not
an elevated web server; payload capture should be opt-in because it may contain
sensitive data.

## License

MIT.

The bundled Inter typeface is distributed under the SIL Open Font License 1.1;
see `web/Inter-LICENSE.txt`.
