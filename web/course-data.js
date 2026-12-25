"use strict";

// Static teaching material. Commands and diagrams are never executed or live evidence.
window.LinuxScopeCourse = {
  title: "Linux internals: from mental models to evidence",
  introduction: "Follow a machine from firmware and kernel startup to PID 1, an ELF executable and a running workload. Learn how tasks, scheduling, memory, files, networking and isolation interact, then investigate symptoms without confusing a measurement with its explanation.",
  safety: "Ordinary inspection commands are reading suggestions; separate disposable-container lab commands create bounded workloads only after your explicit CLI opt-in. No command is executed by this course. $$ means your current shell; replace PID, TID, FD, PATH and MOUNT only with authorized targets. Tools may be absent or access denied. Even read-only inspection can have overhead or block on a remote filesystem; keep the scope small. Opening an evidence view can collect read-only observations, but capture, tracing, scans and native pahole inspection still require their explicit controls. Previously started capture/trace sessions can continue until their own stop or limit; opening the course does not stop them. The public demo is illustrative or recorded, never your machine.",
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
          id: "boot-elf", title: "The whole path: boot to a running program",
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
        {
          id: "interrupts-exceptions", title: "Interrupts, exceptions and deferred work",
          outcome: "Distinguish asynchronous device events from synchronous faults and syscall entry.",
          model: [
            "A hardware interrupt notifies a CPU about an event such as a timer or device completion. An exception arises from the current instruction stream, for example a page fault. A syscall is an intentional request for kernel service. These are different entry paths; none is automatically a switch to a different process.",
            "Linux separates work that must happen promptly from work that can be deferred. Hard-interrupt context has restrictions that ordinary process context does not, including restrictions on sleeping; threaded handlers and other deferred mechanisms have different execution rules. Interrupt and softirq counters measure occurrences, not the latency or cost of every event.",
          ],
          diagram: "device / timer ----> interrupt entry --+\ninstruction fault -> exception entry --+--> kernel handling\nsyscall instruction -> service entry --+         |\n                                      return / schedule / deferred work",
          observe: { view: "threads", steps: ["Compare interval CPU categories with per-thread execution.", "Use terminal interrupt counters only as additional scoped observations, not as a feature the thread view already measures."], limit: "The UI does not provide interrupt-handler stacks, per-IRQ durations or a complete softirq execution timeline." },
          commands: [
            { text: "head -n 16 /proc/interrupts", note: "Read visible counters where available; containers can expose an empty or restricted interface." },
            { text: "head -n 12 /proc/softirqs", note: "Totals need interval deltas. A count alone does not establish CPU cost." },
          ],
          pitfalls: ["A high interrupt count is not automatically an interrupt storm.", "Interrupt context and a kernel thread are not interchangeable execution contexts."],
          question: { prompt: "Network interrupt counts rise during a slowdown. Has interrupt handling been proven to consume the missing request time?", answer: "No. Match the interval, CPU accounting and workload scope, then investigate actual execution or stall cost if authorized. More completed packets can legitimately produce more events. Counts alone do not measure handler duration, queueing or request causality." },
        },
        {
          id: "kernel-interfaces", title: "procfs, sysfs and device interfaces",
          outcome: "Recognize kernel-generated interfaces without treating them as ordinary saved files.",
          model: [
            "/proc exposes process and system interfaces, while /sys exposes structured kernel object, device and subsystem information. Much of their content is generated when read, not stored as ordinary disk-file contents. Visibility and permissions depend on the observer, namespace, mount and kernel configuration.",
            "/dev contains device nodes and other entries; opening a device can invoke driver behavior rather than read passive text. ioctl is an operation-specific interface on a descriptor, not a generic safe inspection command. Some procfs/sysfs nodes are writable controls. Read-only intent therefore requires choosing documented interfaces, not indiscriminately opening every path.",
          ],
          diagram: "documented interface       kernel subsystem\n/proc/PID/status --------> task information\n/sys/class/... ---------> device / object model\n/dev/<node> + operation -> driver behavior\n\nA filesystem-looking path need not be a passive disk file",
          observe: { view: "boot", steps: ["Read source paths alongside current-kernel evidence.", "Distinguish absent, denied and unsupported interfaces from an observed empty result."], limit: "The boot view reads selected documented sources; it is not a browser for arbitrary device operations or kernel controls." },
          commands: [
            { text: "cat /proc/version", note: "Read kernel build text; this does not independently verify every module or debug source." },
            { text: "ls /sys/class", note: "List available interface classes without writing their attributes or opening device nodes." },
          ],
          pitfalls: ["Do not recursively cat /dev, /proc or /sys as a discovery strategy.", "An interface missing inside a container does not prove the host kernel lacks the feature."],
          question: { prompt: "A path under /sys looks like a small file. Is writing a value there equivalent to editing a harmless local note?", answer: "No. It can change live kernel or device policy. Identify the documented attribute and its semantics first; this course suggests selected reads only. A filesystem representation does not make an operation passive or reversible." },
        },
        {
          id: "drivers-devices", title: "Devices, drivers, modules and udev",
          outcome: "Separate device identity, driver code and user-space device management.",
          model: [
            "A character or block device node carries a device number that routes operations to the relevant kernel implementation. The node is not the physical device itself. A driver can be built into the kernel or supplied by a loadable module, and one module need not correspond one-to-one with one physical device.",
            "The kernel device model is exposed through sysfs and emits events. User-space managers such as udev can respond with permissions, names and symlinks. Removing a name, unloading a module and disconnecting hardware are different operations with different consequences. A virtual machine or container may show only a limited device view.",
          ],
          diagram: "application -> device FD -> kernel driver -> device / virtual backend\n                    ^              ^\n              /dev node       built-in or module\n                    ^\n             user-space device policy / udev",
          observe: { view: "disk", steps: ["Compare a block-device inventory with filesystem and mount evidence.", "Keep the device layer separate from the filesystem path where an application operates."], limit: "Storage observations do not reconstruct driver probe history, all device events or a complete hardware topology." },
          commands: [
            { text: "ls -l /dev/null", note: "Inspect the node's metadata and device numbers without issuing a device operation." },
            { text: "ls /sys/class/block", note: "List the visible block-device class, not an assurance of host-wide visibility." },
          ],
          pitfalls: ["An absent module entry does not rule out a built-in driver.", "A device node's existence does not prove that the underlying device is operational."],
          question: { prompt: "A block device appears in sysfs but no expected friendly symlink exists under /dev. Is kernel driver failure established?", answer: "No. Check the actual device identity, node visibility and user-space naming policy in the correct context. A missing udev-created name can be separate from driver discovery. Do not unload drivers or recreate nodes merely to test that hypothesis." },
        },
      ],
    },
    {
      id: "boot", title: "2. From firmware to the first user process",
      outcome: "Explain BIOS/UEFI, boot selection, kernel initialization, early user space and PID 1 as distinct stages.",
      references: [
        { label: "Kernel boot parameters", url: "https://docs.kernel.org/admin-guide/kernel-parameters.html" },
        { label: "initramfs and rootfs", url: "https://docs.kernel.org/filesystems/ramfs-rootfs-initramfs.html" },
        { label: "PID namespace init semantics", url: "https://man7.org/linux/man-pages/man7/pid_namespaces.7.html" },
        { label: "systemd boot sequence", url: "https://www.freedesktop.org/software/systemd/man/latest/bootup.html" },
      ],
      lessons: [
        {
          id: "firmware-bios-uefi", title: "Power-on: BIOS and UEFI are different boot paths",
          outcome: "Describe firmware's role without assuming every Linux system uses the same boot chain.",
          model: [
            "Firmware initializes enough of a machine to choose and start a boot path. In a traditional PC BIOS path, firmware starts boot-sector code, which commonly loads further bootloader stages. UEFI provides a firmware execution environment that can load an EFI executable selected through firmware boot policy, commonly from an EFI System Partition.",
            "BIOS versus UEFI is not synonymous with MBR versus GPT: firmware mode and disk partition-table format are separate choices. Virtual machines can have their own firmware, and some systems boot the kernel through a direct or platform-specific path. A container does not replay firmware startup when its initial process starts.",
          ],
          diagram: "power-on / virtual machine start\n  +-- legacy BIOS -> boot-sector code -> further loader\n  +-- UEFI ------> selected EFI executable\n                                |\n                     loader or EFI-capable kernel\n\nContainer process startup is not another firmware boot",
          observe: { view: "boot", steps: ["Start with the explicit firmware/bootloader evidence gaps.", "Separate current-kernel observations from claims about how firmware selected that kernel."], limit: "LinuxScope does not record POST, firmware menus, boot sectors or firmware execution history." },
          commands: [
            { text: "ls /sys/firmware/efi", note: "Presence can support a visible EFI-runtime context; absence in a restricted environment is not conclusive proof of BIOS boot." },
            { text: "uname -m", note: "Identify the visible architecture before applying PC-specific boot assumptions." },
          ],
          pitfalls: ["Do not describe every platform as BIOS -> GRUB -> Linux.", "Firmware setup, partition format and the running kernel's namespace view are different evidence domains."],
          question: { prompt: "A container has no /sys/firmware/efi. Can you report that the physical host booted through legacy BIOS?", answer: "No. The directory can be hidden or unavailable in the container's mount view, and the container did not perform the host boot. Establish evidence from an authorized host or VM context and retain uncertainty about the firmware path." },
        },
        {
          id: "bootloader-kernel-command-line", title: "Bootloader, kernel image and boot arguments",
          outcome: "Explain what a loader passes to the kernel and what the current command line proves.",
          model: [
            "A bootloader such as GRUB or another platform loader selects and loads a kernel image and often an initramfs, then transfers control using the platform's boot protocol. Its responsibilities differ from those of the running kernel and from those of a user-space dynamic linker. GRUB is common, not mandatory.",
            "Kernel boot arguments can influence root-device selection, consoles, early init and many subsystem policies. /proc/cmdline exposes the current kernel's command line; it does not prove which saved loader configuration, menu entry or previous boot produced it. Parameters such as root= and init= require platform and distribution context.",
          ],
          diagram: "loader selection / configuration\n             |\n   kernel image + optional initramfs + arguments\n             |\n       platform boot protocol\n             |\n         kernel entry",
          observe: { view: "boot", steps: ["Read the current command-line source and kernel release together.", "Check that unavailable loader configuration is not presented as an observed GRUB sequence."], limit: "Current command-line text is not a recording of a boot menu or proof that a configuration file on disk matches the running boot." },
          commands: [
            { text: "cat /proc/cmdline", note: "Read current boot arguments locally; they can contain sensitive deployment details, so do not share raw output indiscriminately." },
            { text: "cat /proc/sys/kernel/osrelease", note: "Compare running-kernel identity with any offline image through a separately verified build context." },
          ],
          pitfalls: ["Changing a boot configuration is not necessary to inspect the current boot.", "The kernel loader and ELF's user-space dynamic linker are different components."],
          question: { prompt: "A bootloader configuration names one kernel, while uname reports another. Which observation identifies the running release?", answer: "uname and the kernel's own exposed release describe the running kernel. The saved configuration may target a future boot, another entry or another root. Investigate provenance and boot selection without editing configuration or rebooting as a diagnostic shortcut." },
        },
        {
          id: "kernel-startup", title: "Kernel initialization, idle tasks and kernel threads",
          outcome: "Distinguish early kernel execution from the first user-space program.",
          model: [
            "After the platform entry path, Linux establishes architecture-specific execution state, memory management, scheduling, interrupts and subsystems. Details such as image decompression and initialization order depend on the image and platform. Driver initialization can span multiple stages; not every device must finish probing before early user space begins.",
            "The initial kernel execution context becomes the boot CPU's idle context, conventionally associated with PID 0. Linux creates a task that will become user-space PID 1 and starts kernel-thread infrastructure such as kthreadd. Idle tasks and kernel threads are not ordinary ELF services launched from a shell, and namespace-visible PID numbers can hide this host-level picture.",
          ],
          diagram: "platform entry -> early architecture / memory setup\n                         |\n                 scheduler + kernel initialization\n                   +--> per-CPU idle contexts\n                   +--> kernel-thread infrastructure\n                   +--> task that executes user-space init",
          observe: { view: "boot", steps: ["Read the current-kernel stage separately from the PID 1 stage.", "Compare a visible process inventory only within its stated PID namespace."], limit: "The current process list cannot reconstruct every early initcall, driver probe or past kernel thread." },
          commands: [
            { text: "cat /proc/uptime", note: "Read uptime/idle accounting, not a stage-by-stage boot timeline." },
            { text: "ps -p 1,2 -o pid,ppid,stat,comm", note: "Numbers 1 and 2 have host-level conventions, but a container can present entirely different tasks or no PID 2." },
          ],
          pitfalls: ["PID 1 is not the first instruction executed after power-on.", "A process called kthreadd is not proof of an unrestricted host view; verify context."],
          question: { prompt: "ps does not show PID 0. Does that mean the kernel has no idle execution context?", answer: "No. Idle tasks are special scheduler contexts and are not represented like ordinary user processes in a normal ps listing. A user-visible process table is not a complete inventory of all kernel execution contexts." },
        },
        {
          id: "initramfs-root-transition", title: "initramfs: early user space and the real root",
          outcome: "Explain how the machine can prepare storage before the final root filesystem is available.",
          model: [
            "An initramfs supplies an initial root filesystem, commonly unpacked from a cpio archive. Its /init is a user-space program that can load required components, discover storage and prepare the final root. The kernel does not need the final root's shell and utilities to be available before this early user space can run.",
            "Early init normally hands over to an init program on the prepared root, often using an exec-based switch_root-style transition that preserves PID 1. Some configurations boot a usable root without an external initramfs. initrd is an older, different mechanism, although distribution tools sometimes use the names loosely.",
          ],
          diagram: "kernel -> initial rootfs -> /init (user space, PID 1)\n                                  |\n                         discover / prepare real root\n                                  |\n                         root handover + exec init\n                                  |\n                          final user-space startup",
          observe: { view: "boot", steps: ["Read the initramfs stage as a model with explicit retrospective gaps.", "Compare current root/mount evidence with the current PID 1 executable, without claiming to have observed the handover."], limit: "Current mounts do not reconstruct a discarded early root or prove which early-init scripts ran." },
          commands: [
            { text: "head -n 8 /proc/1/mountinfo", note: "Read PID 1's visible mount context where permitted; this is current state, not the early-root history." },
            { text: "readlink /proc/1/exe", note: "Read the current image; an earlier /init can have exec'd this program with the same PID." },
          ],
          pitfalls: ["An initramfs program is user-space code, even though it runs very early.", "A currently working root mount does not prove the boot never entered an early emergency shell."],
          question: { prompt: "The final root contains all storage tools, but boot fails before mounting it. Why can those tools still be unavailable?", answer: "They are inside the filesystem that has not yet become usable. Early startup needs its own sufficient code and configuration, whether built into the kernel or available in early user space. Inspect the actual boot failure stage rather than assuming the final root's contents were accessible." },
        },
        {
          id: "pid-one", title: "PID 1: init, reaping and namespace lifetime",
          outcome: "Explain why the first process has responsibilities beyond starting a service.",
          model: [
            "User-space init can supervise startup and reap adopted descendants. Linux's reparenting can use a designated child subreaper before reaching the relevant PID namespace's init. An orphan is not automatically a zombie: reparenting and retaining an exited child's wait status describe different events.",
            "PID namespace init has special signal and lifecycle semantics. A container can use a small init or the application itself as PID 1; that changes neither the shared kernel nor the need for correct child handling. Exiting namespace init can end the namespace's remaining processes, so treating it as an ordinary disposable worker is dangerous.",
          ],
          diagram: "parent exits -> nearest applicable subreaper / namespace init\n                                       |\n                          adopts remaining descendants\n                                       |\n                           wait-family calls reap exits\n\nHost init and container PID 1 can be different tasks",
          observe: { view: "processes", steps: ["Inspect visible PID 1, parent IDs and zombie evidence.", "Keep host-init statements separate from the selected PID namespace's process tree."], limit: "A single snapshot does not reveal the complete adoption history, all signal dispositions or whether a supervisor will reap shortly." },
          commands: [
            { text: "ps -p 1 -o pid,ppid,stat,comm", note: "Read the current namespace's PID 1 without signalling or restarting it." },
            { text: "cat /proc/1/status", note: "Read exposed status if authorized; missing fields or access remain explicit gaps." },
          ],
          pitfalls: ["Every container does not need systemd, but its process model still needs appropriate supervision and reaping.", "Do not kill PID 1 to test how its children behave."],
          question: { prompt: "An application runs as container PID 1 and leaves exited children unreaped. Does installing more RAM address the cause?", answer: "No. Investigate its child lifecycle, wait behavior and supervisor/subreaper arrangement. Zombies retain task/status records rather than continuing ordinary execution. Plan a correct supervision or application change; do not infer a heap leak or signal namespace init blindly." },
          concept: "process-states",
        },
        {
          id: "services-targets-readiness", title: "Services: dependencies, ordering and readiness",
          outcome: "Distinguish starting a process from having a ready service.",
          model: [
            "On a systemd-managed host, units describe services and other resources, while targets group and synchronize startup goals. Dependency and ordering relationships are distinct: requiring another unit does not by itself specify that startup must happen after it. Other init systems implement different configuration models.",
            "A service's startup protocol affects when its manager considers it started. Process creation, notification-based readiness and successful request handling are different milestones. MainPID and cgroup membership help connect manager evidence to a process, but daemonization, restarts and PID reuse require lifetime checks. A boot critical chain is not automatically the cause of later request latency.",
          ],
          diagram: "unit dependencies + ordering\n              |\n       service startup protocol\n              |\n   spawned != manager-ready != request-ready\n              |\n      verified process lifetime / workload",
          observe: { view: "boot", steps: ["Load an authorized unit's bounded evidence only when the manager is available.", "Use the verified MainPID link to continue into ordinary process evidence."], limit: "Unavailable systemd/journal tools remain gaps. A unit's active state is not an end-to-end application health check." },
          commands: [
            { text: "systemctl --no-pager show example.service -p MainPID -p ActiveState -p After -p Requires", note: "Replace example.service with a known authorized unit. This reads properties only; not-found or no-manager errors are meaningful." },
            { text: "ps -p 1 -o pid,comm", note: "Check the visible init context before assuming a systemd manager is reachable." },
          ],
          pitfalls: ["Requires and After answer different questions.", "An active service or successful exec does not prove its listening socket and dependencies are ready."],
          question: { prompt: "Service A requires B but sometimes tries to connect before B is ready. Is a dependency declaration alone enough to rule out a startup race?", answer: "No. Check ordering, B's actual readiness protocol and A's connection/retry behavior. Even ordering after a manager's startup milestone may not prove application-level readiness. Preserve timestamps and avoid restarting services just to manufacture a clean sequence." },
        },
      ],
    },
    {
      id: "binaries", title: "3. Binaries, loading and runtime",
      outcome: "Read ELF metadata, follow exec and dynamic linking, and distinguish static file structure from a running image.",
      references: [
        { label: "ELF format", url: "https://man7.org/linux/man-pages/man5/elf.5.html" },
        { label: "execve semantics", url: "https://man7.org/linux/man-pages/man2/execve.2.html" },
        { label: "Dynamic linker", url: "https://man7.org/linux/man-pages/man8/ld.so.8.html" },
        { label: "readelf reference", url: "https://sourceware.org/binutils/docs/binutils/readelf.html" },
      ],
      lessons: [
        {
          id: "elf-identity", title: "What kind of binary is this?",
          outcome: "Read architecture, ELF class, byte order and object type before interpreting addresses.",
          model: [
            "An ELF header identifies the format, class, byte order, machine architecture, object type and entry address. A file can be a relocatable object, executable, shared object or core file. A filename extension and executable permission are not sufficient format or compatibility checks.",
            "ET_DYN is used for shared objects and commonly for position-independent executables, so that one field does not prove the file is a library. A binary can require an architecture, interpreter or ABI that the environment does not provide. Static inspection reads metadata; it must not be confused with executing an unfamiliar file to see what happens.",
          ],
          diagram: "ELF header\n  +-- class / byte order\n  +-- machine architecture\n  +-- object type\n  +-- entry + table locations\n             |\n   interpret the rest in this format's context",
          observe: { view: "binary", steps: ["Select a process and inspect its executable's ELF header.", "Compare architecture and type with the collector context rather than trusting the path's name."], limit: "A selected executable snapshot is not a complete runtime ABI compatibility test or a proof of file provenance." },
          commands: [
            { text: "readelf -h /proc/$$/exe", note: "Read your shell's ELF header on Linux with binutils installed; a non-ELF or denied source must remain an explicit error." },
            { text: "readlink /proc/$$/exe", note: "Identify which current image was selected; names alone are not verified build identity." },
          ],
          pitfalls: ["ET_DYN does not always mean a standalone shared library.", "An executable bit does not prove that the kernel can execute this file in this environment."],
          question: { prompt: "A file has executable permissions but its ELF machine differs from the host. Should chmod be the first fix?", answer: "No. Permissions and architecture compatibility are independent. Verify the intended build, runtime environment and any deliberately configured compatibility mechanism. Do not run or modify an unfamiliar binary as a substitute for reading its metadata." },
        },
        {
          id: "elf-segments-sections", title: "Segments are for loading; sections organize the object",
          outcome: "Separate the runtime mapping plan from linker and debugging structure.",
          model: [
            "Program headers describe segments used to construct the process image. PT_LOAD entries define file-backed ranges, virtual ranges and permissions; PT_INTERP can identify a user-space loader. The kernel does not simply create one mapping for each section name.",
            "Sections organize code, data, symbols, relocations and other information for linkers and tools. Several sections can belong to one loadable segment. Zero-initialized storage such as .bss can occupy memory without equivalent stored file bytes, explaining why a segment's memory size can exceed its file size. Not every ELF object is an executable with program headers.",
          ],
          diagram: "ELF file: sections .text .rodata .data .bss ...\n                    \\       |       /\n                     loadable segments\n                            |\n                  virtual ranges + permissions\n\nfile bytes != complete memory extent",
          observe: { view: "binary", steps: ["Compare segment file sizes and memory sizes.", "Then compare sections separately instead of treating them as observed live VMAs."], limit: "The static segment plan is not a measured residency map; loader actions and page alignment affect runtime mappings." },
          commands: [
            { text: "readelf -lW /proc/$$/exe", note: "Inspect program headers and the tool's section-to-segment mapping." },
            { text: "readelf -SW /proc/$$/exe", note: "Inspect section metadata separately; stripped or unusual files can expose less information." },
          ],
          pitfalls: ["A section's size does not establish resident physical memory.", "A zero-filled memory tail is not necessarily stored as the same number of zero bytes in the file."],
          question: { prompt: "A loadable segment has a larger memory extent than file extent. Is the executable necessarily corrupt?", answer: "No. Valid ELF loading can supply zero-initialized memory beyond the segment's stored bytes. Inspect the actual headers, permissions and alignment before diagnosing corruption; compare runtime residency separately." },
        },
        {
          id: "exec-image-replacement", title: "execve replaces an image, not a process tree",
          outcome: "Track what changes and what survives a successful exec.",
          model: [
            "A successful execve does not return to the old program. It replaces the executable image, mappings and user execution state, and arranges arguments, environment and auxiliary information for startup. In the ordinary process model its PID remains, while other threads are removed during a multithreaded exec. It is not equivalent to fork.",
            "Some state survives, including descriptors not marked close-on-exec, subject to the syscall's detailed rules. Scripts can name an interpreter through a shebang, and dynamically linked ELF files can name an ELF interpreter. An existing executable path can therefore still fail with ENOENT when a required interpreter is missing. Access errors and noexec policy are separate branches.",
          ],
          diagram: "existing task -> execve(path, argv, env)\n       | success                 | failure\n       v                         v\n new image / startup       old program receives errno\n same process PID\n eligible descriptors retained",
          observe: { view: "binary", steps: ["Compare the current executable with process lifetime and FD evidence.", "Use an explicitly collected syscall result only if investigating a real exec failure."], limit: "A current-image snapshot does not retain previous executable images or prove why an earlier exec failed." },
          commands: [
            { text: "readelf -lW /proc/$$/exe", note: "Read any PT_INTERP entry without executing another program image." },
            { text: "ls -l /proc/$$/fd", note: "Observe current descriptors; this snapshot alone does not prove their pre-exec history." },
          ],
          pitfalls: ["A successful exec cannot be followed by the old program continuing after that call.", "An existing pathname does not rule out a missing interpreter or an incompatible format."],
          question: { prompt: "exec returns ENOENT even though the target executable exists. What should you inspect before declaring the file missing?", answer: "Check path resolution in the caller's root/mount context and the required script or ELF interpreter. The missing component can be an interpreter rather than the named executable. Preserve the exact syscall and errno; do not execute untrusted files to test the theory." },
        },
        {
          id: "dynamic-linker", title: "The dynamic linker and shared-library resolution",
          outcome: "Distinguish declared dependencies, resolution policy and libraries actually mapped.",
          model: [
            "For a dynamically linked ELF executable, the kernel arranges entry through the named interpreter. The user-space dynamic linker maps required objects, performs relocations and startup work, then transfers control onward. A static executable can follow a different path without a PT_INTERP loader.",
            "DT_NEEDED entries declare direct dependency names, not resolved absolute paths or the full transitive dependency graph. Search rules can involve runpaths, legacy rpaths, loader configuration and environment, with secure-execution restrictions. Later dlopen calls can introduce objects not present in the original direct list. A current mapping is stronger runtime evidence than a guessed resolution path, but still not a full load history.",
          ],
          diagram: "kernel -> PT_INTERP loader\n                  |\n        direct dependency names\n                  |\n        resolution + mapping + relocation\n                  |\n         executable startup; later dlopen is possible",
          observe: { view: "binary", steps: ["Read the interpreter and declared dependency names.", "Compare with Memory Explorer's current mappings while keeping declared versus resolved evidence distinct."], limit: "LinuxScope does not implement a full loader search simulation, resolve every dependency or record all dlopen events." },
          commands: [
            { text: "readelf -dW /proc/$$/exe", note: "Read dynamic tags without loading the target's libraries or executing it." },
            { text: "head -n 16 /proc/$$/maps", note: "Observe current mappings; a bounded excerpt is not a full library inventory." },
          ],
          pitfalls: ["Never use ldd on an untrusted executable as a supposedly passive universal inspector; some implementations or cases can execute code.", "A DT_NEEDED name is not proof that a particular file path was loaded."],
          question: { prompt: "Two hosts have the same direct DT_NEEDED names but behave differently. Have library differences been ruled out?", answer: "No. Resolution paths, actual object builds, transitive dependencies and later dynamic loads can differ. Compare authorized runtime mapping and build evidence in the correct root context instead of assuming equal names mean equal code." },
        },
        {
          id: "symbols-relocations-debug", title: "Symbols, relocations and debugging information",
          outcome: "Explain what static tools can recover and why missing names do not mean missing code.",
          model: [
            "Symbols associate names with objects or functions in an ELF context. A regular symbol table can be stripped while a dynamic symbol table retains entries needed by dynamic linking. Relocations describe adjustments that a linker or loader must apply; they are not a record that the named function actually executed.",
            "Debug information such as DWARF adds source, type and location descriptions. It can be stored separately and must match the executable build. Stack unwinding also depends on available unwind information and runtime state; stripping a file and compiling without frame pointers are not the same operation. The same metadata-versus-live-value distinction applies when pahole reads kernel types.",
          ],
          diagram: "machine code + ELF metadata\n       +-- symbols: names / locations in object context\n       +-- relocations: required adjustments\n       +-- debug / unwind information: additional descriptions\n\nNone is an execution trace",
          observe: { view: "binary", steps: ["Inspect available section metadata and entry information.", "Contrast static binary inspection with the separate kernel type metadata view."], limit: "The UI is not a full symbolizer, debugger session or profiler and does not infer executed call paths from symbol presence." },
          commands: [
            { text: "readelf -Ws /proc/$$/exe", note: "Inspect symbols on a known image; output can be large and stripped tables can be absent." },
            { text: "readelf -Wr /proc/$$/exe", note: "Read relocations as metadata, not as observed calls or runtime pointer values." },
          ],
          pitfalls: ["No source-level names does not mean no executable instructions remain.", "A symbol address or type offset from another build is not verified for this target."],
          question: { prompt: "A stack report contains unresolved addresses after a release was stripped. Does that prove memory corruption?", answer: "No. Missing or mismatched symbol/debug/unwind data can explain poor symbolization. Preserve the exact executable build and runtime evidence, then supply matching authorized metadata. Unresolved names alone do not establish corruption." },
        },
        {
          id: "runtime-startup-layout", title: "From the entry point to main and runtime memory",
          outcome: "Connect executable startup to stacks, shared objects and allocator-backed memory.",
          model: [
            "The ELF entry point is not generally the application's main function. Loader and runtime startup arrange process initialization, thread-local storage, constructors and the call into application code, according to the binary and runtime. A failure before main can therefore belong to loading or initialization rather than request-handling logic.",
            "The running address space includes more than the executable's file: stack mappings, shared objects, anonymous regions and allocator-managed memory. Address randomization and load placement mean static object addresses are not automatically observed runtime addresses. A mapping's extent and permissions still do not establish how many of its pages are resident.",
          ],
          diagram: "optional dynamic loader -> ELF/runtime entry -> initialization -> main\n                                   |\n                           runtime address space\n                 executable + libraries + stacks + anonymous memory",
          observe: { view: "memory", steps: ["Compare a selected executable's segment plan with its process mappings.", "Identify stack/file/anonymous regions without calling every anonymous mapping a leak."], limit: "The explorer does not observe constructors, allocator ownership, TLS values or all startup instructions." },
          commands: [
            { text: "readelf -h /proc/$$/exe", note: "Read the file's entry field; this is not a live program-counter sample." },
            { text: "head -n 16 /proc/$$/maps", note: "Compare current virtual mappings, not physical allocation or a complete call stack." },
          ],
          pitfalls: ["Entry point, main and the current instruction pointer are different concepts.", "The [heap] mapping is not the complete allocator footprint."],
          question: { prompt: "A program fails before its first log line in main. Has application code been proven never to run?", answer: "No. Constructors and runtime initialization can execute application or library code before main, and a loader failure is another possibility. Establish the exact failure stage and error through authorized evidence instead of assuming main is the first executed instruction." },
        },
      ],
    },
    {
      id: "tasks", title: "4. Tasks, lifetimes and communication",
      outcome: "Separate processes, threads, inherited resources, waits and IPC.",
      references: [
        { label: "Linux threads", url: "https://man7.org/linux/man-pages/man7/pthreads.7.html" },
        { label: "Process creation", url: "https://man7.org/linux/man-pages/man2/fork.2.html" },
        { label: "Signals", url: "https://man7.org/linux/man-pages/man7/signal.7.html" },
        { label: "Waiting for children", url: "https://man7.org/linux/man-pages/man2/wait.2.html" },
        { label: "Task state fields", url: "https://man7.org/linux/man-pages/man5/proc_pid_stat.5.html" },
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
          id: "task-sharing-clone", title: "clone: sharing resources is a set of choices",
          outcome: "Explain why tasks are not always independent copies of every process resource.",
          model: [
            "Linux task creation can choose which resources to share. CLONE_VM shares an address space and CLONE_FILES shares a descriptor table; these are separate choices. Sharing a descriptor table means an FD-table change can affect other sharers, whereas fork's separate tables can still contain references to the same OFDs.",
            "Thread libraries arrange a coherent set of sharing and thread-group semantics rather than merely creating a second task with the same name. Each task still has individual scheduling state, registers and a kernel stack. Seeing shared memory does not by itself prove a shared FD table, and a type pointer in task_struct does not reveal the live sharing relationship.",
          ],
          diagram: "task A ---- shared mm_struct ---- task B\n   |                                |\n   +--> files table A          files table B <--- separate tables possible\n             \\                   /\n                  same struct file <--- OFD sharing is another relationship",
          observe: { view: "kernel", type: "task_struct", steps: ["Find the address-space and file-table member types in task_struct.", "Return to real process/thread evidence without claiming the layout has revealed live pointer identities."], limit: "Type metadata describes possible relationships; LinuxScope does not compare live kernel pointers or prove all clone sharing flags." },
          commands: [
            { text: "ps -L -p $$ -o pid,tid,stat,comm", note: "Read a thread group, not the original creation flags." },
            { text: "cat /proc/$$/status", note: "Inspect exposed task fields while retaining lifetime and namespace context." },
          ],
          pitfalls: ["Shared OFDs and a shared descriptor table are not the same relationship.", "A second task does not necessarily mean a second independent address space."],
          question: { prompt: "After fork, closing FD 3 in the child leaves the parent's FD 3 open. Does that disprove shared open-file state?", answer: "No. Ordinary fork gives separate descriptor tables with references to the same OFD. Closing one table's entry drops that reference without removing another table's entry. A shared descriptor table would have different effects; keep table identity separate from OFD identity." },
          types: ["task_struct", "mm_struct", "files_struct"], concept: "fd-ofd",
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
          id: "runnable-versus-running", title: "R means runnable or running, not both at once",
          outcome: "Separate scheduler eligibility, actual execution and ps state modifiers.",
          model: [
            "The R state covers a task executing on a CPU and a task eligible to execute but waiting for CPU time. A snapshot of R therefore does not say whether the task received the CPU during the interval that matters. Affinity, competing work and resource policy can constrain progress even when a host-average CPU chart looks idle.",
            "The STAT column can append modifiers to a primary state. For example, s can indicate a session leader, l a multithreaded process, + membership in the terminal foreground group, and < or N priority-related attributes. These are not new primary scheduler states. Modern procfs can also show I for an idle kernel thread and rare transitional dead states; do not map every letter to an ordinary user-space sleep.",
          ],
          diagram: "eligible / queued --scheduled--> executing\n       ^                            |\n       +--------- preempted --------+\n\nBoth can appear as R in a point sample\nSTAT modifiers add attributes, not new lifecycle states",
          observe: { view: "threads", steps: ["Compare each thread's sampled state with interval CPU usage.", "Read allowed CPUs and quota context before treating R as proof of sustained execution."], limit: "The view does not measure a complete run-queue latency distribution or retain every scheduling transition." },
          commands: [
            { text: "ps -L -p $$ -o pid,tid,stat,psr,comm", note: "PSR is an observed CPU, not a permanent binding; parse the first STAT state separately from modifiers." },
            { text: "cat /proc/$$/schedstat", note: "Where supported, fields include cumulative execution and run-queue wait accounting; configuration can restrict usefulness and rates need intervals." },
          ],
          pitfalls: ["R is not proof of 100% CPU execution.", "A process-level summary can hide threads in different states."],
          question: { prompt: "A thread repeatedly appears as R but gains little CPU time. Is the scheduler state necessarily wrong?", answer: "No. It can be runnable while receiving little execution because of eligible-CPU contention or policy. Match interval CPU and scheduler/resource evidence, and distinguish a short snapshot from a persistent queueing problem before assigning cause." },
          concept: "cpu",
        },
        {
          id: "sleep-wakeup", title: "S, D and the path back to runnable",
          outcome: "Explain blocking, wakeups and why a sleeping task may be essential to a busy service.",
          model: [
            "A task can wait because a condition is not yet true: bytes have not arrived, a queue is empty, a lock is unavailable or a timer has not expired. Kernel wait mechanisms coordinate checking a condition and becoming wakeable; a wakeup generally makes a task eligible to run, not instantly executing. Correct application synchronization must still recheck its condition.",
            "Interruptible sleep appears as S; uninterruptible sleep appears as D and is often associated with storage or other kernel waits. Network and IPC waits commonly appear as S rather than D. Internal wait variants have more detail than one displayed letter, and a wait-channel symbol is only a clue. A futex wait can be a healthy idle worker, contention or a symptom of another stalled thread.",
          ],
          diagram: "condition unavailable -> prepare wait -> sleeping\n           ^                              |\n           |                         event / wakeup\n           |                              v\n           +------ recheck condition <- runnable -> scheduled",
          observe: { view: "threads", steps: ["Compare states across threads rather than calling an entire process idle.", "Read available wait symbols and Health pressure evidence in a matching window."], limit: "A wait symbol is not a full stack, owner graph or proof of how long the same condition persisted." },
          commands: [
            { text: "ps -L -p $$ -o pid,tid,stat,wchan:24,comm", note: "Read a point sample; permission or symbol restrictions can hide the wait channel." },
            { text: "cat /proc/$$/wchan", note: "A zero or unavailable symbol does not prove that no blocking occurred." },
          ],
          pitfalls: ["S does not imply the service has no useful work, and D does not uniquely identify a disk defect.", "A wakeup does not guarantee immediate CPU execution or successful completion of the condition."],
          question: { prompt: "Most worker threads sleep in futex waits while one thread is slow. Should you conclude the kernel's futex code is broken?", answer: "No. The workers may normally wait on application coordination or depend on the slow thread. Investigate roles, queue/lock conditions, CPU/resource windows and authorized stack evidence if needed. The syscall name or wait symbol alone does not establish a kernel bug or identify the owner." },
          concept: "process-states",
        },
        {
          id: "signals-job-control", title: "Signals, stopped tasks and terminal job control",
          outcome: "Distinguish signal generation, eligibility, delivery and disposition.",
          model: [
            "Signal disposition is generally a process-wide choice, while each thread has a signal mask. A process-directed signal can be delivered to an eligible thread; a thread-directed signal targets a particular task. A signal can be pending while blocked, and ordinary signals are not a reliable counter of how many identical events occurred.",
            "Terminal job control uses sessions, process groups and a foreground group. A job-control stop can appear as T, while a ptrace stop can appear as lowercase t; neither is an ordinary sleep waiting for application data. SIGTERM can be handled, blocked or ignored, whereas SIGKILL and SIGSTOP cannot be caught or blocked, subject to special init semantics. Fatal-signal handling still does not make an uninterruptible wait end immediately.",
          ],
          diagram: "signal generated -> directed scope -> pending / eligible\n                                            |\n                                         delivery\n                                            |\n                           handler / ignore / default action\n\nterminal foreground group != every process with the same name",
          observe: { view: "processes", steps: ["Read state and parent/lifetime information without sending a signal.", "Keep tracing-stop evidence distinct from a service that is merely waiting."], limit: "The process list is not a complete signal-generation/delivery trace or job-control history." },
          commands: [
            { text: "ps -p $$ -o pid,pgid,sid,tpgid,stat,tty,comm", note: "Read terminal/session context; a task without a controlling terminal is valid." },
            { text: "grep -E '^(SigPnd|ShdPnd|SigBlk|SigIgn|SigCgt):' /proc/$$/status", note: "Masks summarize current state; they are not proof that a handler has run." },
          ],
          pitfalls: ["A pending SIGCHLD is not a count of unreaped children.", "Do not send stronger signals or resume someone else's stopped task as a diagnostic experiment."],
          question: { prompt: "A process has a pending signal, but no expected cleanup log appears. Has the logging subsystem necessarily failed?", answer: "No. Check the signal's directed scope, masks, disposition and task state; delivery or handler execution may not yet have occurred, or the signal may not have the assumed action. A pending bit is not proof that application cleanup code ran." },
          concept: "process-states",
        },
        {
          id: "zombies-orphans-reaping", title: "Zombies, orphans, subreapers and wait status",
          outcome: "Follow exit and adoption without confusing a retained task record with a running memory leak.",
          model: [
            "After ordinary process exit, the kernel can retain identity and termination status for the parent to collect. A zombie is not executing its former code or retaining an ordinary live address space, although unreaped records consume finite kernel/task resources. Wait-family calls can collect and reap child status; options such as WNOWAIT deliberately allow inspection without reaping, and some signal policies change automatic reaping behavior.",
            "An orphan is a task whose original parent exited, whether the task is still running or has exited. Linux reparents to the nearest applicable child subreaper or namespace init. Reparenting alone is not the same as reaping. Diagnose the actual parent/supervisor and lifetime, not an unrelated process with a reused number.",
          ],
          diagram: "child exits -> retained exit status / possible Z\n                         |\n              parent wait with reaping semantics -> removed\n\nparent exits -> adoption by subreaper / namespace init\n                         |\n               adoption is not itself a wait call",
          observe: { view: "health", steps: ["Inspect selected zombie state, parent context and observation time.", "Use repeated authorized observations before concluding that a supervisor persistently fails to reap."], limit: "A point finding does not prove a persistent accumulation or reconstruct wait calls that were not traced." },
          commands: [
            { text: "ps -p $$ -o pid,ppid,stat,comm", note: "Use an authorized target PID to inspect its real parent/state; do not induce zombies on a shared host." },
            { text: "cat /proc/$$/status", note: "An available record can expose identity/state, not the full earlier exit and adoption timeline." },
          ],
          pitfalls: ["An orphan can still be running; a zombie has exited.", "Signalling a zombie cannot make its already-exited application execute cleanup or wait."],
          question: { prompt: "A process is marked Z. Should its old RSS be counted as an actively leaking user heap, and should it receive SIGKILL?", answer: "No. Investigate retained exit records and the parent's reaping behavior. Ordinary execution and address-space resources have already gone; a signal to the exited application cannot make it reap itself. Large persistent zombie populations can exhaust task resources, but that is a different mechanism from a growing live heap." },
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
      id: "scheduling", title: "5. CPU, scheduling and waiting",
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
      id: "memory", title: "6. Virtual memory and pressure",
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
      id: "vfs-storage", title: "7. VFS, file references and storage",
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
      id: "network", title: "8. Sockets, names and packets",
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
      id: "isolation", title: "9. Permissions, namespaces and cgroups",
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
      id: "investigation", title: "10. Evidence-led troubleshooting",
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

// Additional exercises retain the existing module order and stable lesson deep links.
(() => {
  const catalog = window.LinuxScopeCourse;
  const lessons = new Map(catalog.modules.flatMap((module) => module.lessons.map((lesson) => [lesson.id, lesson])));
  for (const [id, model] of [
    ["exec-image-replacement", "exec"], ["virtual-memory", "faults"],
    ["fd-ofd-inode", "dup-fork"], ["dns-nss", "dns"], ["initramfs-root-transition", "boot"],
  ]) lessons.get(id).interactiveModel = model;

  catalog.labs = {
    "fd-exhaustion": {
      title: "Reach EMFILE, then release only your own descriptors",
      predict: "With RLIMIT_NOFILE=64, can another open succeed after the process has allocated FD 63?",
      scope: "The fixed workload opens /dev/null only inside its non-root container, never files in a selected host process.",
      steps: ["Run explicitly in your own terminal. Save the printed exact container ID and namespace-local workload PID.",
        "Observe actual EMFILE, soft_limit=64 and highest_fd=63. During the hold, docker top on that exact ID shows engine-scoped tasks; no read-only API executes this lab.",
        "After release, require recovered/open_succeeded=true and complete. A failed workload reports failed and exits nonzero. Verify the exact container ID no longer exists."],
      check: { prompt: "The lab reports EMFILE, then opening succeeds after its descriptors close. Which interpretation is supported?",
        choices: ["The filesystem ran out of inodes", "This process exhausted allocatable descriptor numbers and recovered"],
        correct: 1, reason: "The real failure is per-process EMFILE. The controlled close/open recovery tests that mechanism; it does not demonstrate host-wide ENFILE." },
    },
    zombies: {
      title: "Observe an exited child before and after waitpid",
      predict: "Will an exited but unreaped child still execute user code during the hold?",
      scope: "One child exits with status 23 in the disposable PID namespace. The parent waits after the bounded observation interval; container init handles orphans.",
      steps: ["Run the fixed lab and observe zombie/state=Z with its namespace-local child and parent PIDs.",
        "During the hold, inspect only the exact printed container ID. If comparing with docker top, do not confuse engine PIDs with container-local PIDs.",
        "Require recovered/wait_exit_status=23 and proc_entry_exists=false. Reaping removes the child's retained status; sending stronger signals is not the recovery mechanism."],
      check: { prompt: "A Z child disappears after waitpid returns 23. What did the parent reclaim?",
        choices: ["Retained child exit status and task bookkeeping", "A busy worker's ongoing CPU loop"],
        correct: 0, reason: "A zombie has already exited. The parent reaps wait status; it does not stop running user instructions in the child." },
    },
    "deleted-open": {
      title: "Unlink a temporary file while retaining its open reference",
      predict: "Will reading from the existing FD still work after the only pathname is removed?",
      scope: "A 1 MiB file is created only on the container's size-limited /tmp tmpfs. No host bind mounts or production log rotation are involved.",
      steps: ["Observe deleted-open/nlink=0, path_exists=false and read_after_unlink=L, plus actual size and allocated-block evidence.",
        "During the hold, use only the exact container ID to inspect its namespace-local FD. Its /tmp is not the host filesystem.",
        "Require recovered/descriptor_closed=true, followed by complete and container removal. Do not extrapolate the tmpfs object's size into unique reclaimable host-disk bytes."],
      check: { prompt: "The path is absent, nlink is zero, and an existing FD reads L. What keeps this object accessible?",
        choices: ["The deleted pathname is secretly restored", "The open reference outlives the directory entry"],
        correct: 1, reason: "unlink removes a name. Closing this reference is observed separately; other references and filesystem policy affect general reclamation." },
    },
    "cpu-throttling": {
      title: "Measure CPU-bandwidth throttling over an actual busy interval",
      predict: "Can a runnable task receive much less than one CPU despite a broad allowed CPU set?",
      scope: "One bounded arithmetic loop runs under 0.25 CPU, 64 MiB memory and 32 tasks. No host scheduler policy is changed.",
      steps: ["Observe actual cgroup-v2 cpu.max quota/period and before/after cpu.stat interval deltas. Unsupported controllers fail explicitly.",
        "The three-second busy interval must produce positive nr_throttled and throttled_usec deltas and process CPU/wall below 0.55; these are measured, not invented live values.",
        "The busy loop stops before the hold. Verify complete and removal of the exact container. Stopping the loop does not change the quota or diagnose every request's latency."],
      check: { prompt: "The interval has positive throttled_usec and low CPU/wall under a 0.25-CPU quota. What is established?",
        choices: ["This container's CPU bandwidth was throttled in that interval", "Every host slowdown was caused by this quota"],
        correct: 0, reason: "Quota, actual throttling delta and controlled workload are aligned. They are not attribution to arbitrary requests or other workloads." },
    },
  };
  catalog.labPreparation = {
    image: "linuxscope-labs:python3.12-v1",
    base: "python:3.12.12-alpine3.22@sha256:848ba4413eb897e225159b8fc1b02094576cbae4aa73fc13142608ae2c8c0e32",
    localCommand: "node scripts/prepare-lab-image.mjs --allow-build",
    fetchCommand: "node scripts/prepare-lab-image.mjs --allow-build --allow-pull",
    note: "From the LinuxScope checkout, prepare once explicitly. The first command requires the digest-locked base already local; the second explicitly permits fetching only that base. Neither opening Understand nor starting a lab builds or pulls an image. Preparation checks the runtime version and config-only filesystem layers, not lab failures.",
  };
  for (const [id, criteria] of [
    ["fd-exhaustion", ["Actual EMFILE=24 at FD63 with limit64", "Opened/released counts agree; a new FD below64 opens after recovery"]],
    ["zombies", ["The same child is observed in Z and returned by waitpid", "Raw wait status decodes to23; that child's proc entry is absent"]],
    ["deleted-open", ["nlink0, pathname absent, 1MiB object still reads L", "The same closed FD rejects fstat with EBADF=9; no claim of host disk reclamation"]],
    ["cpu-throttling", ["0.25 quota, at least3s busy interval, raw cpu.stat differences match positive throttling deltas", "Busy CPU/wall below0.55; a subsequent measured quiet interval has CPU/wall below0.1"]],
  ]) {
    catalog.labs[id].evaluation = criteria;
    catalog.labs[id].steps.push("Require the CLI's final evaluation/status=passed after host-side evidence checks, inspected Docker safety settings and verified exact-ID removal. Container exit0 or complete alone is insufficient; missing or contradictory evidence fails evaluation.");
  }
  for (const id of ["syscalls-errors", "fd-ofd-inode"]) lessons.get(id).labs = ["fd-exhaustion"];
  for (const id of ["states-signals", "zombies-orphans-reaping"]) lessons.get(id).labs = ["zombies"];
  lessons.get("paths-unlink").labs = ["deleted-open"];
  lessons.get("affinity-quota").labs = ["cpu-throttling"];

  function add(moduleId, lesson, reference) {
    const module = catalog.modules.find((entry) => entry.id === moduleId);
    module.lessons.push(lesson);
    if (reference) module.references.push(reference);
  }

  add("scheduling", {
    id: "locks-contention", title: "Locks: ownership, waiting and the critical section",
    outcome: "Separate a contended synchronization wait from CPU execution and identify the next useful evidence.",
    model: [
      "A mutex protects an invariant by permitting one owner through a critical section. A waiter can sleep rather than consume a CPU. A futex is a Linux mechanism often used beneath user-space synchronization; an uncontended user-space lock need not issue any syscall. A futex wait address alone does not identify the source-level lock owner or protected object.",
      "Spinlocks instead busy-wait and have context-specific restrictions; spinning is not a generic remedy for a slow mutex. Critical-section duration, scheduler availability, priority interactions and work performed while holding a lock all affect latency. More workers can lengthen queues even while host-average CPU remains low.",
      "Exercise: draw owner A, waiters B/C and the protected queue. Compare a long futex wait with the owner's progress in the same interval. Predict whether moving slow I/O outside the critical section could reduce waiting, then list the invariants a real implementation must preserve. This is a reasoning exercise, not a recommendation to change an unknown application's locking.",
    ],
    diagram: "A: acquire -> update invariant -> release\nB: wait -----------------------> acquire\nC: wait --------------------------------> acquire\n\nwall wait != waiter CPU time; ownership needs separate evidence",
    observe: { view: "threads", steps: ["Compare per-thread state, interval CPU and wait-channel coverage.", "Use explicitly authorized tracing only if futex elapsed time can distinguish the hypothesis; preserve owner/stack coverage gaps."], limit: "No lock-owner graph or complete application stack is captured by this lesson. A wait channel is not source-level ownership." },
    commands: [{ text: "ps -L -p $$ -o pid,tid,stat,wchan:24,comm", note: "Read your shell's tasks; replace $$ only with an authorized application PID." },
      { text: "cat /proc/$$/schedstat", note: "Cumulative scheduler accounting can be unavailable; it is not a lock profile." }],
    pitfalls: ["A sleeping thread need not be unhealthy.", "Do not replace a mutex with a spinlock or add workers solely from a context-switch count."],
    question: { prompt: "Three workers wait in futex while one owner is blocked on storage. Does idle host CPU rule out lock-induced latency?", answer: "No. The owner can hold a lock across a blocked operation, preventing the waiters from progressing without consuming their CPU. Establish actual ownership and matching timing with authorized stacks or application instrumentation; a futex event alone does not prove that relationship." },
    check: { prompt: "A futex wait is observed, but no owner or stack is known. Which next claim is valid?", choices: ["The exact mutex and owner are proven", "Synchronization waiting is a hypothesis; ownership remains unknown"], correct: 1, reason: "A futex syscall is evidence about an operation, not a source-level lock graph. Correlate scoped application/stack evidence before claiming causality." },
  }, { label: "futex synchronization", url: "https://man7.org/linux/man-pages/man2/futex.2.html" });

  add("scheduling", {
    id: "deadlocks-lock-order", title: "Deadlocks: construct the wait cycle before diagnosing",
    outcome: "Build a wait-for graph and distinguish a cycle from slow but eventual progress.",
    model: [
      "In a lock-order deadlock, A owns X and waits for Y while B owns Y and waits for X. The cycle, exclusive ownership and inability to break the wait create the failure. A long wait alone is not a demonstrated deadlock: the owner might be slow, preempted, waiting for I/O or able to release normally.",
      "A consistent global acquisition order can prevent this particular cycle, provided every relevant path follows it. Timed waits, cancellation and error paths need correct release semantics; adding a timeout without restoring invariants can turn a hang into corruption. Self-deadlock, lock upgrade and callbacks under a held lock are other designs to inspect.",
      "Exercise: trace A acquire X, B acquire Y, A request Y, B request X. Redraw B acquiring X first instead. State which thread waits and why the reordered example has no circular wait. Do not freeze or signal a real host process to create the demonstration.",
    ],
    diagram: "A owns X; A waits Y -> B\nB owns Y; B waits X -> A\n\nA -> B -> A : modeled wait-for cycle\nsame lock order X then Y: removes this cycle",
    observe: { view: "threads", steps: ["Look for lack of progress across repeated scoped observations, not just a sleeping state.", "Record that application lock ownership/stacks are required to prove the cycle."], limit: "Thread snapshots cannot prove a full wait-for cycle or that all timeout/cancellation paths are absent." },
    commands: [{ text: "ps -L -p $$ -o pid,tid,stat,wchan:24,comm", note: "Read task state only; the schematic cycle is not injected into your process." },
      { text: "grep -E 'context_switches' /proc/$$/status", note: "Counters alone neither prove nor disprove a deadlock." }],
    pitfalls: ["Do not label every persistent sleep a deadlock.", "Killing a task is not a safe lock-recovery design or proof of the cycle."],
    question: { prompt: "A holds X waiting for Y; B holds Y waiting for X, and neither has a timeout/release path. Which intervention prevents this modeled cause?", answer: "Require all paths to acquire X before Y, preserving invariants and release on errors. In the reordered schedule B waits for X without holding Y, so A can acquire Y and finish. A production change requires verified ownership and coverage of every acquisition path; it is not automatically justified by a thread snapshot." },
    check: { prompt: "B waits for X without holding Y; A owns X and can acquire Y. Is there still this circular wait?", choices: ["No; the modeled X/Y cycle is broken", "Yes; any waiting is deadlock"], correct: 0, reason: "Waiting is not sufficient. The cycle requires B to hold a resource that A cannot otherwise obtain." },
  });

  add("memory", {
    id: "slab-kernel-objects", title: "Slab: kernel object caches are not process heaps",
    outcome: "Interpret kernel object-cache growth without attributing it to one application's malloc.",
    model: [
      "Kernel allocators use slab-style caches for frequently created objects such as dentries, inodes and networking structures. Object-cache capacity and active objects are different counts. A cache can retain capacity for reuse after objects cease being active; high slab memory is not by itself an unrecoverable leak.",
      "SReclaimable and SUnreclaim in meminfo describe kernel accounting categories, not promises that every byte can be reclaimed instantly or exact ownership by one PID. Filesystem walks can populate metadata caches. Permission to read detailed slabinfo differs by environment, and collector-visible meminfo may cover the shared kernel rather than one container.",
      "Exercise: compare two same-scope samples before/after an authorized workload already running. Separate active-object growth from cache capacity, reclaim pressure and changed workload. Decide what evidence would distinguish useful caching from retained objects. Do not drop host caches or allocate to exhaustion.",
    ],
    diagram: "kernel cache -> slabs -> reusable object slots\n                         + active objects\n                         + free cached slots\n\nprocess heap allocation != all kernel object accounting",
    observe: { view: "memory", steps: ["Compare kernel memory categories and MemAvailable with their explicit scope.", "Keep missing detailed object-cache attribution unknown; compare intervals rather than one large total."], limit: "LinuxScope does not identify slab allocation stacks, all cache objects or per-PID kernel-object ownership." },
    commands: [{ text: "grep -E '^(Slab|SReclaimable|SUnreclaim|MemAvailable):' /proc/meminfo", note: "Counters overlap with broader categories; do not add all totals as disjoint ownership." },
      { text: "head -n 8 /proc/slabinfo", note: "Often restricted to privileged readers. Access denial is a coverage limitation, not zero objects." }],
    pitfalls: ["Large reusable capacity is not proof of active-object leakage.", "Never use drop_caches as an automatic diagnostic action."],
    question: { prompt: "Slab grows after metadata-heavy work while active counts later fall and reusable capacity remains. Is a process heap leak established?", answer: "No. Kernel metadata caching can retain reusable slots independently of user-space malloc. Check same-scope active objects, cache capacity, reclaimability and pressure over time. Allocation/retention attribution needs more specific evidence." },
    check: { prompt: "Detailed slabinfo is denied. Which result should be reported?", choices: ["No slab objects exist", "Object-level evidence is unavailable; exposed aggregate counters have their own scope"], correct: 1, reason: "Missing data must not become zero or a fabricated cache breakdown." },
  }, { label: "Kernel slab allocator", url: "https://docs.kernel.org/mm/slub.html" });

  add("memory", {
    id: "numa-huge-pages", title: "NUMA locality and huge-page tradeoffs",
    outcome: "Distinguish placement, translation efficiency and allocation pressure.",
    model: [
      "NUMA nodes can have different memory-access costs from a given CPU. CPU affinity does not alone establish memory placement: first touch, memory policy, migration and allocator behavior matter. Remote placement is a performance hypothesis requiring matching CPU/node and latency evidence, not a diagnosis from RSS.",
      "Huge pages reduce the number of page-table entries and can improve TLB coverage, but allocation/compaction and wasted capacity can introduce costs. Transparent huge pages, explicit hugetlb mappings and the base page size are different mechanisms. THP policy does not guarantee that every eligible mapping actually uses huge pages.",
      "Exercise: a worker moves to another node but keeps previously touched memory. Predict a possible locality cost, then inspect permitted numa_maps and smaps fields. In a second scenario, a large virtual mapping has AnonHugePages=0: state why enabled THP is not evidence of actual huge-page backing. Never change global THP/NUMA policy from this course.",
    ],
    diagram: "CPU on node A -> local memory A / remote memory B\nplacement: first touch + policy + migration\n\nbase pages / THP / explicit hugetlb\ntranslation benefit != guaranteed latency benefit",
    observe: { view: "memory", steps: ["Compare process mapping/residency evidence with thread CPU affinity.", "Use additional permitted NUMA/huge-page reads and record that policy is not actual placement."], limit: "No live physical addresses, complete NUMA latency profile or per-access remote-memory trace is collected." },
    commands: [{ text: "head -n 8 /proc/$$/numa_maps", note: "Node counts and policy are observations that may change; unavailable access remains unknown." },
      { text: "grep -E '^(AnonHugePages|KernelPageSize|MMUPageSize):' /proc/$$/smaps", note: "Mapping-specific data can be expensive or restricted. Keep the process scope small." },
      { text: "cat /sys/kernel/mm/transparent_hugepage/enabled", note: "Read policy only, never write it. The interface can be absent." }],
    pitfalls: ["Enabled THP does not prove huge-page backing for every mapping.", "Do not pin CPUs, migrate pages or change global policy based on one counter."],
    question: { prompt: "A service has high RSS and runs across two NUMA nodes. Is remote-memory latency proven?", answer: "No. Establish actual CPU/node execution, memory placement and matched performance evidence. RSS says residency, not distance or access cost. Huge-page backing and compaction can introduce separate effects; do not collapse them into a single NUMA diagnosis." },
    check: { prompt: "THP policy is enabled but AnonHugePages is zero for the selected mapping. Which is supported?", choices: ["Policy does not guarantee this mapping's huge-page backing", "All memory must secretly use huge pages"], correct: 0, reason: "Policy, eligibility and actual backing are distinct; inspect mapping-specific evidence without assuming a universal page size." },
  }, { label: "Transparent huge pages", url: "https://docs.kernel.org/admin-guide/mm/transhuge.html" });

  add("vfs-storage", {
    id: "journaling-durability", title: "Journaling, fsync and crash durability",
    outcome: "Separate accepted writes, filesystem consistency and application recovery guarantees.",
    model: [
      "A successful write can place data in the page cache without establishing persistence after power loss. Filesystem journaling helps recover selected consistency properties, often by ordering/logging metadata; modes and filesystems differ. A journal is not a universal transaction spanning every application file, nor a substitute for the application's durability protocol.",
      "fsync on a file requests persistence of its data and relevant metadata, subject to filesystem/device guarantees and failures. Persisting a new directory entry can require syncing the containing directory separately. rename can provide atomic name replacement without alone proving that all data and names survive a crash. Storage controllers, remote filesystems and error reporting add boundaries.",
      "Exercise: compare two paper traces: write new file -> close -> rename, versus write -> fsync file -> rename -> fsync directory, checking every result. Predict which steps express the intended durability contract and which intermediate recoveries remain application-defined. No host crash, disk fill or journal corruption is induced.",
    ],
    diagram: "write -> cached dirty data -> writeback / device\nfsync(file) -> requested file persistence\nrename -> atomic name transition (not universal durability)\nfsync(directory) -> requested name persistence\n\njournal consistency != complete application transaction",
    observe: { view: "disk", steps: ["Compare process I/O rates with filesystem/mount context.", "Treat counters as activity evidence, not proof of a crash-safe commit."], limit: "The dashboard does not simulate power loss, inspect journal transactions or certify storage-device persistence guarantees." },
    commands: [{ text: "head -n 8 /proc/$$/mountinfo", note: "Identify the filesystem and mount context before applying filesystem-specific durability rules." },
      { text: "cat /proc/$$/io", note: "I/O accounting is not a ledger of successful fsync or stable-storage commits." }],
    pitfalls: ["Close and rename success alone do not establish every crash-durability property.", "Do not reboot, corrupt journals or drop caches to test an unknown service."],
    question: { prompt: "A service writes a new configuration and atomically renames it, but does not sync the file or directory. Is journaled storage enough to promise the new contents after power loss?", answer: "No. Atomic replacement and filesystem recoverability are different from a complete durability protocol. Define required recovered states, use appropriate file/directory persistence steps with error handling, and verify filesystem/device semantics through an approved dedicated test—not by crashing the host." },
    check: { prompt: "rename succeeds. Which claim follows without further evidence?", choices: ["All bytes and directory entries are durable after power loss", "The requested namespace operation succeeded; durability still needs its contract"], correct: 1, reason: "Atomic namespace behavior is not a universal durability guarantee. Journaling mode and fsync/error/device semantics remain material." },
  }, { label: "fsync and directory persistence", url: "https://man7.org/linux/man-pages/man2/fsync.2.html" });

  add("network", {
    id: "routing-mtu-retransmissions", title: "Routes, MTU and TCP retransmission hypotheses",
    outcome: "Distinguish local route selection from end-to-end delivery and loss.",
    model: [
      "Routing selects a path using namespace-local routes, source/destination policy and interfaces; a connected socket does not prove every later packet can traverse it. Interface MTU limits link-layer payload at that hop, while path MTU concerns the smallest relevant constraint along the path. TCP MSS, IP headers, tunnels and offloads affect what captured sizes mean.",
      "A small exchange can work while larger transfers stall if path-MTU feedback is blocked or a tunnel lowers effective MTU. That is a hypothesis, not proof from a single retransmission. TCP retransmits when delivery/acknowledgment expectations are not met; causes include loss, reordering, peer delay and observational gaps. Local route presence does not establish remote reachability.",
      "Exercise: label a 1500-byte interface, a tunnel with lower effective MTU and a remote endpoint. Compare a small successful request with a stalled large transfer. Predict what scoped route/interface information, TCP retransmission deltas and authorized packet evidence would distinguish path-MTU trouble from a slow peer. The course performs no probes or network-policy changes.",
    ],
    diagram: "socket -> namespace route/policy -> interface MTU\n                              -> tunnel/path constraint -> peer\n\nsmall success + large stall -> investigate, not automatic MTU verdict\nretransmission -> delivery uncertainty, not unique loss location",
    observe: { view: "traffic", steps: ["Read explicit capture scope and timestamps before interpreting packet sizes.", "Compare with socket/TCP evidence and namespace-local route configuration; start no capture merely by reading."], limit: "No route probing, complete path-MTU discovery, stream reassembly or unique retransmission cause is provided." },
    commands: [{ text: "cat /proc/$$/net/route", note: "Read visible IPv4 route configuration; policy routing and IPv6 need additional tooling/evidence." },
      { text: "ss -ti", note: "Read TCP diagnostic fields in this namespace; interval changes and kernel/tool support matter." },
      { text: "cat /sys/class/net/lo/mtu", note: "Loopback MTU is an example interface read, not the remote path MTU." }],
    pitfalls: ["Retransmission is not automatically a firewall or DNS failure.", "Offloaded captures can show sizes that do not represent a single on-wire frame."],
    question: { prompt: "Small requests succeed but large transfers stall and TCP retransmissions rise. Is reducing MTU justified automatically?", answer: "No. Preserve the correct namespace, route/tunnel/interface evidence and matching packet/ACK timing. Test whether path-MTU feedback or a size threshold explains the failure versus congestion, peer delay or capture gaps. Any MTU change needs explicit approval and a controlled workload, not a dashboard guess." },
    check: { prompt: "A route exists and TCP retransmits. Which is supported?", choices: ["The remote firewall is proven broken", "Local route configuration exists; end-to-end cause remains unresolved"], correct: 1, reason: "Routes and retransmissions constrain the investigation but do not uniquely locate loss or prove peer behavior." },
  }, { label: "Path MTU discovery", url: "https://www.rfc-editor.org/rfc/rfc1191" });

  add("boot", {
    id: "boot-failure-triage", title: "Boot failures: locate the first broken boundary",
    outcome: "Choose stage-specific evidence without modifying the boot path.",
    model: [
      "A failure before kernel entry, a kernel panic, an early-root discovery failure and a failed systemd unit are different boundaries. Evidence must come from the failing boot: a healthy current kernel's counters do not reconstruct another boot's loader or initramfs. Preserve console/log timestamps and image/configuration provenance before planning a change.",
      "At a missing-root failure, compare the selected root identifier, early driver/filesystem availability and early-init discovery output. At final-service failure, distinguish dependency ordering, start errors and actual readiness: a process being active does not guarantee its application endpoint is ready. A failed dependent unit can be a consequence rather than the first cause.",
      "Exercise: put three reports in stage order: no kernel console, initramfs cannot find root, final init shows failed service. For each, identify a useful preserved artifact and a claim that the current Boot view cannot prove. Use a schematic path instead of rebooting or deliberately breaking a host.",
    ],
    diagram: "loader selection -> kernel entry -> early root -> final init -> service readiness\nfailure evidence must match the first broken boundary\n\ncurrent working boot != recording of a previous failed boot",
    observe: { view: "boot", steps: ["Read current-boot identity and retrospective coverage gaps.", "For a selected unit, distinguish observed state/timestamps from the unobserved loader/early-root history."], limit: "LinuxScope does not record firmware screens, rescue another machine or recover unavailable previous-boot logs." },
    commands: [{ text: "cat /proc/cmdline", note: "Read current boot arguments; preserve sensitive details locally and do not edit them." },
      { text: "systemctl --no-pager show ssh.service -p ActiveState -p SubState -p Result", note: "Example unit read only. Unit/systemd can be absent; choose a real authorized unit." }],
    pitfalls: ["Do not reboot, edit boot arguments or rebuild initramfs as an automatic diagnostic response.", "The latest failed dependent unit is not necessarily the earliest root cause."],
    question: { prompt: "A previous boot stopped in initramfs; the current Boot view shows a healthy ssh service. Does that disprove the previous root-discovery failure?", answer: "No. Current service state belongs to a different successfully reached stage and perhaps another boot. Recover preserved failing-boot console/log evidence and compare the exact image, root identifier and early userspace dependencies. Report missing retrospective evidence explicitly." },
    interactiveModel: "boot",
    check: { prompt: "Which artifact is strongest for a reported initramfs missing-root failure?", choices: ["Preserved console output and exact failing boot image/arguments", "A current unrelated service's CPU count"], correct: 0, reason: "Stage, boot identity and chronology must align. Current later-stage success cannot reconstruct earlier failures." },
  });
})();
