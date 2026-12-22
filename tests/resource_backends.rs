#![cfg(target_os = "linux")]

use linuxscope::{memory, storage};
use std::{
    fs,
    io::{Read, Write},
    path::Path,
    time::Duration,
};

#[test]
fn owned_process_memory_and_io_have_real_guarded_kernel_evidence() {
    let temp = tempfile::tempdir().unwrap();
    let path = temp.path().join("owned-io");
    let mut file = fs::File::create(&path).unwrap();
    let worker = std::thread::spawn(move || {
        std::thread::sleep(Duration::from_millis(50));
        let mut pages = vec![0u8; 8 * 1024 * 1024];
        for i in (0..pages.len()).step_by(4096) {
            pages[i] = 1;
        }
        file.write_all(&pages[..512 * 1024]).unwrap();
        file.sync_all().unwrap();
        std::hint::black_box(pages);
    });
    let io = storage::sample_process_io(std::process::id(), Duration::from_millis(300)).unwrap();
    worker.join().unwrap();
    assert!(io.warnings.is_empty(), "{:?}", io.warnings);
    assert!(
        io.counters.as_ref().unwrap()["wchar"]
            .parse::<u64>()
            .unwrap()
            >= 512 * 1024
    );
    assert!(io.per_second.as_ref().unwrap()["wchar"].unwrap() > 0.0);
    assert!(io.per_second.as_ref().unwrap()["write_bytes"].is_some());

    let worker = std::thread::spawn(|| {
        std::thread::sleep(Duration::from_millis(50));
        let mut pages = vec![0u8; 16 * 1024 * 1024];
        for i in (0..pages.len()).step_by(4096) {
            pages[i] = 7;
        }
        std::hint::black_box(pages);
    });
    let memory = memory::sample(Some(std::process::id()), Duration::from_millis(300)).unwrap();
    worker.join().unwrap();
    assert_eq!(memory.pid, Some(std::process::id()));
    assert!(memory.process_start_ticks.is_some());
    assert!(
        memory
            .fault_rates
            .as_ref()
            .unwrap()
            .minor_per_second
            .unwrap()
            > 0.0
    );
    assert!(memory.rollup_bytes.as_ref().unwrap().contains_key("Pss"));
    assert!(!memory.regions.as_ref().unwrap().regions.is_empty());
    assert!(
        memory
            .regions
            .as_ref()
            .unwrap()
            .regions
            .iter()
            .any(|r| r.bytes.contains_key("Rss"))
    );
    assert!(memory.pressure.is_some(), "{:?}", memory.warnings);
    if let Some(cgroup) = &memory.cgroup {
        assert_eq!(cgroup.version, "v2");
        assert!(
            cgroup.bytes.contains_key("memory.current"),
            "{:?}",
            cgroup.warnings
        );
        assert!(
            cgroup.bytes.contains_key("memory.max"),
            "{:?}",
            cgroup.warnings
        );
        assert!(cgroup.events.is_some(), "{:?}", cgroup.warnings);
    } else {
        assert!(
            memory
                .warnings
                .iter()
                .any(|warning| warning.contains("cgroup memory unavailable"))
        );
    }
    if let Ok(expected) = std::env::var("LINUXSCOPE_EXPECT_MEMORY_MAX") {
        assert_eq!(
            memory.cgroup.as_ref().unwrap().bytes["memory.max"],
            expected
        );
    }
    let mut read_back = Vec::new();
    fs::File::open(&path)
        .unwrap()
        .read_to_end(&mut read_back)
        .unwrap();
    assert_eq!(read_back.len(), 512 * 1024);
    eprintln!(
        "owned PID {}: start={}, faults/s={:?}, write bytes/s={:?}, regions={}, cgroup={:?}, warnings={:?}",
        std::process::id(),
        memory.process_start_ticks.as_ref().unwrap(),
        memory.fault_rates.as_ref().unwrap().minor_per_second,
        io.per_second.as_ref().unwrap()["write_bytes"],
        memory.regions.as_ref().unwrap().regions.len(),
        memory.cgroup.as_ref().map(|c| (&c.resolved_path, &c.bytes)),
        memory.warnings
    );
}

#[test]
fn explorer_metadata_does_not_open_fifo_or_require_file_read_permission() {
    use std::{
        ffi::CString,
        os::unix::{ffi::OsStrExt, fs::PermissionsExt},
    };
    let temp = tempfile::tempdir().unwrap();
    let fifo = CString::new(temp.path().join("fifo").as_os_str().as_bytes()).unwrap();
    assert_eq!(unsafe { libc::mkfifo(fifo.as_ptr(), 0o600) }, 0);
    let file = temp.path().join("unreadable");
    fs::write(&file, b"private").unwrap();
    fs::set_permissions(&file, fs::Permissions::from_mode(0o0)).unwrap();
    let explorer = storage::FilesystemExplorer::new(temp.path()).unwrap();
    assert_eq!(
        explorer.metadata(Path::new("fifo")).unwrap().kind,
        "special"
    );
    assert_eq!(
        explorer
            .metadata(Path::new("unreadable"))
            .unwrap()
            .apparent_bytes,
        "7"
    );
    assert!(!explorer.list(Path::new(""), 10).unwrap().partial);
}

#[test]
fn non_dumpable_owned_child_io_is_unavailable_not_zero() {
    if unsafe { libc::geteuid() } == 0 {
        return;
    }
    let temp = tempfile::tempdir().unwrap();
    let ready = temp.path().join("ready");
    let mut child = std::process::Command::new(std::env::current_exe().unwrap())
        .args(["--exact", "owned_io_permission_fixture"])
        .env("LINUXSCOPE_IO_PERMISSION_FIXTURE", &ready)
        .stdout(std::process::Stdio::null())
        .spawn()
        .unwrap();
    let at = std::time::Instant::now();
    while !ready.exists() && at.elapsed() < Duration::from_secs(2) {
        std::thread::sleep(Duration::from_millis(5));
    }
    let result = if ready.exists() {
        storage::sample_process_io(child.id(), Duration::from_millis(50))
    } else {
        Err(anyhow::anyhow!("owned child did not become ready"))
    };
    let _ = child.kill();
    child.wait().unwrap();
    let report = result.unwrap();
    assert!(report.counters.is_none());
    assert!(report.per_second.is_none());
    assert!(
        report
            .warnings
            .iter()
            .any(|w| w.contains("Permission denied"))
    );
}

#[test]
fn owned_io_permission_fixture() {
    let Some(ready) = std::env::var_os("LINUXSCOPE_IO_PERMISSION_FIXTURE") else {
        return;
    };
    assert_eq!(unsafe { libc::prctl(libc::PR_SET_DUMPABLE, 0) }, 0);
    fs::write(ready, b"ready").unwrap();
    std::thread::sleep(Duration::from_secs(3));
}
