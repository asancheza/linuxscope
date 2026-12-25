# LinuxScope

**Linux internals, made visible.** A Rust CLI, TUI and embedded local web dashboard with read-only collection and explicitly started, bounded capture/tracing.

The goal is stronger *combined investigations* than switching between isolated
tools: follow a process into threads, memory, descriptors, files and sockets,
then connect explicit tracing evidence to kernel activity. This is a direction,
not a claim of feature parity with top, free, df, tcpdump, readelf or perf.

The web workspace uses a compact, Linear-inspired design: persistent navigation,
process inventory and inspector, resource relationships, dark/light themes,
keyboard navigation and a command palette. No frontend framework or external
CDN is required. The optional local terminal embeds Resh UI and Ghostty WASM.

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
- Kernel Types in web/CLI: bounded installed-pahole inspection of named
  structs/unions from running-kernel BTF or a startup-configured DWARF/BTF file.
  Member type navigation, offsets/bit positions, storage sizes and full
  padding/hole annotations; no live kernel objects or pointer dereferencing.
- Memory Explorer in CLI/web: kernel counters, process RSS/PSS rollup and
  expandable virtual mappings, per-region RSS/PSS, memory PSI, cgroup-v2
  limits/events/pressure and sampled minor/major faults, without reading memory contents.
- Storage Explorer in CLI/web: filesystem capacity/inodes and sampled block
  IOPS, throughput, completed-read/write mean latency and weighted queue estimate.
  Explicit rooted metadata browsing/scanning, apparent versus allocated bytes,
  selected-process I/O rates and open-deleted descriptor evidence.
- Traffic Inspector: bounded native AF_PACKET capture, initial process/socket
  correlation, expandable packet-local Ethernet/IP/TCP/UDP/DNS/visible HTTP layers
  and stopped-session PCAP export; no tcpdump dependency or TLS decryption.
- Timeline / Trace: explicit installed-strace syscall attachment and installed
  perf-stat counter sessions, selected TIDs, boundaries/raw evidence and limits.
- On/off-CPU profiling in Timeline / Trace: explicitly started installed-perf
  stack capture, weighted stack tables and interactive flamegraphs, with missing
  symbols/stacks, lost events, bounds and incomplete scheduler intervals retained.
- Resolver / DNS: selected-process-root NSS, hosts and resolv.conf evidence,
  kept distinct from actual syscall/packet observations; no DNS queries issued.
- Boot → services: current-boot kernel/PID1 evidence, explicit firmware/GRUB
  gaps and optional bounded systemd/journal/service evidence, not a boot recording.
- Descriptor targets, offsets, octal flags, mount IDs and device/inode identity.
- TCP/UDP (IPv4/IPv6) and Unix sockets correlated with process descriptors.
- Resource relationships in the web interface and JSON graph export.
- Health / Warnings in CLI and web: bounded, evidence-backed findings with
  source/time/scope/window/thresholds, severity filters, collected observations
  and explicit coverage gaps. Empty findings never certify a healthy system.
- Explicit investigation history in Health: up to 60 in-memory samples / ten
  minutes, manual by default or explicitly opted-in periodic sampling,
  browser-only offline import and evidence-referenced local notes, pinned PID/start plus available boot/namespace identity, scoped metric
  graphs and before/after comparisons. FD retention, memory growth, CPU quota,
  slow-process, disk-full and failed-connection paths separate hypotheses,
  existing Health evidence and next verification. Explicit redacted JSON export
  never includes terminal content or capabilities.
- Explicit capability diagnostics distinguish installed tools, readable metadata
  and actual capture usability without starting capture or elevating privileges.
- Contextual concept drawers and ten guided troubleshooting families: inode
  headroom, blocks/quotas, deleted-open files, FD/OFD limits, memory pressure,
  CPU/load/quota, I/O waits, TCP states, process states and permission failures.
  Each separates observations from hypotheses and offers safe verification,
  not repair actions or failure-injection experiments.
- Understand: a progressive English course with ten modules and 55 lessons.
  Each combines a mental model, schematic diagram, scoped LinuxScope observation,
  read-only command suggestions, common mistakes and a reasoned diagnostic question.
- Five interactive schematic models (exec, faults, dup/fork, DNS and boot), plus
  deeper locks/deadlocks, slab, NUMA/huge pages, durability, routing/MTU/retransmissions
  and boot-failure lessons. Four fixed CLI-only disposable-container labs connect
  actual isolated observations to Understand without injecting host failures.
- Real, bounded `open` / `dup` / `fork` / `unlink` educational experiment.
- Optional Resh local terminal: explicit startup opt-in, console capability
  authentication and Start. Process/resource and course shortcuts prepare
  command previews only; they never send input or execute a command.

No native Aya/eBPF, full kernel-internals tracing, persistent historical database,
automatic root-cause diagnosis, fleet monitoring or host failure injection.
This is not a replacement
for `strace`, `perf`, `lsof` or a production monitoring system.

## Build and run

Requires a current stable Rust toolchain (Rust 1.96 or later recommended).

```sh
cargo build --release
./target/release/linuxscope                   # interactive TUI, Linux only
./target/release/linuxscope snapshot
./target/release/linuxscope snapshot --json
./target/release/linuxscope health
./target/release/linuxscope health --pid 1234 --json
./target/release/linuxscope concepts
./target/release/linuxscope explain memory
./target/release/linuxscope cases inodes
./target/release/linuxscope process 1234
./target/release/linuxscope fd 1234 --json
./target/release/linuxscope graph --pid 1234
./target/release/linuxscope cpu
./target/release/linuxscope threads 1234 --interval-ms 500 --json
./target/release/linuxscope binary /usr/bin/ls
./target/release/linuxscope binary --pid 1234 --json
./target/release/linuxscope debug /bin/echo -- hello
./target/release/linuxscope memory --pid 1234 --json
./target/release/linuxscope memory --pid 1234 --interval-ms 500 --json
./target/release/linuxscope disk --interval-ms 500
./target/release/linuxscope files --root /path/to/your/data .
./target/release/linuxscope files --root /path/to/your/data logs --scan
./target/release/linuxscope io 1234 --interval-ms 500
./target/release/linuxscope capture 1234 --duration-ms 5000 --pcap capture.pcap
./target/release/linuxscope capture 1234 --namespace-endpoint-ip 127.0.0.53 --endpoint-port 53 --endpoint-protocol udp
./target/release/linuxscope trace 1234 --backend strace --tids 1234,1235 --duration-ms 2000
./target/release/linuxscope trace 1234 --backend perf-stat --duration-ms 2000
./target/release/linuxscope resolver 1234
./target/release/linuxscope boot
./target/release/linuxscope boot --unit example.service
./target/release/linuxscope web --listen 127.0.0.1:8080
./target/release/linuxscope web --storage-root /path/to/your/data --enable-capture --enable-tracing
./target/release/linuxscope web --enable-terminal --terminal-shell /bin/sh --terminal-cwd /path/to/your/work
./target/release/linuxscope explain fd
./target/release/linuxscope lab list
./target/release/linuxscope lab run fd-relations --hold 120
./target/release/linuxscope lab-container fd-exhaustion --allow-container --hold 5
```

The web assets are embedded in the binary; Node.js and external CDNs are not required.
Open the **numeric loopback URL** printed by the server, not `localhost`.
The TUI supports arrows or `j`/`k`, Enter to inspect, Esc to return, `r` to refresh,
`t` to inspect the selected process's threads/CPU (or return to descriptors),
and `q` or Ctrl-C to quit. Processes are ordered by PID. CPU percentages use two
real samples, never a lifetime average or a single snapshot. CPU/thread commands
accept sampling intervals of 50–2000ms; the web and TUI sample for 200ms.
Web refresh is every 3 seconds; TUI every 2 seconds.

### Optional local terminal

The default server has no terminal endpoints or shell. Start with
`linuxscope web --enable-terminal` to opt in. Open **Terminal** in the bottom
bar (or **Prepare in terminal** beside a course command), enter the ephemeral
capability printed only in the local server console into the masked field,
then choose **Authorize terminal** and the terminal widget's **Start**.
Authorization/mounting alone starts no process. The capability is kept only
in page memory, never in URLs or browser storage; closing clears it. Restarting
the server invalidates it. Do not share the console or its output. Use the exact
numeric loopback URL printed at startup; other Host/Origin values are rejected.

This is a **real shell on the server machine, as the server's current user**:
not read-only, not a sandbox and not elevated. It does not enter the selected
PID's mount, network, user or PID namespaces. The panel shows effective UID/GID,
the configured shell and its initial cwd after authorization; the running shell
may change its cwd. `--terminal-shell` must be an absolute executable path and
`--terminal-cwd` an existing directory (default: server cwd).

Shortcuts fill a separate read-only preview. Copy it, inspect the target and
submit explicitly in the shell or the widget's command input. Preparing,
changing lessons/PIDs, opening or reopening never sends terminal input.
Process previews retain the observed PID/start ticks; changed or unavailable
lifetimes disable copying until you prepare again. Manual commands are not
atomically lifetime-guarded: a numeric PID can be reused after the last sample.
Course commands stay literal; placeholders and shell variables are never
rewritten to the selected process. Missing tools and permission errors remain
normal shell errors. Close terminal ends the owned session; server shutdown
also stops sessions. Resh bounds sessions (one per capability owner), idle
time (5 minutes) and lifetime (30 minutes). Intentionally detached/daemonized
descendants are not contained; this terminal does not provide OS isolation.

Resh's Rust crates are pinned to an exact git revision in `Cargo.toml`.
`web/resh/provenance.json` records that same revision and the bundled UI/WASM
hashes. To update/reproduce assets after changing both Rust pins, use Node/npm
and git:

```sh
node scripts/update-resh.mjs
node scripts/update-resh.mjs --check
cargo build --locked
PLAYWRIGHT_MODULE=/absolute/path/to/playwright/index.mjs node --test tests/terminal-browser.test.mjs
```

The build script fetches that exact public revision into a temporary directory
under `target/`, runs its locked npm build, and copies the bundle, stylesheet,
WASM and license notices. Normal Rust builds use the checked-in assets and
require no sibling checkout or Node. The optional browser check executes only
an owned harmless `printf` command and reaps its own server/shell helpers.
The static Pages demo does not load Resh assets, request capabilities/tickets
or connect to a terminal; it explains native opt-in without simulating output.

### Educational web demo and GitHub Pages

The GitHub Pages edition is a **static, illustrative dataset**, not a connection
to your host. It cannot inspect your operating system or execute commands.
The persistent demo banner identifies the data source; refreshing keeps the
same fixed fixture. The browser FD playground is also explicitly a simulation.
Health demonstrates low inode headroom (not exhaustion) and the existing
unlinked-file descriptor fixture. Its numbers agree with Storage and FD views.
The ten guided investigations are static educational paths, not ten detected
incidents; they never become fictional facts in the live workspace.

The same UI can be previewed locally with `linuxscope web`, then visiting
`http://127.0.0.1:8080/?demo=1`. Without that explicit parameter, the local app
uses the real collector and never substitutes demo data for collection errors.

Build the static site with Node.js 20 or later:

```sh
node scripts/build-pages.mjs
node --test tests/pages.test.mjs tests/course.test.mjs
```

`dist/` contains the project homepage at its root and the workspace at `/demo/`,
including actual TUI captures and the licensed Inter font, with relative
asset paths that work under a GitHub project Pages URL. Publish its contents to the
`gh-pages` branch and configure Pages to deploy that branch's root. No Linux APIs,
credentials or local process data are included. The source of truth remains `web/`;
do not manually maintain a second copy of the interface.

Navigation: `1`-`9` switch sections (`8` opens Threads & CPU, `9` Binary & ELF);
`M` opens Memory, `D` Storage, `N` Traffic and `T` Timeline / Trace.
`B` opens Boot → services and `L` Resolver / DNS.
`K` opens Kernel Types; inspection is explicit and independent of the selected PID.
`H` opens Health / Warnings. Metric-label explanation buttons and finding
links open a keyboard-accessible drawer; Escape closes it and restores focus.
Navigation groups process context, resources and explicit instrumentation;
learning/labs remain secondary. The selected PID and start ticks stay visible
across investigative views; a changed lifetime requires explicit reselection.
`/` filters processes, arrows move between
process rows, Enter inspects, `R` refreshes and Ctrl/Cmd-K opens navigation search.
The UI theme toggle is session-local and does not store browser preferences.

### Understand: a guided Linux internals course

Open [Understand](https://alejandrosanchezacosta.com/linuxscope/demo/?view=learn)
or press `6` in the workspace. The English course progresses through **ten
modules and 55 lessons**, rather than a glossary of isolated definitions.
The reader opens directly on the syllabus and lesson, with scope/safety notes
in a compact disclosure instead of a separate introduction header.

| Module | Topics |
|---|---|
| User space and the kernel | Execution domains, syscalls/errors, interrupts/exceptions, procfs/sysfs, devices/drivers |
| Firmware to PID 1 | BIOS/UEFI, bootloaders/arguments, kernel startup, initramfs/root handover, namespace init, services/readiness |
| Binaries and runtime | ELF identity, segments/sections, exec, dynamic linking, symbols/relocations/debugging, startup/mappings |
| Tasks and communication | Processes/threads/clone, fork/exec/wait, runnable versus running, S/D waits, signals/job control, zombies/orphans/subreapers, IPC |
| CPU and scheduling | Utilization/load, affinity/quota, contention/latency, lock contention and deadlock cycles |
| Virtual memory | Mappings/faults/COW, RSS/PSS/cache/swap, reclaim/OOM, slab, NUMA and huge pages |
| VFS and storage | FD/OFD/inode, links/unlink, blocks/inodes/quotas, writeback/I/O, journaling and durability |
| Networking | Socket references, TCP lifecycle, NSS/DNS, capture boundaries, routing/MTU/retransmissions |
| Isolation and access | Credentials/permissions, namespaces, cgroup hierarchy |
| Investigation | Kernel layouts, hypothesis testing, disk-full and slow-service cases |

Every lesson includes a mental model, an explicitly schematic diagram, an
observable exercise linked to existing LinuxScope views, read-only terminal
suggestions with scope notes, common wrong conclusions, and a diagnostic
question with an initially hidden reasoned answer. Module references point to
Linux man-pages and kernel documentation. `task_struct`, `mm_struct` and file
reference models are introduced before the pahole lesson; type links inspect
layouts, never live kernel values.

The syllabus, previous/next controls and `lesson` URL parameter support direct
links, for example
[FD/OFD/inode](https://alejandrosanchezacosta.com/linuxscope/demo/?view=learn&lesson=fd-ofd-inode).
The reader works in the static demo and on non-Linux hosts. Prediction choices
show reasoned feedback; five schematic models require a supported prediction
before advancing. This is not live verification or a certification. The reader
does not execute commands or persist learner progress.
While Understand is active, new periodic native snapshot collection is paused.
An observation link opens the normal view and its read-only collection;
capture, tracing, scans and native pahole still require their explicit controls.
Previously started sessions and already in-flight requests can finish normally.

The curriculum lives in `web/course-data.js`; `web/course.js` renders the same
content in the embedded server and the hashed Pages build. Content/schema and
browser checks cover lesson flows, type/concept links, deep links, focus/mobile
navigation, unavailable lessons and the absence of native collection while reading.

### Health and concept-driven investigations

Open **Health / Warnings** or run `linuxscope health --pid PID --json`.
The optional process scope retains PID/start identity; namespace evidence and
timestamps remain attached to each source. Findings separate what was measured,
possible explanations, missing evidence and safe next checks. Coverage
distinguishes observed, partial, denied, unsupported, unknown and not selected.
Neither low utilization nor an empty finding list is a green system-health verdict.

Health never repairs, deletes, restarts, closes FDs, changes limits/quotas,
starts tracing or runs a recursive scan. Permission/errno evidence can come from
an **already captured**, matching process-lifetime trace; its historical time is
retained, not reported as a current failure. Quota enforcement and permissions
are not inferred from free blocks or mode bits. See each source's coverage notes.

Native Health reads local-filesystem capacity/inodes, bounded selected-process
FD/task/TCP evidence, global file-table counters, memory/swap/faults, block I/O,
CPU/memory/I/O PSI and available cgroup-v2 node limits/events/throttling. Sampling
is bounded to 128 mounts, 1,024 selected FDs, 128 selected tasks and 2,048 socket
rows per table; truncation remains partial coverage. Low-headroom policy is
at most 5% remaining; PSI attention starts at 10% avg10. These are investigation
policies, not universal definitions of failure. Unsupported inode totals never
mean full; busy CPU, TIME_WAIT, exit 137 or old OOM counters alone do not prove faults.

Quota metadata, effective ancestor limits, ACL/MAC/capability audits, persistent
trends and exclusive socket/OFD ownership remain gaps. Known-local filesystem
capacity calls can still block; row bounds are not a hard real-time deadline.
No remote/FUSE/autofs capacity probes or all-process descriptor scans are made.

`linuxscope concepts`, `linuxscope explain <concept-id>` and
`linuxscope cases [concept-or-case-id]` also work without Linux. CLI/API and
embedded/static web share one Rust concept/case catalog. After changing it, run
`node scripts/build-health-catalog.mjs`; `--check` verifies the generated asset.
Cases are symptom → concept → evidence → safe verification guides, not a
failure-injection product or substitute for observing the system.

### Explicit investigation history and export

In **Health / Warnings**, select an observed process and a symptom, then choose
**Start history**. Manual is the default: **Sample now** retains another Health
measurement only when requested, at least one second apart. Alternatively check
**Opt in to periodic sampling** before Start: interval 1–60 seconds, duration
between the interval and 600 seconds, and 2–60 samples including the baseline
(UI defaults: 5 seconds / 60 seconds / 12 samples). One server worker schedules
from a monotonic clock, skips missed slots and never overlaps history collectors.
Manual Sample is disabled for that record. **Stop history** cancels scheduled
work and freezes the record; late in-flight results are discarded.
Navigation, periodic dashboard refresh and terminal input never add samples.
**Load retained history** reads the server's existing record without collecting.
One bounded session is retained in memory, not browser storage or a database;
restart loses it. A new Start replaces a stopped history. All local clients share
this single-user server record.

PID and exact decimal start ticks pin the lifetime. PID/network namespaces and,
where readable, boot and mount namespace identities must remain unchanged.
Exit/reuse, namespace change or collection failure stops history and discards
the failed sample. Unknown identities remain explicitly unknown. Measurements
are non-atomic; Health's source limits and denied/partial coverage still apply.
Known-local filesystem capacity calls can block, so collection is not a hard
real-time deadline. Stop cannot interrupt arbitrary blocking filesystem reads;
restart is rejected while a collector finishes, and shutdown joins owned workers.
The server sampler can continue while its browser is closed, until its explicit
bounds, Stop, target exit/identity failure or server shutdown.
Browser status refresh is GET-only and bounded; a read error pauses it until
explicit Load, never starts replacement collection or substitutes demo evidence.

Compare an earlier and later sample using exact source/scope/key identity.
FD/RSS/fault/CPU/socket/PSI/cgroup/filesystem values have source/time context.
RSS and memory sizes are bytes; faults/FDs are counts, CPU 100% is one logical
CPU, and PSI avg10 is percent. Counter decreases are resets, not negative
activity; missing/partial values are gaps, not zero. Rates and interval deltas
come from Health's measured monotonic windows, never extrapolated between
snapshots. A changed cgroup or mount scope produces separate series, not a
cross-scope delta. Graphs and growth alone never establish a leak or cause.

Native **Export redacted JSON** is an explicit POST and local download. The artifact
includes numeric snapshots, context/lifetime IDs, timestamps, coverage statuses
and generated hypotheses/verification steps. Supported errno evidence from an
already frozen matching trace retains its historical timestamp/session reference;
collector read errors remain distinct from application failures. No trace starts
from history. The export omits paths, hostnames, endpoints,
commands, environment, raw findings/coverage details, raw traces, terminal content
and authentication tokens by construction. Review retained PID/start, boot and
namespace identifiers before sharing. There is no automatic terminal recording,
upload. **Offline JSON** reads a selected file in the browser only: schema v1,
at most 8 MiB, 60 samples and 256 metrics per sample, strict keys/types/exact
decimal identities/numeric values/metric aliases and evidence references.
Invalid, oversized or command-bearing records are rejected. Import does not
modify server history or issue native requests; an already opted-in server worker
may continue. **Return to retained history** restores browser context. Imported
provenance, completeness and scope claims remain unverified; matching redacted
aliases are artifact-local, not proof of native scope. No collector, trace,
command or terminal is reconstructed. Default re-export omits imported prose.

**Manual notes & conclusions** require a selected sample/metric reference.
They live only in browser memory, are user-authored rather than diagnoses, and
are omitted from default export. Explicitly checking **include unredacted manual
notes** adds them to that one local download with a warning; text is not
automatically sanitized, so review for secrets. No local notes are sent to the
server. Hypotheses link to real Understand lessons and fixed Resh verification
commands for the currently reselected PID/start; preparation never executes or
records terminal input. Offline records cannot prepare commands.
Demo history uses labeled synthetic manual or bounded timed points, not
measurements, and never contacts native APIs.

### Explicit on/off-CPU profiles

Start the server with `--enable-tracing`, then open **Timeline / Trace** and
explicitly start an on-CPU or off-CPU profile for the selected PID/start identity.
Mounting the panel, changing modes or process selection never starts capture.
The running session stays pinned; **Update profile** reads progress and **Stop**
ends capture. Each request is bounded to 100–30,000ms, 10,000 retained samples
and 4 MiB raw capture output; decoding is separately byte/sample bounded.
Shutdown stops/reaps owned perf processes.

On-CPU uses installed `perf record` callchains and decoded `perf script` stacks;
width is sampled weight, not elapsed chronology or exact CPU percentage.
Sampling is 99Hz with frame-pointer callchains capped at 64 frames; optimized
code without frame pointers/symbols can produce incomplete stacks. The UI shows
at most 200 stacks per category with omitted counts and category normalization.
Off-CPU uses sched_switch/wakeup events filtered to initially selected TIDs and
separates observed blocked time, runnable waiting and unclassified intervals.
It requires the initial/host PID namespace: scheduler event IDs are not
container-local PIDs. It does not enter namespaces, elevate privileges, install
tools or enable tracefs. No wakeup/stack is replaced with an invented I/O/lock cause.
Unresolved frames, missing stacks, lost events, truncation and incomplete
intervals remain visible. Empty capture is not proof of no work/waiting.

Native capture requires installed compatible perf, readable tracepoints for
off-CPU, and kernel permission. Current Docker validation denied perf_event_open
and lacked usable scheduler tracefs; successful native stack capture is therefore
**not verified in that environment**. Parser fixtures and illustrative flamegraphs
are separate from native results, never a fallback for denial.

Successful native on/off-CPU capture remains **pending**, by explicit choice;
no VM setup or permission elevation is performed. On an independently prepared,
compatible Linux environment, run:

```sh
python3 tests/profiling_verify.py /absolute/path/to/current/linuxscope
```

This strict verifier needs existing `cc`, `perf`, the initial PID namespace,
readable scheduler tracepoints and capture/kernel-callchain permissions. It builds
an owned frame-pointer workload and captures each mode for 3 seconds. PASS requires
completed capture without losses/unparsed events/byte or sample caps, resolved
`burn_cpu` frames with at least 20 on-CPU samples, and at least 10 scheduler events,
100ms blocked time, positive runnable wait and resolved wait/scheduler frames.
BLOCKED exits 2 for environment/permission restrictions; FAIL exits 1 for
insufficient evidence. Parser/unit checks do not satisfy these native thresholds.

### Explicit capability diagnostics

In **Timeline / Trace**, **Run diagnostics** performs the read-only, bounded
`POST /api/capabilities/probe`. Opening/mounting the panel never probes.
It checks fixed perf/strace/Docker versions, current process namespaces,
capabilities/seccomp/kernel knobs, tracepoint access and current cgroup-node limits.
Docker daemon version and the default prepared image use read-only queries.
Installation, available metadata and actual operation are distinct; unknown or
blocked capture remains explicit. Image metadata is not attestation or enforcement,
and current cgroups do not prove a future lab's resources. No capture, ptrace attach,
namespace entry, mount, install, pull/build, privilege or daemon change is performed.
Demo diagnostics are explicitly static, never a native fallback.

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

### Disposable-container learning labs

The four fixed `lab-container` families are `fd-exhaustion`, `zombies`,
`deleted-open` and `cpu-throttling`. Understand links offer copy/prepare-only
commands and interpretation checks; no HTTP lab endpoint exists. Install/configure
Docker with a Linux engine yourself. The default prepared image is
`linuxscope-labs:python3.12-v1`; prepare it explicitly from the digest-locked
`scripts/lab-image/Dockerfile`:

```sh
# Requires the locked base already local; does not pull:
node scripts/prepare-lab-image.mjs --allow-build
# Explicitly allow fetching that one digest-locked base, if needed:
node scripts/prepare-lab-image.mjs --allow-build --allow-pull
linuxscope lab-container fd-exhaustion --allow-container --hold 5
linuxscope lab-container deleted-open --allow-container --hold 5
```

The official base is
`python:3.12.12-alpine3.22@sha256:848ba4413eb897e225159b8fc1b02094576cbae4aa73fc13142608ae2c8c0e32`;
no extra dependencies or global installation are added. Build metadata can vary;
runtime resolves an immutable local image ID rather than trusting a mutable tag.
Retain the pinned base locally: default-image consumers verify its layers,
environment and recipe against that base before running.
Opening Understand, copying/preparing a command or running a lab never builds/pulls
an image. `LINUXSCOPE_LAB_IMAGE` selects a trusted already-present image with `python3`.
The runner uses a fixed script/entrypoint and a disposable container with no host
mounts, no network, dropped capabilities, read-only root, private bounded tmpfs,
PID/memory/CPU limits and a low container-only FD limit. Hold is 0–20 seconds.
Only owned resources are manipulated; observations and recovery are checked
inside that container. Host-side evaluation requires actual failure/recovery
records, inspected safety configuration and confirmed exact-ID removal before
emitting `event=evaluation,status=passed`; exit zero alone is not proof of a lab.
Exact-ID cleanup is attempted on completion/error/interruption. An unavailable
Docker daemon or power loss can prevent cleanup and is not a success.
These labs do not exhaust the real host, fill host disks, modify host limits,
record a terminal or claim production diagnosis. Docker itself is privileged
infrastructure; use it only on a trusted learning machine.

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
using start ticks. Explicit investigation history additionally pins cross-sample
lifetime/available boot and namespace identities; ordinary snapshots are independent.
Permission failures are surfaced as warnings, not zero counts; process details
can fail independently. Use the same user as the target process where possible.
Do not run the web server as root to bypass restrictions.

Socket correlation reads the selected process's network namespace tables.
Sockets from other namespaces or protocols may not be resolvable; warnings identify
these gaps. The graph does not claim to reconstruct kernel reference counts.
JSON encodes process start ticks, device/inode/mount identities and FD offsets as decimal strings
(or `null`) so browser clients do not lose 64-bit precision.
Anonymous inode targets are kept separate per FD in the graph: different anonymous
kernel objects can expose the same device/inode pair.

The web server is loopback-only, rejects foreign Host/Origin and
cross-site browser requests, and has no authentication or TLS. It is intended for
a trusted single-user workstation/VM, not a multi-user hosted service. Local
software/users can still access it. It exposes process names, paths and endpoints;
handle JSON exports accordingly. Labs are CLI-only and never callable over HTTP.
Ordinary page loads/GETs never start capture, attachment or recursive scans.
Capture/tracing require separate startup opt-ins and explicit JSON POST Start;
Stop freezes that session, and ordinary dashboard refresh never replaces it.
Use **Update session** to observe progress. Server shutdown stops/reaps its owned
workers/tracers. Selecting another process does not retarget an existing session.
Filesystem scans also require explicit JSON POST; browse paths are relative to the
configured root (default working directory). No arbitrary executable/flags or
absolute filesystem paths are accepted through investigation APIs.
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

`memory --pid PID` reads kernel meminfo, process status, smaps_rollup, maps,
bounded smaps regions, PSI and cgroup-v2 accounting where readable.
Unavailable rollup/maps appear as null with warnings; a missing PSS is never
replaced by RSS. Addresses and byte counts use exact JSON strings. The browser
shows up to 1,000 expandable mappings; CLI JSON includes the collected map list
(an explicit 8 MiB maps input limit). Rollup RSS/PSS is process-wide, not
per-mapping residency; separate smaps region values supply RSS/PSS where available.
Region parsing defaults to 1,024 regions/8 MiB and reports partial results.
Cgroup values describe the resolved target cgroup, not the host or every ancestor;
literal `max` means unlimited at that level. Unavailable fields stay null with
warnings. Fault rates use two identity-guarded samples (50–2000ms). Allocation
call stacks and historical comparisons are not implemented.

`disk` reads the collector's mountinfo and samples diskstats, with statvfs
capacity only for known local filesystem types. Virtual, network, FUSE, autofs
and unknown filesystem types keep null capacity with an explicit note, avoiding
intentional remote/automount queries; local filesystem calls can still block.
Available space is distinct from free space. Mounts, partitions and
stacked devices may overlap, so rows are never summed as a unique total.
IOPS/throughput and mean read/write latency come from interval deltas. Missing
or reset counters are unknown; idle devices have zero IOPS but unknown latency.

`files --root ROOT RELATIVE_PATH` lists at most 500 entries. `--scan` explicitly
walks metadata with default limits of 10,000 entries, depth 8 and 250ms
(web: 5,000/8/250ms). Limits are cooperative: one filesystem syscall may block.
The pinned root disallows `..`, symlink traversal and mount crossings; Linux
requires openat2 (kernel 5.6+) and fails closed if unavailable. No file contents
are read. Only the trusted startup root is canonicalized (and displayed);
requested relative paths are never canonicalized or followed through symlinks.
Partial totals are lower bounds; apparent bytes and `st_blocks * 512`
allocated bytes are different. Hard links are deduplicated by device/inode, but
reflinks, compression and snapshots prevent claims of exclusive physical usage.
`io PID` samples procfs I/O and reuses only that PID's descriptors for open-deleted
evidence; it does not scan all processes or invent reclaimable-byte sums.

### Explicit traffic and tracing

`capture PID` requires Linux AF_PACKET and **CAP_NET_RAW** in the same network
namespace. A socket may be selected with `--socket-inode DECIMAL_INODE`; otherwise
initial TCP/UDP tuples/listener ports define the default scope. New unrelated sockets are
excluded; shared/inherited endpoints and SO_REUSEPORT cannot establish exclusive
ownership. Kernel drop counters describe the broader packet socket before the
userspace correlation filter. Loopback can duplicate observations. Timestamps
are userspace receipt times; packet-local HTTP/DNS decoding is best effort,
with DNS decoding on port 53 only, without stream reassembly or TLS decryption.
Nonstandard/encrypted DNS can remain undecoded packet bytes. Capture defaults bound duration,
packet count, bytes, snap length and previews; web caps retained packets at 500
and PCAP at 2 MiB. PCAP export requires a stopped session, refuses overwriting
existing files in CLI and uses owner-only file permissions on Unix.

To include new DNS/client sockets created after Start, explicitly choose
**Namespace endpoint — ANY process** in web or use `--namespace-endpoint-ip`,
`--endpoint-port` and `--endpoint-protocol tcp|udp|both` in CLI. This scope
matches either direction for a literal non-unspecified IP/port in the current
network namespace. It may include **ANY process** using that endpoint.
The selected PID supplies namespace/lifetime context only, **not DNS or packet
ownership**. Reports mark `namespace_endpoint` and leave socket/inode matches
empty; this mode is mutually exclusive with `--socket-inode`, never automatic.

`trace PID` uses **installed strace** or **installed perf**; neither is bundled in
the default image. Kernel ptrace restrictions, target ownership, seccomp and
`perf_event_paranoid` can deny access. Failures are explicit; no automatic
installation, sudo, arbitrary command execution or fallback occurs. Empty TIDs
select initially observed threads, not future children/threads. Syscall wall
duration is not CPU time, and syscall boundaries are not complete kernel
internals or allocation stacks. perf counters are not a syscall timeline.
Native Aya/eBPF instrumentation is not implemented. Start options carry the
selected PID lifetime, checked inside the backend before capture/attachment.
Capture/trace CLI durations are 100–30000ms; Ctrl-C stops the owned session.
strace Start precedes asynchronous attach confirmation; use Update session to
check attached/selected thread counts before producing activity.

Traces, decoded arguments, payload previews and PCAP can contain sensitive data.
They remain in process memory until explicitly exported. Do not run the web
server as root to bypass restrictions; use a deliberately permissioned
workstation/VM and existing capability policy.

### Boot, naming policy and the cross-layer path

The UI links **Boot / service → process → resolver policy → syscalls →
FD/socket → packets**. These are related evidence surfaces, not a reconstructed
atomic causal trace. Process/socket context has direct **Traffic / packets**
actions; selecting a socket only fills its inode and never starts capture.

`resolver PID` reads only fixed `/etc/nsswitch.conf`, `/etc/hosts` and
`/etc/resolv.conf` paths within the selected process's guarded root. Linux
openat2 contains ordinary symlinks inside that root; magic links are rejected.
Sources are limited to 64 KiB with bounded parsed entries/tokens. Missing,
oversized or denied files remain null with warnings. Raw sources may contain
sensitive names/addresses. There is **no DNS query, cache flush or dynamic
NSS/getaddrinfo trace**. glibc NSS, musl, Go/custom resolvers, application caches,
hosts files, resolved and encrypted DoH/DoT are not interchangeable. A DNS wire
packet does not prove which library call occurred, and not every lookup emits
DNS. Inspect actual syscall evidence, then socket endpoints and packet layers,
without inventing a missing link.

`boot [--unit NAME.service]` maps current kernel boot ID/time/uptime/cmdline and
namespace-visible PID1 to available bounded systemd/journal evidence. The UI
loads it explicitly, not on every dashboard refresh. Optional service inspection
can link a verified MainPID/lifetime into the process explorer; it never
starts/stops/restarts units. Firmware, GRUB execution and early initramfs history
are generally not recoverable from a running process, and unavailable stages
stay unavailable. A container's PID1 is not necessarily host init; kernel boot
counters can belong to the VM host. Failed/denied/absent tools and truncated or
timed-out outputs stay explicit. This is not bootloader instrumentation or a
recording from power-on.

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
The read-only ELF HTTP API accepts only a PID and **never executes an inspected
ELF, launches a target under GDB or accepts an arbitrary file path**.

### Kernel type layouts with pahole

Open **Kernel Types** (`K`), enter `task_struct` and select **Inspect layout**.
Follow named struct/union links such as `mm_struct` or `files_struct`, filter
members and inspect the full output, including anonymous members, holes, padding
and tool diagnostics. These are **type definitions, not a selected process's live
objects, addresses, memory contents or pointer values**.

```sh
pahole --version
linuxscope kernel-type task_struct --json
linuxscope web
# Optional trusted debug source, chosen at startup rather than through HTTP:
linuxscope web --kernel-types-source /path/to/vmlinux --kernel-types-format dwarf
linuxscope kernel-type inode --source /path/to/vmlinux --format dwarf --json
```

Requires Linux and an explicitly installed `pahole`/`dwarves` distribution package.
The default `/sys/kernel/btf/vmlinux` needs readable kernel BTF
(`CONFIG_DEBUG_INFO_BTF`). There is no automatic installation, sudo, arbitrary
command/flag execution, file upload or kernel-memory access. The minimal runtime
Docker image does not include pahole; the integration-check image does.

`GET /api/kernel-types?name=task_struct` accepts one bounded C identifier, not
paths, lists, options or commands. The server serializes inspections and uses
fixed argv with an owned subprocess group, null stdin and a cleared environment:
5s per layout, 1 MiB stdout, 32 KiB stderr and a 512 MiB source-file limit.
Timeouts, truncated output, missing types (even when pahole exits 0), unavailable
tools, denied sources and unsupported formats are errors, never demo fallbacks.
Output diagnostics remain visible and mark the report partial; older
pahole/libbpf can report unknown BTF kinds on newer kernels.

Source path/format/device/inode/size, collection time, collector kernel and tool
version accompany each report. A custom file's match to the running kernel and
its architecture are **not verified**. Before/after source metadata checks are
not an atomic content snapshot. Offsets depend on build/config/compiler/ISA and
are not a stable ABI; unions and bitfields overlap, and a pointer's storage size
is not its pointee's size. Pahole cacheline markers are rendering assumptions,
not measured hardware topology. Padding alone is not a warning about system health.

The public demo uses **recorded pahole metadata from one Linux kernel build**,
clearly labelled as not your kernel. Its member navigation is local-only; types
without a recording return an explicit demo error. Regenerate these examples
only from actual native JSON using `scripts/record-kernel-type-examples.mjs`.

### Complementary tools

LinuxScope should connect evidence, not reimplement every mature specialist.
Apart from the GDB launcher, pahole inspector and bounded strace/perf-stat adapters, these are researched integration candidates,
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
node --test tests/pages.test.mjs tests/course.test.mjs tests/learning.test.mjs tests/investigation.test.mjs
```

Linux tests include actual duplicate/unlinked file and listening-socket collection.
macOS tests cover parsing, graph semantics and the portable part of the FD lab.
Browser fixtures and the project-Pages asset layout have dependency-free Node tests.
Optional Chromium interaction checks use an externally installed Playwright:
`PLAYWRIGHT_MODULE=/absolute/path/to/playwright/index.mjs node --test tests/browser.test.mjs`.
Include `tests/health-browser.test.mjs` for severity/coverage, all-ten concept/case
links, keyboard/mobile behavior and stale selected-process response checks.
Include `tests/investigation.test.mjs`, `tests/learning-browser.test.mjs` and
`tests/terminal-browser.test.mjs` for history/comparison/redacted download,
periodic scheduling, offline imports/local annotations, prediction-gated models,
prepare-only labs and authenticated terminal isolation.
`PLAYWRIGHT_MODULE=/absolute/path/to/playwright/index.mjs node tests/profiling-ui.mjs`
checks explicit profile initiation, native denial rendering and fixture flamegraphs.
Use the same variable with `node tests/capabilities-ui.mjs` for explicit-only
diagnostics, per-check scope and denied/no-fallback behavior.
These verify frontend behavior with explicit fixtures, not native collector correctness.

An optional Docker stage checks real CLI/HTTP integration using only its own
temporary tree, loopback HTTP target, packet socket and tracer. It has no host
mounts/namespaces and runs with networking isolated:

```sh
docker build --target integration-check -t linuxscope:integration-check .
docker run --rm --network none --cap-add NET_RAW --cap-add SYS_PTRACE \
  --security-opt seccomp=unconfined linuxscope:integration-check
```

The focused read-only health integration needs no extra capabilities:
`docker run --rm --network none --entrypoint python3 linuxscope:integration-check tests/health_native.py`.

History integration checks real held-FD/RSS growth, finite cgroup CPU quota,
periodic sample/duration caps, GET/manual separation, stop/restart, target exit
and prompt shutdown:
`docker run --rm --network none --cpus 0.5 --memory 512m --entrypoint python3 linuxscope:integration-check tests/investigation_native.py`.
Profiler lifecycle checks use the current binary explicitly:
`docker run --rm --network none --entrypoint python3 linuxscope:integration-check tests/profiling_native.py /src/target/release/linuxscope`.
Successful capture remains permission-dependent; exact native denial/unsupported
results are tested separately from decoded fixture stacks, never treated as measurements.
With a configured Linux Docker engine and trusted pre-existing Python image,
`LINUXSCOPE_NATIVE_LABS=1 LINUXSCOPE_LAB_IMAGE=your-local-image node --test tests/container-labs.test.mjs`
checks real isolation/threshold/recovery/cleanup. Optional
`LINUXSCOPE_LAB_NO_PYTHON_IMAGE` and `LINUXSCOPE_LAB_VOLUME_IMAGE` enable the
missing-entrypoint cleanup and declared-volume rejection cases using your existing images.
After explicit image preparation, also run
`LINUXSCOPE_NATIVE_LABS=1 node --test tests/lab-image.test.mjs` for default-image
measured evaluation/cleanup and rejection of zero-exit or oversized-output
counterfeit evidence. `python3 tests/profiling_verifier_test.py` checks verifier
rules only, never establishes native capture success.

The extra tools/capabilities apply only to this owned-target test stage, not the
default runtime image or a recommendation to elevate the web server.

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

- Scheduler/run-queue latency and CPU topology/NUMA, beyond implemented
  CPU/thread counters and Health's bounded node-quota/throttling/PSI evidence.
- Allocation stacks and memory history beyond the implemented bounded
  RSS/fault/pressure comparisons.
- Per-file storage I/O attribution and filesystem/device graph relationships.
- Interface throughput/errors/drops and TCP retransmission/queue evidence.
- ELF symbol browsing, disassembly, DWARF and runtime mapping correlation, beyond
  the implemented static headers/segments/sections and symbol-table counts.
- Native Aya eBPF instrumentation and bpftrace adapters, beyond the implemented
  permission-gated perf on/off-CPU stack profiling.
- Deeper workload-specific diagnosis beyond Health's conservative findings,
  explicit missing evidence and safe next investigation steps.
- User-to-kernel evidence navigation: PID/TID to syscall, VFS/socket and traced
  kernel events, preserving namespaces, lifetimes and attribution uncertainty.

Instrumented tracing will need explicit permission and kernel capability checks;
it must not silently auto-elevate, execute through a shell, or claim unsupported
kernel features. Basic collection should remain useful without those backends.

Native capture currently uses socket/flow correlation, not a PID packet filter.
Namespace/lifetime/ownership limitations remain explicit. Encrypted TLS payloads
are not presented as decoded HTTP.

## License

MIT.

The bundled Inter typeface is distributed under the SIL Open Font License 1.1;
see `web/Inter-LICENSE.txt`.
