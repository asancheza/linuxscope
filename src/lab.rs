use anyhow::{Context, Result, bail};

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
    fn lab_runs_and_bounds_hold_time() {
        super::run(0).unwrap();
        assert!(super::run(301).is_err());
    }
}
