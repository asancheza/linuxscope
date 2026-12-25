//! Explicit read-only diagnostics, not a capture or an authorization promise.
//! Call `probe` on spawn_blocking. It never attaches, opens perf events, starts
//! containers, pulls images, mounts filesystems or changes permissions.
use crate::{resource_io::read_bounded, resource_root::Root};
use anyhow::{Context, Result, bail};
use serde::Serialize;
use std::{
    collections::BTreeMap,
    fs,
    io::{Read, Seek, SeekFrom},
    path::{Component, Path, PathBuf},
    process::{Command, Stdio},
    thread,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

const READ_LIMIT: u64 = 512 * 1024;
const TOOL_LIMIT: u64 = 8192;
const TOOL_TIMEOUT: Duration = Duration::from_millis(1200);

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum CapabilityStatus {
    Available,
    Blocked,
    Unsupported,
    Unknown,
}

#[derive(Debug, Serialize)]
pub struct CapabilityCheck {
    pub id: String,
    pub status: CapabilityStatus,
    pub scope: String,
    pub evidence: BTreeMap<String, String>,
    pub blockers: Vec<String>,
}

impl CapabilityCheck {
    fn new(id: &str, status: CapabilityStatus, scope: &str) -> Self {
        Self {
            id: id.into(),
            status,
            scope: scope.into(),
            evidence: BTreeMap::new(),
            blockers: vec![],
        }
    }
    fn evidence(&mut self, key: &str, value: impl Into<String>) {
        self.evidence.insert(key.into(), value.into());
    }
}

#[derive(Debug, Serialize)]
pub struct CapabilitiesReport {
    pub schema_version: u32,
    pub observed_unix_ms: String,
    pub source: String,
    pub scope: String,
    pub runtime: String,
    pub checks: Vec<CapabilityCheck>,
    pub semantics: Vec<String>,
}

#[derive(Debug)]
struct ToolResult {
    success: bool,
    output: String,
    status: String,
}

fn tool(program: &str, args: &[&str]) -> Result<ToolResult> {
    let mut stdout = tempfile::tempfile()?;
    let stderr = tempfile::tempfile()?;
    let mut command = Command::new(program);
    command
        .args(args)
        .env("LC_ALL", "C")
        .stdin(Stdio::null())
        .stdout(Stdio::from(stdout.try_clone()?))
        .stderr(Stdio::from(stderr.try_clone()?));
    #[cfg(unix)]
    {
        use std::os::unix::process::CommandExt;
        // Async-signal-safe and child-only: prevents unbounded diagnostic files.
        unsafe {
            command.pre_exec(|| {
                let limit = libc::rlimit {
                    rlim_cur: TOOL_LIMIT as libc::rlim_t,
                    rlim_max: TOOL_LIMIT as libc::rlim_t,
                };
                if libc::setrlimit(libc::RLIMIT_FSIZE, &limit) != 0 {
                    return Err(std::io::Error::last_os_error());
                }
                Ok(())
            });
        }
    }
    let mut child = command
        .spawn()
        .with_context(|| format!("Starting installed {program} read-only diagnostic"))?;
    let deadline = Instant::now() + TOOL_TIMEOUT;
    let outcome = loop {
        match child.try_wait() {
            Ok(Some(status)) => break Ok(status),
            Ok(None) if Instant::now() < deadline => thread::sleep(Duration::from_millis(10)),
            Ok(None) => break Err(anyhow::anyhow!("{program} diagnostic exceeded 1200ms")),
            Err(error) => break Err(error.into()),
        }
    };
    if outcome.is_err() {
        let _ = child.kill();
        let _ = child.wait();
    }
    let status = outcome?;
    stdout.seek(SeekFrom::Start(0))?;
    let mut output = String::new();
    stdout.take(TOOL_LIMIT + 1).read_to_string(&mut output)?;
    if output.len() as u64 >= TOOL_LIMIT {
        bail!("{program} diagnostic reached its output limit");
    }
    Ok(ToolResult {
        success: status.success(),
        output,
        status: status.to_string(),
    })
}

fn installed(id: &str, program: &str, args: &[&str], prefix: &str) -> CapabilityCheck {
    let mut check = CapabilityCheck::new(
        id,
        CapabilityStatus::Unknown,
        "Installed tool in the current LinuxScope execution environment; not capture permission",
    );
    match tool(program, args) {
        Ok(result) if result.success => {
            let line = result.output.lines().next().unwrap_or("").trim();
            if line.starts_with(prefix) && line.len() <= 512 {
                check.status = CapabilityStatus::Available;
                check.evidence("version", line);
                check.blockers.push("Installed and runnable version query only; actual attach/capture usability is not established.".into());
            } else {
                check.blockers.push("Tool returned an unrecognized version format; installation/usability remain unknown.".into());
            }
        }
        Ok(result) => {
            check.status = CapabilityStatus::Blocked;
            check.evidence("version_query_exit", result.status);
            check.blockers.push("Installed-tool version query failed. Check the installed tool and its runtime dependencies; no install is attempted.".into());
        }
        Err(error) => {
            check.status = CapabilityStatus::Blocked;
            // Do not expose arbitrary tool stderr, URLs, environment or credentials.
            check
                .blockers
                .push(format!("Read-only tool query unavailable: {error:#}"));
        }
    }
    check
}

fn read_value(check: &mut CapabilityCheck, key: &str, path: &str, limit: u64) -> Option<String> {
    match read_bounded(Path::new(path), limit) {
        Ok(text) => {
            let value = text.trim().to_string();
            check.evidence(key, value.clone());
            Some(value)
        }
        Err(error) => {
            check.blockers.push(format!("{key} unreadable: {error:#}"));
            None
        }
    }
}

fn runtime() -> CapabilityCheck {
    let mut check = CapabilityCheck::new(
        "runtime",
        if cfg!(target_os = "linux") {
            CapabilityStatus::Available
        } else {
            CapabilityStatus::Unsupported
        },
        "Current LinuxScope process only, not a Docker daemon or selected target",
    );
    check.evidence("operating_system", std::env::consts::OS);
    if cfg!(target_os = "linux") {
        read_value(
            &mut check,
            "kernel_release",
            "/proc/sys/kernel/osrelease",
            256,
        );
        for name in ["pid", "mnt", "user", "cgroup"] {
            match fs::read_link(format!("/proc/self/ns/{name}")) {
                Ok(value) => check.evidence(&format!("{name}_namespace"), value.to_string_lossy()),
                Err(error) => check
                    .blockers
                    .push(format!("{name} namespace unreadable: {error}")),
            }
        }
        match read_bounded(Path::new("/proc/self/status"), 65536) {
            Ok(text) => {
                for line in text.lines() {
                    if let Some((key, value)) = line.split_once(':')
                        && ["CapEff", "Seccomp", "NoNewPrivs", "NSpid"].contains(&key)
                    {
                        check.evidence(key, value.trim());
                    }
                }
            }
            Err(error) => check
                .blockers
                .push(format!("Current process constraints unreadable: {error:#}")),
        }
        check.blockers.push("Capability bits, seccomp mode and namespace observations are context, not proof that a particular syscall or selected target is authorized.".into());
    } else {
        check.blockers.push("Native Linux perf, ptrace and /proc diagnostics are unsupported on this host. Docker Linux is a separate environment.".into());
    }
    check
}

fn perf_check(runtime: &CapabilityCheck, installed: &CapabilityCheck) -> CapabilityCheck {
    let mut check = CapabilityCheck::new(
        "perf_on_cpu",
        if cfg!(target_os = "linux") {
            CapabilityStatus::Unknown
        } else {
            CapabilityStatus::Unsupported
        },
        "Selected-process on-CPU capture has NOT been attempted",
    );
    if cfg!(target_os = "linux") {
        read_value(
            &mut check,
            "perf_event_paranoid",
            "/proc/sys/kernel/perf_event_paranoid",
            64,
        );
        for key in ["CapEff", "Seccomp", "NoNewPrivs"] {
            if let Some(value) = runtime.evidence.get(key) {
                check.evidence(key, value);
            }
        }
        if installed.status != CapabilityStatus::Available {
            check.status = CapabilityStatus::Blocked;
        }
        check.blockers.push("No perf_event_open or recording probe is performed. Installed perf and a readable policy knob do not establish CPU-clock/kernel-callchain permissions, seccomp rules, target ownership or PID lifetime. Use explicit bounded Start on an owned target.".into());
        check.blockers.push("If Start is denied, use an approved isolated Linux environment with the required narrow perf access already provisioned; do not elevate the whole LinuxScope app or change host policy from this page.".into());
    } else {
        check
            .blockers
            .push("Requires native Linux; no macOS measurements are inferred.".into());
    }
    check
}

fn tracefs() -> CapabilityCheck {
    let mut check = CapabilityCheck::new(
        "tracefs",
        if cfg!(target_os = "linux") {
            CapabilityStatus::Blocked
        } else {
            CapabilityStatus::Unsupported
        },
        "Read access to sched_switch/sched_wakeup metadata in the current mount namespace; NOT event recording access",
    );
    if !cfg!(target_os = "linux") {
        check
            .blockers
            .push("Linux scheduler tracepoint metadata is unsupported on this host.".into());
        return check;
    }
    for base in ["/sys/kernel/tracing", "/sys/kernel/debug/tracing"] {
        let mut ids = Vec::new();
        for event in ["sched_switch", "sched_wakeup"] {
            let path = format!("{base}/events/sched/{event}/id");
            match read_bounded(Path::new(&path), 64) {
                Ok(text) => match text.trim().parse::<u32>() {
                    Ok(id) => {
                        check.evidence(&path, id.to_string());
                        ids.push((event, id));
                    }
                    Err(error) => check
                        .blockers
                        .push(format!("{path}: invalid event ID: {error}")),
                },
                Err(error) => check.blockers.push(format!("{path}: {error:#}")),
            }
        }
        if ids.len() == 2 {
            check.status = CapabilityStatus::Available;
            check.evidence("visible_tracefs_path", base);
            for (event, id) in ids {
                check.evidence(event, id.to_string());
            }
            break;
        }
    }
    if check.status != CapabilityStatus::Available {
        check.blockers.push("Both required scheduler event IDs are not readable at the two conventional tracefs locations. Events may be absent, unmounted, hidden or denied in this mount namespace; these causes cannot be distinguished without approved environment setup.".into());
    }
    check.blockers.push("Readable IDs do not establish perf tracepoint access or kernel stack visibility. No tracefs mount or event enable operation is performed.".into());
    check
}

fn off_cpu(
    runtime: &CapabilityCheck,
    perf: &CapabilityCheck,
    trace: &CapabilityCheck,
) -> CapabilityCheck {
    let mut check = CapabilityCheck::new(
        "perf_off_cpu",
        if cfg!(target_os = "linux") {
            CapabilityStatus::Unknown
        } else {
            CapabilityStatus::Unsupported
        },
        "System-wide, initially selected-TID scheduler capture has NOT been attempted",
    );
    if !cfg!(target_os = "linux") {
        check
            .blockers
            .push("Requires native Linux scheduler tracepoints.".into());
        return check;
    }
    match runtime.evidence.get("pid_namespace") {
        Some(namespace) if namespace == "pid:[4026531836]" => {
            check.evidence("initial_pid_namespace", "observed");
        }
        Some(namespace) => {
            check.status = CapabilityStatus::Unsupported;
            check.evidence("pid_namespace", namespace);
            check.blockers.push("Profiler requires the initial Linux PID namespace because scheduler trace fields contain host task IDs; namespace-local PID filters are unsupported.".into());
        }
        None => check
            .blockers
            .push("Initial PID namespace could not be established; scope is unknown.".into()),
    }
    if check.status != CapabilityStatus::Unsupported
        && (perf.status != CapabilityStatus::Available
            || trace.status != CapabilityStatus::Available)
    {
        check.status = CapabilityStatus::Blocked;
    }
    check.blockers.push("Requires installed perf, both readable scheduler events, existing system-wide filtered tracepoint permissions and kernel callchains in an approved isolated Linux VM. No recording, permission change or host-namespace entry is attempted.".into());
    check
}

fn ptrace() -> CapabilityCheck {
    let mut check = CapabilityCheck::new(
        "ptrace",
        if cfg!(target_os = "linux") {
            CapabilityStatus::Unknown
        } else {
            CapabilityStatus::Unsupported
        },
        "Current Yama policy only; no selected PID, attach, debugger or syscall trace",
    );
    if cfg!(target_os = "linux") {
        if read_value(
            &mut check,
            "ptrace_scope",
            "/proc/sys/kernel/yama/ptrace_scope",
            64,
        )
        .as_deref()
            == Some("3")
        {
            check.status = CapabilityStatus::Blocked;
        }
        check.blockers.push("Selected target ownership, dumpability, ancestry, namespaces, LSM and seccomp restrictions are not tested. Missing Yama does not establish attach permission; only explicit bounded strace Start can verify that target.".into());
    } else {
        check
            .blockers
            .push("Native Linux ptrace diagnostics unsupported.".into());
    }
    check
}

fn docker_engine() -> CapabilityCheck {
    let mut check = CapabilityCheck::new(
        "docker_engine",
        CapabilityStatus::Unknown,
        "Read-only query of the currently configured Docker endpoint; not current-host capture or future container enforcement",
    );
    match tool(
        "docker",
        &[
            "info",
            "--format",
            "{{.ServerVersion}}|{{.OSType}}|{{.CgroupVersion}}",
        ],
    ) {
        Ok(result) if result.success => {
            let fields = result.output.trim().split('|').collect::<Vec<_>>();
            if fields.len() == 3
                && fields.iter().all(|field| {
                    !field.is_empty()
                        && field.len() < 128
                        && field
                            .chars()
                            .all(|c| c.is_ascii_alphanumeric() || ".-+".contains(c))
                })
            {
                check.status = if fields[1] == "linux" {
                    CapabilityStatus::Available
                } else {
                    CapabilityStatus::Unsupported
                };
                for (key, value) in [
                    "server_version",
                    "operating_system",
                    "reported_cgroup_version",
                ]
                .into_iter()
                .zip(fields)
                {
                    check.evidence(key, value);
                }
            } else {
                check
                    .blockers
                    .push("Daemon returned an unrecognized bounded field format.".into());
            }
        }
        Ok(result) => {
            check.status = CapabilityStatus::Blocked;
            check.evidence("query_exit", result.status);
            check.blockers.push("Configured Docker daemon query failed; check that the approved engine is running and that this user has existing endpoint access. Raw daemon stderr/endpoint credentials are not exposed.".into());
        }
        Err(error) => {
            check.status = CapabilityStatus::Blocked;
            check
                .blockers
                .push(format!("Read-only Docker query unavailable: {error:#}"));
        }
    }
    check.blockers.push("Engine metadata does not validate a prepared lab image, quotas, OOM behavior, network isolation or a compatible native profiling VM. No container/image/daemon mutation.".into());
    check
}

fn lab_image(engine: &CapabilityCheck) -> CapabilityCheck {
    const IMAGE: &str = "linuxscope-labs:python3.12-v1";
    let mut check = CapabilityCheck::new(
        "docker_lab_image",
        CapabilityStatus::Unknown,
        "Default prepared local lab recipe at the configured Docker endpoint only; trusted image overrides are not inspected",
    );
    check.evidence("image_reference", IMAGE);
    if engine.status != CapabilityStatus::Available {
        check.blockers.push("Approved Linux Docker engine is unavailable or unverified; local image presence was not inspected.".into());
        return check;
    }
    match tool(
        "docker",
        &[
            "image",
            "inspect",
            IMAGE,
            "--format",
            "{{.Id}}|{{.Os}}|{{.Config.User}}|{{index .Config.Labels \"org.linuxscope.lab.schema\"}}",
        ],
    ) {
        Ok(result) if result.success => {
            let fields = result.output.trim().split('|').collect::<Vec<_>>();
            if fields.len() == 4
                && fields[0]
                    .strip_prefix("sha256:")
                    .is_some_and(|id| id.len() == 64 && id.bytes().all(|b| b.is_ascii_hexdigit()))
            {
                for (key, value) in [
                    "local_image_id",
                    "operating_system",
                    "configured_user",
                    "recipe_schema",
                ]
                .into_iter()
                .zip(fields.iter())
                {
                    check.evidence(key, *value);
                }
                check.status =
                    if fields[1] == "linux" && fields[2] == "65534:65534" && fields[3] == "1" {
                        CapabilityStatus::Available
                    } else {
                        CapabilityStatus::Blocked
                    };
                if check.status == CapabilityStatus::Blocked {
                    check.blockers.push("Default image metadata does not match the expected Linux/nonroot/schema recipe. Use the documented explicit preparation; no image is changed.".into());
                }
            } else {
                check.blockers.push("Image inspect returned an unrecognized format; local recipe presence remains unverified.".into());
            }
        }
        Ok(result) => {
            check.status = CapabilityStatus::Blocked;
            check.evidence("inspect_exit", result.status);
            check.blockers.push("Default local image is absent or inaccessible at this endpoint. Use the documented explicit preparation step; this probe does not build, pull or replace it.".into());
        }
        Err(error) => {
            check.status = CapabilityStatus::Blocked;
            check.blockers.push(format!(
                "Bounded read-only local image query unavailable: {error:#}"
            ));
        }
    }
    check.blockers.push("Tag, image ID, user and labels are metadata, NOT an image attestation or proof of future container isolation/CPU/memory/pids enforcement. Lab runtime evaluates its own created container separately.".into());
    check
}

fn safe_absolute(path: &Path) -> bool {
    path.is_absolute()
        && path
            .components()
            .all(|c| matches!(c, Component::RootDir | Component::Normal(_)))
}

fn cgroup_location(membership: &str, mounts: &str) -> Result<(PathBuf, PathBuf)> {
    let paths = membership
        .lines()
        .filter_map(|line| line.strip_prefix("0::"))
        .collect::<Vec<_>>();
    if paths.len() != 1 {
        bail!("No unique current-process cgroup v2 membership; v1 is unsupported");
    }
    let member = Path::new(paths[0]);
    if !safe_absolute(member) {
        bail!("Cgroup membership contains namespace-unreachable or unsafe path components");
    }
    let mut candidates = vec![];
    for line in mounts.lines() {
        let Some((prefix, suffix)) = line.split_once(" - ") else {
            bail!("Malformed self mountinfo");
        };
        if suffix.split_whitespace().next() != Some("cgroup2") {
            continue;
        }
        let fields = prefix.split_whitespace().collect::<Vec<_>>();
        if fields.len() < 6 {
            bail!("Truncated cgroup2 mountinfo");
        }
        let decode = |s: &str| {
            s.replace("\\040", " ")
                .replace("\\011", "\t")
                .replace("\\012", "\n")
                .replace("\\134", "\\")
        };
        let root = PathBuf::from(decode(fields[3]));
        let mount = PathBuf::from(decode(fields[4]));
        if !safe_absolute(&root) || !safe_absolute(&mount) {
            bail!("Unsafe cgroup mount path");
        }
        if let Ok(relative) = member.strip_prefix(&root) {
            candidates.push((root.components().count(), mount, relative.to_path_buf()));
        }
    }
    candidates.sort_by_key(|(depth, _, _)| std::cmp::Reverse(*depth));
    if candidates.len() > 1 && candidates[0].0 == candidates[1].0 {
        bail!("Ambiguous visible cgroup2 mount roots");
    }
    candidates
        .into_iter()
        .next()
        .map(|(_, mount, relative)| (mount, relative))
        .context("Current cgroup is not reachable through the current mount namespace")
}

fn cgroups() -> CapabilityCheck {
    let mut check = CapabilityCheck::new(
        "cgroups",
        if cfg!(target_os = "linux") {
            CapabilityStatus::Unknown
        } else {
            CapabilityStatus::Unsupported
        },
        "Current LinuxScope cgroup v2 node only, potentially including descendants; not selected PID, host effective limits or future lab container",
    );
    if !cfg!(target_os = "linux") {
        check.blockers.push("Current-host Linux cgroup files unsupported; Docker reports describe a separate environment.".into());
        return check;
    }
    let result = (|| -> Result<()> {
        let membership = read_bounded(Path::new("/proc/self/cgroup"), 65536)?;
        let mounts = read_bounded(Path::new("/proc/self/mountinfo"), READ_LIMIT)?;
        let (mount, relative) = cgroup_location(&membership, &mounts)?;
        let root = Root::new(&mount)?;
        check.evidence("version", "2");
        check.evidence("visible_mount", mount.display().to_string());
        for name in [
            "cgroup.controllers",
            "cpu.max",
            "cpu.stat",
            "memory.max",
            "pids.max",
        ] {
            match root
                .open(&relative.join(name), false)
                .and_then(|file| crate::resource_io::read_file(file, 8192))
            {
                Ok(text) => {
                    check.evidence(name, text.trim());
                }
                Err(error) => {
                    check
                        .blockers
                        .push(format!("{name} unreadable at the current node: {error:#}"));
                }
            }
        }
        check.status = if check.evidence.contains_key("cpu.max")
            && check.evidence.contains_key("memory.max")
            && check.evidence.contains_key("pids.max")
        {
            CapabilityStatus::Available
        } else {
            CapabilityStatus::Unknown
        };
        Ok(())
    })();
    if let Err(error) = result {
        check
            .blockers
            .push(format!("Current cgroup evidence unavailable: {error:#}"));
    }
    check.blockers.push("Readable controls are this node's configuration, not an effective ancestor minimum or proof of quota enforcement. 'max' is unbounded at this node. No cgroup writes or ancestor/other-process scans.".into());
    check
}

pub fn probe() -> Result<CapabilitiesReport> {
    let runtime = runtime();
    let perf = installed("perf_tool", "perf", &["version"], "perf version ");
    let strace = installed("strace_tool", "strace", &["--version"], "strace");
    let docker = installed("docker_tool", "docker", &["--version"], "Docker version ");
    let on_cpu = perf_check(&runtime, &perf);
    let trace = tracefs();
    let off_cpu = off_cpu(&runtime, &perf, &trace);
    let ptrace = ptrace();
    let cgroups = cgroups();
    let engine = docker_engine();
    let image = lab_image(&engine);
    Ok(CapabilitiesReport {
        schema_version: 1,
        observed_unix_ms: SystemTime::now().duration_since(UNIX_EPOCH).context("Clock precedes Unix epoch")?.as_millis().to_string(),
        source: "explicit_read_only_probe".into(),
        scope: "Current LinuxScope process and its visible mounts; configured Docker endpoint version query only".into(),
        runtime: std::env::consts::OS.into(),
        checks: vec![runtime, perf, on_cpu, trace, off_cpu, strace, ptrace, docker, engine, image, cgroups],
        semantics: vec![
            "Requested explicitly. No capture/attach, perf event open, container creation, image pull, privilege change, filesystem mount or daemon mutation.".into(),
            "Available applies only to each check's stated evidence and scope. Installed is not usable; readable tracepoint metadata is not recording permission; no system-wide feature certainty is implied.".into(),
            "Each fixed-argv tool query has a 1200ms deadline and 8192-byte output cap; file reads are bounded. Only current-self policy/namespace fields and current cgroup-node files are exposed; raw Docker stderr, environment and credentials are not returned.".into(),
            "Snapshots are not atomic and can change after probing. Unknown is not supported, blocked is not repaired automatically. Choose an approved isolated environment with required narrow permissions already provisioned rather than elevating the whole app.".into(),
        ],
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn resolves_only_current_reachable_cgroup() {
        let mounts = "1 0 0:1 /tenant /sys/fs/cgroup rw - cgroup2 cgroup rw";
        assert_eq!(
            cgroup_location("0::/tenant/current\n", mounts).unwrap(),
            ("/sys/fs/cgroup".into(), "current".into())
        );
        assert!(cgroup_location("0::/../../other", mounts).is_err());
        assert!(cgroup_location("0::/outside", mounts).is_err());
        assert!(cgroup_location("0::/tenant\n0::/other", mounts).is_err());
        assert!(cgroup_location("1:cpu:/tenant", mounts).is_err());
    }
    #[test]
    fn installation_and_policy_never_establish_capture_permission() {
        let mut runtime = CapabilityCheck::new("runtime", CapabilityStatus::Available, "test");
        runtime.evidence("pid_namespace", "pid:[4026531836]");
        let perf = CapabilityCheck::new("perf_tool", CapabilityStatus::Available, "test");
        let trace = CapabilityCheck::new("tracefs", CapabilityStatus::Available, "test");
        assert_eq!(
            off_cpu(&runtime, &perf, &trace).status,
            if cfg!(target_os = "linux") {
                CapabilityStatus::Unknown
            } else {
                CapabilityStatus::Unsupported
            }
        );
        runtime.evidence("pid_namespace", "pid:[999]");
        assert_eq!(
            off_cpu(&runtime, &perf, &trace).status,
            CapabilityStatus::Unsupported
        );
    }
    #[test]
    fn unavailable_fixed_tool_is_explicit_and_no_fallback() {
        let check = installed(
            "test",
            "/linuxscope-not-installed",
            &["--version"],
            "version",
        );
        assert_eq!(check.status, CapabilityStatus::Blocked);
        assert!(check.evidence.is_empty());
        assert!(!check.blockers.is_empty());
    }
    #[cfg(unix)]
    #[test]
    fn read_only_tool_deadline_is_enforced_and_reaped() {
        let started = Instant::now();
        let error = tool("/bin/sleep", &["3"]).unwrap_err();
        assert!(error.to_string().contains("exceeded 1200ms"));
        assert!(started.elapsed() < Duration::from_secs(3));
    }
}
