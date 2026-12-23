//! Current-boot evidence, not GRUB execution capture or a reconstructed boot trace.
use crate::resolver::{ObjectIdentity, ProcessIdentity};
#[cfg(any(target_os = "linux", test))]
use anyhow::Context;
use anyhow::{Result, bail};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PidOne {
    pub process: ProcessIdentity,
    pub executable: Option<String>,
    pub pid_namespace: Option<ObjectIdentity>,
    pub mount_namespace: Option<ObjectIdentity>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct BootStage {
    pub stage: String,
    pub availability: String,
    pub detail: String,
    pub sources: Vec<String>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct CommandEvidence {
    pub program: String,
    pub args: Vec<String>,
    pub stdout: String,
    pub stderr: String,
    pub exit_code: Option<i32>,
    pub timed_out: bool,
    pub output_truncated: bool,
    pub successful: bool,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct UnitEvidence {
    pub name: String,
    pub properties: BTreeMap<String, String>,
    pub command: Option<CommandEvidence>,
    pub main_pid: Option<u32>,
    pub main_process: Option<ProcessIdentity>,
    pub main_process_cgroup_verified: bool,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct BootReport {
    pub schema_version: u32,
    pub scope: String,
    pub boot_id: String,
    pub boot_unix_seconds: u64,
    pub uptime_seconds: f64,
    pub kernel_release: String,
    pub kernel_cmdline: String,
    pub pid1: PidOne,
    pub stages: Vec<BootStage>,
    pub systemd_timing: Option<CommandEvidence>,
    pub critical_chain: Option<CommandEvidence>,
    pub current_boot_journal: Option<CommandEvidence>,
    pub kernel_log: Option<CommandEvidence>,
    pub selected_unit: Option<UnitEvidence>,
    pub limitations: Vec<String>,
    pub warnings: Vec<String>,
}

pub fn inspect() -> Result<BootReport> {
    report(None)
}

#[cfg(target_os = "linux")]
pub(crate) fn run_readonly_command(
    path: &std::path::Path,
    args: &[&str],
    timeout: std::time::Duration,
    output_limit: usize,
) -> Result<CommandEvidence> {
    native::run_command(path, args, timeout, output_limit, 32 * 1024)
}

/// Inspect current collector-visible boot evidence, optionally one service unit.
///
/// Essential procfs failures are errors; optional commands retain bounded failure
/// evidence and warnings. Cmdline/journal content is local-only, potentially sensitive.
pub fn report(unit: Option<&str>) -> Result<BootReport> {
    if let Some(unit) = unit {
        validate_unit(unit)?;
    }
    #[cfg(target_os = "linux")]
    {
        native::collect(unit)
    }
    #[cfg(not(target_os = "linux"))]
    {
        bail!("current-boot inspection requires Linux /proc; unsupported on this platform")
    }
}

fn validate_unit(unit: &str) -> Result<()> {
    if unit.len() > 256
        || unit.starts_with('-')
        || !unit.ends_with(".service")
        || unit.len() <= ".service".len()
        || !unit
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b"_.:@-\\".contains(&b))
    {
        bail!("select a service unit name of at most 256 ASCII characters, not a path or option");
    }
    Ok(())
}

#[cfg(any(target_os = "linux", test))]
fn boot_time(stat: &str) -> Result<u64> {
    stat.lines()
        .find_map(|line| line.strip_prefix("btime "))
        .context("missing /proc/stat btime")?
        .trim()
        .parse()
        .context("invalid /proc/stat btime")
}

#[cfg(any(target_os = "linux", test))]
fn validate_boot_id(text: &str) -> Result<String> {
    let id = text.trim();
    if id.len() != 36
        || !id.bytes().enumerate().all(|(i, b)| {
            if [8, 13, 18, 23].contains(&i) {
                b == b'-'
            } else {
                b.is_ascii_hexdigit()
            }
        })
    {
        bail!("invalid kernel boot ID");
    }
    Ok(id.into())
}

#[cfg(any(target_os = "linux", test))]
fn parse_properties(text: &str) -> BTreeMap<String, String> {
    text.lines()
        .filter_map(|line| line.split_once('='))
        .map(|(key, value)| (key.into(), value.into()))
        .collect()
}

#[cfg(target_os = "linux")]
mod native {
    use super::*;
    use crate::resolver::native::process_identity;
    use std::fs::{self, File};
    use std::io::{self, Read};
    use std::os::fd::AsRawFd;
    use std::os::unix::fs::MetadataExt;
    use std::os::unix::process::CommandExt;
    use std::path::Path;
    use std::process::{Child, Command, Stdio};
    use std::time::{Duration, Instant};

    const PROC_BYTES: usize = 1024 * 1024;
    const STDOUT_BYTES: usize = 32 * 1024;
    const STDERR_BYTES: usize = 4096;
    const COMMAND_TIMEOUT: Duration = Duration::from_millis(1500);

    fn read(path: &str) -> Result<String> {
        let mut bytes = Vec::new();
        File::open(path)
            .with_context(|| format!("opening {path}"))?
            .take((PROC_BYTES + 1) as u64)
            .read_to_end(&mut bytes)
            .with_context(|| format!("reading {path}"))?;
        if bytes.len() > PROC_BYTES {
            bail!("{path} exceeds boot evidence byte limit");
        }
        String::from_utf8(bytes).with_context(|| format!("{path} is not UTF-8"))
    }

    fn pid_one(warnings: &mut Vec<String>) -> Result<PidOne> {
        let mut namespace = |name| match fs::metadata(format!("/proc/1/ns/{name}")) {
            Ok(meta) => Some(ObjectIdentity {
                device: meta.dev(),
                inode: meta.ino(),
            }),
            Err(error) => {
                warnings.push(format!(
                    "namespace-visible PID1 {name} namespace unavailable: {error}"
                ));
                None
            }
        };
        let pid_namespace = namespace("pid");
        let mount_namespace = namespace("mnt");
        let executable = match fs::read_link("/proc/1/exe") {
            Ok(path) => Some(path.to_string_lossy().into_owned()),
            Err(error) => {
                warnings.push(format!(
                    "namespace-visible PID1 executable unavailable: {error}"
                ));
                None
            }
        };
        Ok(PidOne {
            process: process_identity(1)?,
            executable,
            pid_namespace,
            mount_namespace,
        })
    }

    pub(super) fn collect(unit: Option<&str>) -> Result<BootReport> {
        let boot_id = validate_boot_id(&read("/proc/sys/kernel/random/boot_id")?)?;
        let boot_unix_seconds = boot_time(&read("/proc/stat")?)?;
        let uptime_seconds: f64 = read("/proc/uptime")?
            .split_whitespace()
            .next()
            .context("missing /proc/uptime value")?
            .parse()
            .context("invalid /proc/uptime value")?;
        if !uptime_seconds.is_finite() || uptime_seconds < 0.0 {
            bail!("invalid /proc/uptime value");
        }
        let kernel_release = read("/proc/sys/kernel/osrelease")?.trim().into();
        let kernel_cmdline = read("/proc/cmdline")?.trim_end().into();
        let mut warnings = Vec::new();
        let pid1 = pid_one(&mut warnings)?;
        let systemd = pid1.process.name == "systemd";
        let efi = match fs::metadata("/sys/firmware/efi") {
            Ok(meta) if meta.is_dir() => true,
            Ok(_) => {
                warnings
                    .push("EFI sysfs interface is not a directory; firmware type unknown".into());
                false
            }
            Err(error) => {
                warnings.push(format!(
                    "EFI interface unavailable; absence does not establish BIOS firmware: {error}"
                ));
                false
            }
        };
        let (systemd_timing, critical_chain) = if systemd {
            (
                optional_command(
                    "systemd-analyze",
                    &["--system", "--no-pager", "time"],
                    &mut warnings,
                ),
                optional_command(
                    "systemd-analyze",
                    &["--system", "--no-pager", "critical-chain"],
                    &mut warnings,
                ),
            )
        } else {
            warnings.push("namespace-visible PID1 is not systemd; systemd timing, critical chain and service manager details are unavailable".into());
            (None, None)
        };
        let journal_args = [
            "--no-pager",
            "--quiet",
            "--boot",
            &boot_id,
            "--output=short-monotonic",
            "--lines=80",
        ];
        let current_boot_journal = optional_command("journalctl", &journal_args, &mut warnings);
        let kernel_args = [
            "--no-pager",
            "--quiet",
            "--boot",
            &boot_id,
            "--dmesg",
            "--output=short-monotonic",
            "--lines=80",
        ];
        let kernel_log = optional_command("journalctl", &kernel_args, &mut warnings);
        let selected_unit = unit.map(|name| {
            let mut selected = UnitEvidence {
                name: name.into(),
                properties: BTreeMap::new(),
                command: None,
                main_pid: None,
                main_process: None,
                main_process_cgroup_verified: false,
            };
            if systemd {
                selected.command = optional_command(
                    "systemctl",
                    &[
                        "--system", "--no-pager", "show",
                        "--property=Id,LoadState,ActiveState,SubState,MainPID,ControlGroup,ExecMainStartTimestampMonotonic,ActiveEnterTimestampMonotonic,FragmentPath",
                        "--", name,
                    ],
                    &mut warnings,
                );
                if let Some(command) = &selected.command
                    && command.successful
                {
                    selected.properties = parse_properties(&command.stdout);
                    link_main_process(&mut selected, &pid1, &mut warnings);
                }
            }
            selected
        });
        let observed =
            |evidence: &Option<CommandEvidence>| evidence.as_ref().is_some_and(|e| e.successful);
        let stages = vec![
            stage(
                "firmware",
                if efi {
                    "interface_visible"
                } else {
                    "unavailable"
                },
                "An EFI sysfs interface is evidence of a visible kernel interface only, not a firmware execution trace. A missing/unmounted interface does not identify firmware type.",
                if efi {
                    vec!["/sys/firmware/efi"]
                } else {
                    vec![]
                },
            ),
            stage(
                "loader",
                "unavailable",
                "GRUB/pre-kernel execution is not observable retrospectively without persisted bootloader instrumentation. Optional systemd timing may include persisted firmware/loader durations; no zero durations are invented.",
                vec![],
            ),
            stage(
                "kernel",
                "observed",
                "Kernel identity, cmdline, boot ID, btime and uptime are read from the currently visible procfs. They do not reconstruct kernel execution.",
                vec![
                    "/proc/cmdline",
                    "/proc/stat",
                    "/proc/uptime",
                    "/proc/sys/kernel/random/boot_id",
                    "/proc/sys/kernel/osrelease",
                ],
            ),
            stage(
                "initramfs",
                "unavailable",
                "No separate initramfs execution timeline is collected. Relevant persisted messages, if any, may appear in bounded current-boot logs; cmdline alone does not prove execution.",
                vec![],
            ),
            stage(
                "namespace_pid1",
                "observed",
                "This is PID1 visible in the collector's PID namespace, not necessarily machine init or the host service manager.",
                vec![
                    "/proc/1/stat",
                    "/proc/1/exe",
                    "/proc/1/ns/pid",
                    "/proc/1/ns/mnt",
                ],
            ),
            stage(
                "systemd_activation",
                if observed(&systemd_timing) || observed(&critical_chain) {
                    "observed"
                } else {
                    "unavailable"
                },
                "Optional local system manager timing/critical-chain are activation and dependency evidence, NOT total causal CPU time. They are not a complete boot trace.",
                if observed(&systemd_timing) || observed(&critical_chain) {
                    vec![
                        "systemd-analyze --system time",
                        "systemd-analyze --system critical-chain",
                    ]
                } else {
                    vec![]
                },
            ),
            stage(
                "current_boot_logs",
                if observed(&current_boot_journal) || observed(&kernel_log) {
                    "observed"
                } else {
                    "unavailable"
                },
                "At most the last 80 entries per journal query, filtered to the observed boot ID; inaccessible, missing or empty logs are explicitly unavailable. Absence of entries is not evidence that a boot stage did not run.",
                if observed(&current_boot_journal) || observed(&kernel_log) {
                    vec!["journalctl --boot <observed boot ID>"]
                } else {
                    vec![]
                },
            ),
        ];
        let after = pid_one(&mut warnings)?;
        if pid1 != after || validate_boot_id(&read("/proc/sys/kernel/random/boot_id")?)? != boot_id
        {
            bail!("boot or namespace-visible PID1 identity changed during collection; retry");
        }
        Ok(BootReport {
            schema_version: 1,
            scope: "Current collector-visible procfs/sysfs and local system manager; not proof of physical-host scope or a complete boot timeline.".into(),
            boot_id,
            boot_unix_seconds,
            uptime_seconds,
            kernel_release,
            kernel_cmdline,
            pid1,
            stages,
            systemd_timing,
            critical_chain,
            current_boot_journal,
            kernel_log,
            selected_unit,
            limitations: [
                "Read-only current-boot evidence, not GRUB stepping, a kernel debugger or historical reconstruction.",
                "Kernel cmdline and journal output can contain sensitive data. This report is for local inspection, not publication.",
                "Containers, PID/time/mount namespaces, masked procfs/sysfs and mounted journals can expose different scopes; namespace PID1 is not necessarily machine init.",
                "systemd-analyze critical-chain records activation/dependency timing, not total causal CPU time; parallel work and socket activation complicate interpretation.",
                "Commands query the collector-visible system manager/journal. A separately mounted system bus or journal can have a different scope.",
                "A service MainPID is linked only when a live local process is identity-guarded and its cgroup matches the manager's non-root ControlGroup.",
                "Evidence is bounded and collected over an interval, not atomically. Missing permissions/tools/logs are not fabricated as zero durations.",
            ].into_iter().map(String::from).collect(),
            warnings,
        })
    }

    fn stage(stage: &str, availability: &str, detail: &str, sources: Vec<&str>) -> BootStage {
        BootStage {
            stage: stage.into(),
            availability: availability.into(),
            detail: detail.into(),
            sources: sources.into_iter().map(String::from).collect(),
        }
    }

    fn link_main_process(unit: &mut UnitEvidence, pid1: &PidOne, warnings: &mut Vec<String>) {
        let Some(pid) = unit
            .properties
            .get("MainPID")
            .and_then(|v| v.parse::<u32>().ok())
        else {
            warnings.push("selected service has no valid MainPID property".into());
            return;
        };
        if pid == 0 {
            warnings.push("selected service has no running MainPID".into());
            return;
        }
        unit.main_pid = Some(pid);
        let checked = || -> Result<ProcessIdentity> {
            let before = process_identity(pid)?;
            let group = unit
                .properties
                .get("ControlGroup")
                .context("missing unit ControlGroup")?;
            if !group.starts_with('/') || group == "/" {
                bail!("unit has no specific non-root cgroup to validate MainPID scope");
            }
            let cgroups = read(&format!("/proc/{pid}/cgroup"))?;
            if !cgroups.lines().any(|line| {
                line.splitn(3, ':').nth(2).is_some_and(|path| {
                    path == group
                        || path
                            .strip_prefix(group)
                            .is_some_and(|tail| tail.starts_with('/'))
                })
            }) {
                bail!("local MainPID cgroup does not match the manager's unit ControlGroup");
            }
            let ns = fs::metadata(format!("/proc/{pid}/ns/pid"))?;
            if pid1.pid_namespace.as_ref()
                != Some(&ObjectIdentity {
                    device: ns.dev(),
                    inode: ns.ino(),
                })
            {
                bail!("local MainPID namespace does not match namespace-visible PID1");
            }
            if process_identity(pid)? != before {
                bail!("MainPID changed identity during collection");
            }
            Ok(before)
        };
        match checked() {
            Ok(process) => {
                unit.main_process = Some(process);
                unit.main_process_cgroup_verified = true;
            }
            Err(error) => warnings.push(format!(
                "selected service local MainPID link unavailable: {error:#}"
            )),
        }
    }

    fn optional_command(
        program: &str,
        args: &[&str],
        warnings: &mut Vec<String>,
    ) -> Option<CommandEvidence> {
        let path = ["/usr/bin", "/bin", "/usr/sbin", "/sbin"]
            .iter()
            .map(|dir| Path::new(dir).join(program))
            .find(|path| path.is_file());
        let Some(path) = path else {
            warnings.push(format!(
                "{program} unavailable: optional installed command not found in fixed system paths"
            ));
            return None;
        };
        match run_command(&path, args, COMMAND_TIMEOUT, STDOUT_BYTES, STDERR_BYTES) {
            Ok(mut evidence) => {
                if evidence.stdout.trim().is_empty() {
                    evidence.successful = false;
                }
                if !evidence.successful {
                    warnings.push(format!(
                        "{program} evidence unavailable/incomplete: exit={:?}, timeout={}, truncated={}, empty_stdout={}; see bounded stderr",
                        evidence.exit_code, evidence.timed_out, evidence.output_truncated, evidence.stdout.trim().is_empty()
                    ));
                }
                Some(evidence)
            }
            Err(error) => {
                warnings.push(format!("{program} unavailable: {error:#}"));
                None
            }
        }
    }

    struct OwnedCommand(Child);

    impl Drop for OwnedCommand {
        fn drop(&mut self) {
            // Every child owns its own process group; clean up descendants holding pipe ends too.
            unsafe {
                libc::kill(-(self.0.id() as i32), libc::SIGKILL);
            }
            let _ = self.0.wait();
        }
    }

    fn nonblocking(file: &impl AsRawFd) -> Result<()> {
        let fd = file.as_raw_fd();
        // Only change our own pipe endpoint's status flags.
        let flags = unsafe { libc::fcntl(fd, libc::F_GETFL) };
        if flags < 0 || unsafe { libc::fcntl(fd, libc::F_SETFL, flags | libc::O_NONBLOCK) } < 0 {
            return Err(io::Error::last_os_error())
                .context("setting optional command pipe nonblocking");
        }
        Ok(())
    }

    fn exited(child: &Child) -> Result<Option<(Option<i32>, bool)>> {
        let mut info: libc::siginfo_t = unsafe { std::mem::zeroed() };
        // Keep the leader unreaped until group cleanup, so its PGID cannot be reused.
        if unsafe {
            libc::waitid(
                libc::P_PID,
                child.id(),
                &mut info,
                libc::WEXITED | libc::WNOHANG | libc::WNOWAIT,
            )
        } < 0
        {
            return Err(io::Error::last_os_error()).context("checking optional command status");
        }
        if unsafe { info.si_pid() } == 0 {
            return Ok(None);
        }
        let code = (info.si_code == libc::CLD_EXITED).then(|| unsafe { info.si_status() });
        Ok(Some((code, code == Some(0))))
    }

    fn drain(pipe: &mut impl Read, bytes: &mut Vec<u8>, limit: usize) -> Result<(bool, bool)> {
        let mut block = [0; 4096];
        loop {
            let length = block.len().min(limit + 1 - bytes.len());
            match pipe.read(&mut block[..length]) {
                Ok(0) => return Ok((true, false)),
                Ok(n) => {
                    bytes.extend_from_slice(&block[..n]);
                    if bytes.len() > limit {
                        bytes.truncate(limit);
                        return Ok((false, true));
                    }
                }
                Err(error) if error.kind() == io::ErrorKind::WouldBlock => {
                    return Ok((false, false));
                }
                Err(error) if error.kind() == io::ErrorKind::Interrupted => {}
                Err(error) => return Err(error).context("reading optional command evidence"),
            }
        }
    }

    pub(super) fn run_command(
        path: &Path,
        args: &[&str],
        timeout: Duration,
        out_limit: usize,
        err_limit: usize,
    ) -> Result<CommandEvidence> {
        let started = Instant::now();
        let child = Command::new(path)
            .args(args)
            .env_clear()
            .env("PATH", "/usr/bin:/bin:/usr/sbin:/sbin")
            .env("LC_ALL", "C")
            .env("SYSTEMD_PAGER", "")
            .env("SYSTEMD_COLORS", "0")
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .process_group(0)
            .spawn()
            .with_context(|| format!("starting optional {}", path.display()))?;
        let mut owned = OwnedCommand(child);
        let mut stdout = owned.0.stdout.take().context("missing command stdout")?;
        let mut stderr = owned.0.stderr.take().context("missing command stderr")?;
        nonblocking(&stdout)?;
        nonblocking(&stderr)?;
        let mut out = Vec::new();
        let mut err = Vec::new();
        let mut status = None;
        let mut timed_out = false;
        let mut output_truncated = false;
        loop {
            let (out_eof, out_full) = drain(&mut stdout, &mut out, out_limit)?;
            let (err_eof, err_full) = drain(&mut stderr, &mut err, err_limit)?;
            if out_full || err_full {
                output_truncated = true;
                break;
            }
            if status.is_none() {
                status = exited(&owned.0)?;
            }
            if status.is_some() && out_eof && err_eof {
                break;
            }
            if started.elapsed() >= timeout {
                timed_out = true;
                break;
            }
            std::thread::sleep(Duration::from_millis(5));
        }
        Ok(CommandEvidence {
            program: path.display().to_string(),
            args: args.iter().map(|arg| (*arg).into()).collect(),
            stdout: String::from_utf8_lossy(&out).into_owned(),
            stderr: String::from_utf8_lossy(&err).into_owned(),
            exit_code: status.and_then(|s| s.0),
            timed_out,
            output_truncated,
            successful: status.is_some_and(|s| s.1) && !timed_out && !output_truncated,
        })
    }

    #[cfg(test)]
    mod tests {
        use super::*;

        #[test]
        fn live_boot_has_native_evidence_and_honest_namespace_scope() {
            let current = inspect().unwrap();
            assert_eq!(current.pid1.process.pid, 1);
            assert!(current.boot_unix_seconds > 0);
            assert!(current.uptime_seconds >= 0.0);
            assert_eq!(current.boot_id.len(), 36);
            assert_eq!(
                current
                    .stages
                    .iter()
                    .find(|s| s.stage == "loader")
                    .unwrap()
                    .availability,
                "unavailable"
            );
            if current.pid1.process.name != "systemd" {
                assert!(current.systemd_timing.is_none());
                assert!(current.critical_chain.is_none());
                assert!(!current.warnings.is_empty());
                let selected = report(Some("synthetic-nonexistent.service")).unwrap();
                assert!(selected.selected_unit.unwrap().main_process.is_none());
            }
        }

        #[test]
        fn optional_command_runtime_and_both_output_streams_are_bounded() {
            let result = run_command(
                Path::new("/bin/echo"),
                &["owned-fixture"],
                Duration::from_secs(1),
                128,
                128,
            )
            .unwrap();
            assert!(result.successful);
            assert_eq!(result.exit_code, Some(0));
            assert_eq!(result.stdout, "owned-fixture\n");
            let result = run_command(
                Path::new("/bin/sleep"),
                &["5"],
                Duration::from_millis(50),
                128,
                128,
            )
            .unwrap();
            assert!(result.timed_out && !result.successful);
            let result = run_command(
                Path::new("/usr/bin/yes"),
                &[],
                Duration::from_secs(1),
                128,
                128,
            )
            .unwrap();
            assert!(result.output_truncated && !result.successful);
            assert!(result.stdout.len() <= 128);
            let result = run_command(
                Path::new("/bin/ls"),
                &["/linuxscope-no-such-fixture"],
                Duration::from_secs(1),
                128,
                16,
            )
            .unwrap();
            assert!(result.output_truncated && !result.successful);
            assert!(result.stderr.len() <= 16);
            assert!(
                run_command(
                    Path::new("/linuxscope-no-command"),
                    &[],
                    Duration::from_secs(1),
                    128,
                    128
                )
                .is_err()
            );
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parse_current_boot_sources_without_fabricated_defaults() {
        assert_eq!(
            boot_time("cpu 1 2\nbtime 1700000000\n").unwrap(),
            1700000000
        );
        assert!(boot_time("cpu 1 2").is_err());
        assert!(boot_time("btime nope").is_err());
        assert_eq!(
            validate_boot_id("00000000-0000-0000-0000-000000000001\n")
                .unwrap()
                .len(),
            36
        );
        assert!(validate_boot_id("--all").is_err());
        let properties = parse_properties("MainPID=42\nActiveState=active\nName=a=b\n");
        assert_eq!(properties["MainPID"], "42");
        assert_eq!(properties["Name"], "a=b");
    }

    #[test]
    fn service_selection_rejects_options_paths_and_shell_input() {
        for invalid in [
            "--help",
            "../a.service",
            "a.service;id",
            "a\nb.service",
            ".service",
            "a.socket",
        ] {
            assert!(validate_unit(invalid).is_err());
        }
        for valid in ["sshd.service", "worker@instance.service", "a-b_1.service"] {
            validate_unit(valid).unwrap();
        }
    }

    #[cfg(not(target_os = "linux"))]
    #[test]
    fn non_linux_is_explicitly_unsupported() {
        assert!(
            inspect()
                .unwrap_err()
                .to_string()
                .contains("requires Linux")
        );
    }
}
