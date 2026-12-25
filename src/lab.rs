use anyhow::{Context, Result, bail};

mod evaluation;

const CONTAINER_SCRIPT: &str = include_str!("../scripts/container-lab.py");
const PREPARED_IMAGE: &str = "linuxscope-labs:python3.12-v1";
const IMAGE_RECIPE: &str = include_str!("../scripts/lab-image/Dockerfile");
const FAMILIES: &[&str] = &["fd-exhaustion", "zombies", "deleted-open", "cpu-throttling"];

#[cfg(unix)]
static LAB_INTERRUPTED: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

#[cfg(unix)]
extern "C" fn interrupt_lab(_: libc::c_int) {
    LAB_INTERRUPTED.store(true, std::sync::atomic::Ordering::Relaxed);
}

#[cfg(unix)]
struct LabSignals {
    int: libc::sighandler_t,
    term: libc::sighandler_t,
}

#[cfg(unix)]
impl LabSignals {
    fn install() -> Result<Self> {
        LAB_INTERRUPTED.store(false, std::sync::atomic::Ordering::Relaxed);
        let handler = interrupt_lab as *const () as libc::sighandler_t;
        let int = unsafe { libc::signal(libc::SIGINT, handler) };
        if int == libc::SIG_ERR {
            return Err(std::io::Error::last_os_error())
                .context("installing lab interrupt handler");
        }
        let term = unsafe { libc::signal(libc::SIGTERM, handler) };
        if term == libc::SIG_ERR {
            let error = std::io::Error::last_os_error();
            unsafe {
                libc::signal(libc::SIGINT, int);
            }
            return Err(error).context("installing lab termination handler");
        }
        Ok(Self { int, term })
    }
}

#[cfg(unix)]
impl Drop for LabSignals {
    fn drop(&mut self) {
        unsafe {
            libc::signal(libc::SIGINT, self.int);
            libc::signal(libc::SIGTERM, self.term);
        }
    }
}

/// Explicit CLI-only workloads; never register this function with the read-only HTTP API.
pub fn run_container(family: &str, hold_seconds: u64, allow_container: bool) -> Result<()> {
    use std::io::Read;
    use std::process::{Command, Stdio};
    use std::time::{Duration, Instant};

    anyhow::ensure!(
        allow_container,
        "container labs require explicit --allow-container; nothing was started"
    );
    anyhow::ensure!(
        FAMILIES.contains(&family),
        "unsupported container lab: {family}"
    );
    anyhow::ensure!(
        hold_seconds <= 20,
        "--hold must be between 0 and 20 seconds"
    );
    let engine = docker_output(&["info", "--format", "{{.OSType}}"])?;
    anyhow::ensure!(
        engine.trim() == "linux",
        "container labs require a Linux Docker engine"
    );
    let image = match std::env::var("LINUXSCOPE_LAB_IMAGE") {
        Ok(image) => image,
        Err(std::env::VarError::NotPresent) => PREPARED_IMAGE.into(),
        Err(error) => return Err(error).context("invalid LINUXSCOPE_LAB_IMAGE"),
    };
    anyhow::ensure!(
        !image.is_empty() && !image.starts_with('-') && !image.chars().any(char::is_whitespace),
        "LINUXSCOPE_LAB_IMAGE must name one trusted local image"
    );
    let metadata = docker_output(&["image", "inspect", &image, "--format", "{{json .}}"])
        .with_context(|| format!("required local image {image} is missing; no image was pulled. From the checkout, explicitly run: node scripts/prepare-lab-image.mjs --allow-build (add --allow-pull only to fetch its locked base). LINUXSCOPE_LAB_IMAGE is a trusted-local-image override, not an image attestation"))?;
    let metadata: serde_json::Value =
        serde_json::from_str(metadata.trim()).context("reading local image metadata")?;
    let image_id = metadata["Id"]
        .as_str()
        .context("missing immutable local image ID")?;
    anyhow::ensure!(metadata["Os"] == "linux", "lab image must target Linux");
    let volumes = &metadata["Config"]["Volumes"];
    anyhow::ensure!(
        volumes.is_null()
            || volumes
                .as_object()
                .is_some_and(|entries| entries.is_empty()),
        "lab images must not declare volumes; no host or persistent volume mounts are allowed"
    );
    if image == PREPARED_IMAGE {
        let base = IMAGE_RECIPE
            .lines()
            .next()
            .and_then(|line| line.strip_prefix("FROM "))
            .context("missing digest-locked lab base")?;
        let parent = docker_output(&["image", "inspect", base, "--format", "{{json .}}"]).context(
            "locked lab base is unavailable locally; rerun explicit preparation, never auto-pull",
        )?;
        let parent: serde_json::Value = serde_json::from_str(&parent)?;
        anyhow::ensure!(
            metadata["Config"]["Labels"]["org.linuxscope.lab.base"] == base
                && metadata["Config"]["Labels"]["org.linuxscope.lab.schema"] == "1"
                && metadata["RootFS"]["Layers"] == parent["RootFS"]["Layers"],
            "prepared image disagrees with locked base layers/recipe; rerun explicit preparation"
        );
        let mut expected = parent["Config"]["Env"]
            .as_array()
            .context("missing locked base environment")?
            .clone();
        for setting in ["PYTHONDONTWRITEBYTECODE=1", "PYTHONUNBUFFERED=1"] {
            expected.retain(|entry| {
                entry
                    .as_str()
                    .is_none_or(|value| value.split('=').next() != setting.split('=').next())
            });
            expected.push(serde_json::json!(setting));
        }
        let actual = metadata["Config"]["Env"]
            .as_array()
            .context("missing prepared environment")?;
        anyhow::ensure!(
            actual.len() == expected.len() && expected.iter().all(|entry| actual.contains(entry)),
            "prepared image environment disagrees with the locked recipe"
        );
    }
    #[cfg(unix)]
    let _signals = LabSignals::install()?;
    let cid_dir = tempfile::tempdir().context("creating private container-ID directory")?;
    let cid_file = cid_dir.path().join("container.cid");
    let mut command = Command::new("docker");
    command.arg("run").arg("--cidfile").arg(&cid_file).args([
        "--pull",
        "never",
        "--rm",
        "--init",
        "--network",
        "none",
        "--user",
        "65534:65534",
        "--cap-drop",
        "ALL",
        "--security-opt",
        "no-new-privileges",
        "--read-only",
        "--tmpfs",
        "/tmp:rw,noexec,nosuid,size=8m",
        "--memory",
        "64m",
        "--memory-swap",
        "64m",
        "--cpus",
        "0.25",
        "--pids-limit",
        "32",
        "--ulimit",
        "nofile=64:64",
        "--label",
        "org.linuxscope.disposable-lab=true",
        "--entrypoint",
        "python3",
        image_id,
        "-u",
        "-c",
        CONTAINER_SCRIPT,
        family,
        &hold_seconds.to_string(),
    ]);
    println!("Native disposable Linux lab: {family}.");
    println!("No host mounts, network, root, capabilities or arbitrary workload commands.");
    println!("Local image {image} resolved to {image_id}; no build or pull on lab start.");
    println!(
        "Evaluation requires inspected isolation, ordered failure/recovery evidence, and exact-ID removal; exit 0 alone is insufficient."
    );
    println!(
        "Container PIDs printed below are namespace-local. docker top PIDs belong to the Linux engine, not necessarily your desktop host."
    );
    // A single run lets Docker own startup cleanup; no separate unstarted-container phase.
    let mut child = command
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::inherit())
        .spawn()
        .context("starting disposable lab container")?;
    let mut pipe = child
        .stdout
        .take()
        .context("missing container evidence stream")?;
    let (sender, receiver) = std::sync::mpsc::sync_channel(8);
    // Bounded in-memory backpressure: hostile output cannot fill a host capture file.
    let reader_thread = std::thread::spawn(move || {
        let mut chunk = [0u8; 8192];
        loop {
            match pipe.read(&mut chunk) {
                Ok(0) => return,
                Ok(length) => {
                    if sender.send(Ok(chunk[..length].to_vec())).is_err() {
                        return;
                    }
                }
                Err(error) => {
                    let _ = sender.send(Err(error));
                    return;
                }
            }
        }
    });
    let mut cleanup = ContainerCleanup {
        id: None,
        removed: false,
    };
    #[cfg(unix)]
    let mut forwarded_interrupt = false;
    let deadline = Instant::now() + Duration::from_secs(hold_seconds + 25);
    let mut evidence = Vec::new();
    let mut safety = None;
    let result = loop {
        if cleanup.id.is_none() {
            match std::fs::read_to_string(&cid_file) {
                Ok(id) => {
                    let id = id.trim().to_owned();
                    if !id.is_empty() {
                        anyhow::ensure!(
                            id.len() == 64 && id.bytes().all(|byte| byte.is_ascii_hexdigit()),
                            "Docker returned an invalid container ID"
                        );
                        println!("Only container {id} is owned by this invocation.");
                        println!("During the hold: docker top {id} -eo pid,ppid,stat,comm");
                        println!(
                            "Read container-local evidence: docker exec {id} cat /proc/PID/status (replace PID with the workload PID emitted by this lab, not host PID 1)"
                        );
                        cleanup.id = Some(id);
                    }
                }
                Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
                Err(error) => return Err(error).context("reading owned container ID"),
            }
        }
        if safety.is_none()
            && let Some(id) = &cleanup.id
        {
            safety = Some(
                docker_output(&["inspect", id, "--format", "{{json .}}"])
                    .and_then(|text| {
                        serde_json::from_str(&text).context("reading actual container settings")
                    })
                    .and_then(|config| evaluation::safety(&config, image_id)),
            );
        }
        if let Err(error) = receiver
            .try_iter()
            .try_for_each(|chunk| forward_evidence(chunk, &mut evidence))
        {
            let _ = child.kill();
            let _ = child.wait();
            break Err(error);
        }
        #[cfg(unix)]
        if LAB_INTERRUPTED.load(std::sync::atomic::Ordering::Relaxed) && !forwarded_interrupt {
            // Docker forwards termination to its own workload and removes startup failures.
            let sent = unsafe { libc::kill(child.id() as libc::pid_t, libc::SIGTERM) };
            if sent != 0 {
                let error = std::io::Error::last_os_error();
                if error.raw_os_error() != Some(libc::ESRCH) {
                    return Err(error).context("forwarding lab interruption to Docker");
                }
            }
            forwarded_interrupt = true;
        }
        if let Some(status) = child.try_wait().context("waiting for lab container")? {
            if let Err(error) = receiver
                .iter()
                .try_for_each(|chunk| forward_evidence(chunk, &mut evidence))
            {
                break Err(error);
            }
            break if status.success() {
                Ok(())
            } else {
                Err(anyhow::anyhow!(
                    "container lab failed ({status}); inspect its explicit failure output"
                ))
            };
        }
        if Instant::now() >= deadline {
            let _ = child.kill();
            let _ = child.wait();
            break Err(anyhow::anyhow!(
                "container lab exceeded its bounded lifetime"
            ));
        }
        std::thread::sleep(Duration::from_millis(50));
    };
    drop(receiver);
    reader_thread
        .join()
        .map_err(|_| anyhow::anyhow!("container evidence reader failed"))?;
    cleanup.remove()?;
    #[cfg(unix)]
    anyhow::ensure!(
        !forwarded_interrupt,
        "container lab interrupted; owned container cleanup completed"
    );
    result?;
    safety.context("evaluation cannot pass without inspecting the exact owned container")??;
    anyhow::ensure!(
        cleanup.id.is_some() && cleanup.removed,
        "evaluation requires exact-ID removal"
    );
    let report = evaluation::evidence(
        family,
        hold_seconds,
        std::str::from_utf8(&evidence).context("lab evidence is not UTF-8")?,
    )
    .context("lab result evaluation failed; exit 0 is not sufficient")?;
    println!("{report}");
    println!("Disposable container removed; no host failure was injected.");
    Ok(())
}

fn forward_evidence(chunk: std::io::Result<Vec<u8>>, capture: &mut Vec<u8>) -> Result<()> {
    use std::io::Write;
    let chunk = chunk.context("reading container evidence")?;
    anyhow::ensure!(
        capture.len() + chunk.len() <= 262144,
        "lab evidence exceeded the 256 KiB limit"
    );
    std::io::stdout().write_all(&chunk)?;
    capture.extend(chunk);
    Ok(())
}

fn docker_output(args: &[&str]) -> Result<String> {
    use std::io::{Read, Seek};
    use std::process::{Command, Stdio};
    use std::time::{Duration, Instant};
    // Files avoid pipe backpressure while allowing a bounded Docker-client wait.
    let mut stdout = tempfile::tempfile()?;
    let mut stderr = tempfile::tempfile()?;
    let mut child = Command::new("docker")
        .args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::from(stdout.try_clone()?))
        .stderr(Stdio::from(stderr.try_clone()?))
        .spawn()
        .context("Docker CLI is missing or could not start; install/configure it explicitly")?;
    let deadline = Instant::now() + Duration::from_secs(15);
    let status = loop {
        if let Some(status) = child.try_wait()? {
            break status;
        }
        if Instant::now() >= deadline {
            let _ = child.kill();
            let _ = child.wait();
            bail!("Docker command timed out; engine unavailable or unresponsive");
        }
        std::thread::sleep(Duration::from_millis(50));
    };
    stdout.rewind()?;
    stderr.rewind()?;
    let mut output = String::new();
    let mut errors = String::new();
    stdout.read_to_string(&mut output)?;
    stderr.read_to_string(&mut errors)?;
    anyhow::ensure!(status.success(), "Docker command failed: {}", errors.trim());
    Ok(output)
}

struct ContainerCleanup {
    id: Option<String>,
    removed: bool,
}

impl ContainerCleanup {
    fn remove(&mut self) -> Result<()> {
        let Some(id) = &self.id else {
            return Ok(());
        };
        // --rm may already have removed our exact container after normal completion.
        if let Err(error) = docker_output(&["rm", "--force", id])
            && !error
                .to_string()
                .to_lowercase()
                .contains("no such container")
        {
            return Err(error).context(format!("cleanup failed for owned container {id}"));
        }
        match docker_output(&["inspect", id]) {
            Err(error) if error.to_string().to_lowercase().contains("no such object") => {
                self.removed = true;
                Ok(())
            }
            Err(error) => {
                Err(error).context(format!("cannot verify removal of owned container {id}"))
            }
            Ok(_) => bail!("owned container {id} still exists after cleanup"),
        }
    }
}

impl Drop for ContainerCleanup {
    fn drop(&mut self) {
        if !self.removed
            && let Err(error) = self.remove()
        {
            eprintln!("LinuxScope container cleanup error: {error:#}");
        }
    }
}

pub fn run(hold_seconds: u64) -> Result<()> {
    #[cfg(unix)]
    {
        unix_lab(hold_seconds)
    }
    #[cfg(not(unix))]
    {
        let _ = hold_seconds;
        bail!("the FD lab requires a Unix system")
    }
}

#[cfg(unix)]
fn unix_lab(hold_seconds: u64) -> Result<()> {
    use std::fs::{File, OpenOptions};
    use std::io::{Read, Seek, Write};
    use std::os::fd::AsRawFd;
    if hold_seconds > 300 {
        bail!("--hold must be between 0 and 300 seconds")
    }
    let dir = tempfile::tempdir().context("creating isolated lab directory")?;
    let path = dir.path().join("fd-relations.txt");
    let mut original = OpenOptions::new()
        .read(true)
        .write(true)
        .create_new(true)
        .open(&path)?;
    original.write_all(b"ABCDEFGHIJ")?;
    original.rewind()?;
    let mut duplicate = original.try_clone()?;
    let mut independent = File::open(&path)?;
    println!("LinuxScope FD lab | real Unix operations, no simulated monitoring");
    println!(
        "PID {} | temporary file {}",
        std::process::id(),
        path.display()
    );
    println!(
        "open -> FD {}; dup -> FD {}; second open -> FD {}",
        original.as_raw_fd(),
        duplicate.as_raw_fd(),
        independent.as_raw_fd()
    );
    let mut byte = [0u8; 1];
    original.read_exact(&mut byte)?;
    duplicate.read_exact(&mut byte)?;
    anyhow::ensure!(byte == *b"B", "dup did not share the expected offset");
    independent.read_exact(&mut byte)?;
    anyhow::ensure!(
        byte == *b"A",
        "independent open did not have its own offset"
    );
    println!("read(original) = A; read(dup) = B; read(second open) = A");
    println!(
        "Offsets: original={}, dup={}, second open={}",
        original.stream_position()?,
        duplicate.stream_position()?,
        independent.stream_position()?
    );
    #[cfg(target_os = "linux")]
    demonstrate_fork(original.as_raw_fd())?;
    #[cfg(not(target_os = "linux"))]
    println!("fork demonstration skipped: use Linux for the complete lab and /proc inspection.");
    std::fs::remove_file(&path)?;
    original.rewind()?;
    let mut contents = String::new();
    original.read_to_string(&mut contents)?;
    anyhow::ensure!(contents == "ABCDEFGHIJ", "unlinked file was not readable");
    println!(
        "unlink -> path exists: {}; still readable via FD: {contents}",
        path.exists()
    );
    if hold_seconds > 0 {
        println!("Holding descriptors for {hold_seconds}s. In another terminal:");
        println!("  linuxscope fd {}", std::process::id());
        println!("  linuxscope graph --pid {}", std::process::id());
        println!("  lsof -p {}", std::process::id());
        std::thread::sleep(std::time::Duration::from_secs(hold_seconds));
    }
    drop((original, duplicate, independent));
    println!("Closed all three FDs; temporary directory cleaned on normal exit.");
    Ok(())
}

#[cfg(target_os = "linux")]
fn demonstrate_fork(fd: std::os::fd::RawFd) -> Result<()> {
    // The child uses only async-signal-safe syscalls, even if a test harness has threads.
    let child = unsafe { libc::fork() };
    if child < 0 {
        return Err(std::io::Error::last_os_error()).context("fork");
    }
    if child == 0 {
        unsafe {
            let offset = libc::lseek(fd, 7, libc::SEEK_SET);
            libc::_exit(if offset == 7 { 0 } else { 1 });
        }
    }
    let mut status = 0;
    loop {
        let result = unsafe { libc::waitpid(child, &mut status, 0) };
        if result >= 0 {
            break;
        }
        let error = std::io::Error::last_os_error();
        if error.kind() != std::io::ErrorKind::Interrupted {
            return Err(error).context("waitpid");
        }
    }
    anyhow::ensure!(
        libc::WIFEXITED(status) && libc::WEXITSTATUS(status) == 0,
        "lab child failed"
    );
    let offset = unsafe { libc::lseek(fd, 0, libc::SEEK_CUR) };
    anyhow::ensure!(offset == 7, "fork did not share the expected offset");
    println!("fork -> child moved inherited FD offset to 7; parent observes {offset}.");
    Ok(())
}

#[cfg(test)]
mod tests {
    #[test]
    fn container_labs_reject_unsafe_or_invalid_requests_before_docker() {
        assert!(super::run_container("fd-exhaustion", 0, false).is_err());
        assert!(super::run_container("arbitrary-program", 0, true).is_err());
        assert!(super::run_container("fd-exhaustion", 21, true).is_err());
    }

    #[test]
    fn lab_runs_and_bounds_hold_time() {
        super::run(0).unwrap();
        assert!(super::run(301).is_err());
    }
}
