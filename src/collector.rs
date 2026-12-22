use crate::model::*;
use anyhow::{Context, Result, bail};
use std::collections::BTreeMap;
use std::fs;
use std::io;
use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};

pub fn snapshot(pid: Option<u32>) -> Result<Snapshot> {
    if !cfg!(target_os = "linux") {
        bail!(
            "Live inspection requires Linux /proc. On macOS use a Linux VM, or run `linuxscope explain fd` / `linuxscope lab run fd-relations`."
        );
    }
    collect(Path::new("/proc"), pid, page_size()?)
}

pub fn process(pid: u32) -> Result<Process> {
    if !cfg!(target_os = "linux") {
        bail!("process inspection requires Linux /proc");
    }
    parse_stat(
        pid,
        &read(Path::new("/proc").join(pid.to_string()).join("stat"))?,
        page_size()?,
    )
}

fn page_size() -> Result<u64> {
    #[cfg(unix)]
    {
        // sysconf has no pointer arguments and does not mutate process state.
        let value = unsafe { libc::sysconf(libc::_SC_PAGESIZE) };
        if value <= 0 {
            bail!("cannot determine system page size");
        }
        Ok(value as u64)
    }
    #[cfg(not(unix))]
    bail!("Linux inspection is not supported on this platform")
}

fn read(path: impl AsRef<Path>) -> Result<String> {
    let path = path.as_ref();
    fs::read_to_string(path).with_context(|| format!("reading {}", path.display()))
}

fn gone(error: &io::Error) -> bool {
    error.kind() == io::ErrorKind::NotFound || error.raw_os_error() == Some(libc::ESRCH)
}

fn collect(root: &Path, pid: Option<u32>, page_size: u64) -> Result<Snapshot> {
    let mem = read(root.join("meminfo"))?;
    let mem_bytes = |key: &str| -> Result<u64> {
        let value = mem
            .lines()
            .find_map(|line| line.strip_prefix(key))
            .with_context(|| format!("missing {key} in meminfo"))?;
        let kib: u64 = value
            .split_whitespace()
            .next()
            .context("missing memory value")?
            .parse()?;
        kib.checked_mul(1024).context("memory size overflow")
    };
    let load: Vec<f64> = read(root.join("loadavg"))?
        .split_whitespace()
        .take(3)
        .map(str::parse)
        .collect::<std::result::Result<_, _>>()?;
    let load_average: [f64; 3] = load
        .try_into()
        .map_err(|_| anyhow::anyhow!("invalid loadavg"))?;
    let system = System {
        hostname: read(root.join("sys/kernel/hostname"))?.trim().into(),
        kernel: read(root.join("sys/kernel/osrelease"))?.trim().into(),
        uptime_seconds: read(root.join("uptime"))?
            .split_whitespace()
            .next()
            .context("missing uptime")?
            .parse()?,
        load_average,
        memory_total_bytes: mem_bytes("MemTotal:")?,
        memory_available_bytes: mem_bytes("MemAvailable:")?,
    };
    let mut warnings = Vec::new();
    let mut processes = Vec::new();
    for entry in fs::read_dir(root).context("listing /proc")? {
        let entry = entry?;
        let Ok(pid) = entry.file_name().to_string_lossy().parse::<u32>() else {
            continue;
        };
        match fs::read_to_string(entry.path().join("stat")) {
            Ok(stat) => match parse_stat(pid, &stat, page_size) {
                Ok(mut process) => {
                    match fs::read_dir(entry.path().join("fd")) {
                        Ok(entries) => {
                            let count = entries.collect::<io::Result<Vec<_>>>();
                            match count {
                                Ok(entries) => process.fd_count = Some(entries.len()),
                                Err(e) if gone(&e) => continue,
                                Err(e) => {
                                    warnings.push(format!("PID {pid} fd count unavailable: {e}"))
                                }
                            }
                        }
                        Err(e) if gone(&e) => continue,
                        Err(e) => warnings.push(format!("PID {pid} fd count unavailable: {e}")),
                    }
                    processes.push(process);
                }
                Err(e) => warnings.push(format!("PID {pid}: {e:#}")),
            },
            Err(e) if gone(&e) => {}
            Err(e) => warnings.push(format!("PID {pid} stat unavailable: {e}")),
        }
    }
    processes.sort_by_key(|p| p.pid);
    let selected = pid.map(|pid| inspect(root, pid, page_size)).transpose()?;
    Ok(Snapshot {
        schema_version: 1,
        captured_unix_ms: SystemTime::now().duration_since(UNIX_EPOCH)?.as_millis(),
        system,
        processes,
        selected,
        warnings,
    })
}

fn parse_stat(pid: u32, text: &str, page_size: u64) -> Result<Process> {
    let open = text.find('(').context("missing process name")?;
    let close = text.rfind(')').context("unterminated process name")?;
    if close <= open {
        bail!("invalid process name boundaries")
    }
    let fields: Vec<&str> = text[close + 1..].split_whitespace().collect();
    if fields.len() < 22 {
        bail!("truncated process stat")
    }
    let rss_pages: i64 = fields[21].parse().context("invalid RSS")?;
    Ok(Process {
        pid,
        parent_pid: fields[1].parse()?,
        start_ticks: fields[19].parse()?,
        name: text[open + 1..close].into(),
        state: fields[0].into(),
        threads: fields[17].parse()?,
        rss_bytes: u64::try_from(rss_pages.max(0))?
            .checked_mul(page_size)
            .context("RSS overflow")?,
        fd_count: None,
    })
}

fn inspect(root: &Path, pid: u32, page_size: u64) -> Result<Inspection> {
    let dir = root.join(pid.to_string());
    let mut process = parse_stat(pid, &read(dir.join("stat"))?, page_size)?;
    let mut warnings = Vec::new();
    let executable = match fs::read_link(dir.join("exe")) {
        Ok(path) => Some(path.to_string_lossy().into_owned()),
        Err(e) => {
            warnings.push(format!("executable unavailable: {e}"));
            None
        }
    };
    let fd_soft_limit = match fs::read_to_string(dir.join("limits")) {
        Ok(text) => text
            .lines()
            .find_map(|line| line.strip_prefix("Max open files"))
            .and_then(|rest| rest.split_whitespace().next())
            .map(String::from),
        Err(e) => {
            warnings.push(format!("limits unavailable: {e}"));
            None
        }
    };
    let mut descriptors = Vec::new();
    for entry in
        fs::read_dir(dir.join("fd")).with_context(|| format!("listing PID {pid} descriptors"))?
    {
        let entry = entry?;
        let Ok(fd) = entry.file_name().to_string_lossy().parse::<i32>() else {
            continue;
        };
        let target = match fs::read_link(entry.path()) {
            Ok(target) => target.to_string_lossy().into_owned(),
            Err(e) if gone(&e) => continue,
            Err(e) => {
                warnings.push(format!("FD {fd} target unavailable: {e}"));
                continue;
            }
        };
        let info = match fs::read_to_string(dir.join("fdinfo").join(fd.to_string())) {
            Ok(text) => text,
            Err(e) if gone(&e) => continue,
            Err(e) => {
                warnings.push(format!("FD {fd} info unavailable: {e}"));
                String::new()
            }
        };
        let value = |key: &str| {
            info.lines()
                .find_map(|line| line.strip_prefix(key))
                .map(str::trim)
        };
        let mut descriptor = Descriptor {
            fd,
            kind: descriptor_kind(&target).into(),
            target,
            position: value("pos:").map(str::parse).transpose()?,
            flags_octal: value("flags:").map(String::from),
            mount_id: value("mnt_id:").map(str::parse).transpose()?,
            device: None,
            inode: value("ino:").map(str::parse).transpose()?,
            unlinked: None,
        };
        match fs::metadata(entry.path()) {
            Ok(meta) => {
                #[cfg(unix)]
                {
                    use std::os::unix::fs::MetadataExt;
                    descriptor.device = Some(meta.dev());
                    descriptor.inode = Some(meta.ino());
                    descriptor.unlinked = Some(meta.nlink() == 0);
                }
            }
            Err(e) if gone(&e) => continue,
            Err(e) => warnings.push(format!("FD {fd} metadata unavailable: {e}")),
        }
        descriptors.push(descriptor);
    }
    descriptors.sort_by_key(|fd| fd.fd);
    process.fd_count = Some(descriptors.len());
    let sockets = collect_sockets(&dir, &descriptors, &mut warnings);
    let after = parse_stat(pid, &read(dir.join("stat"))?, page_size)?;
    if after.start_ticks != process.start_ticks {
        bail!("PID {pid} was reused during collection; retry");
    }
    let graph = resource_graph(&process, &descriptors);
    Ok(Inspection {
        process,
        executable,
        fd_soft_limit,
        descriptors,
        sockets,
        graph,
        warnings,
    })
}

fn descriptor_kind(target: &str) -> &'static str {
    if target.starts_with("socket:[") {
        "socket"
    } else if target.starts_with("pipe:[") {
        "pipe"
    } else if target.starts_with("anon_inode:") {
        "anonymous"
    } else {
        "file"
    }
}

fn collect_sockets(
    dir: &Path,
    descriptors: &[Descriptor],
    warnings: &mut Vec<String>,
) -> Vec<Socket> {
    let mut records = BTreeMap::new();
    for protocol in ["tcp", "tcp6", "udp", "udp6", "unix"] {
        let text = match fs::read_to_string(dir.join("net").join(protocol)) {
            Ok(text) => text,
            Err(e) => {
                warnings.push(format!("{protocol} socket table unavailable: {e}"));
                continue;
            }
        };
        for line in text.lines().skip(1) {
            let fields: Vec<_> = line.split_whitespace().collect();
            let record = if protocol == "unix" {
                if fields.len() < 7 {
                    continue;
                }
                fields[6].parse::<u64>().ok().map(|inode| {
                    (
                        inode,
                        (
                            protocol.to_owned(),
                            fields.get(7).unwrap_or(&"(unnamed)").to_string(),
                            "-".into(),
                            format!("type={} state={}", fields[4], fields[5]),
                        ),
                    )
                })
            } else {
                if fields.len() < 10 {
                    continue;
                }
                let parsed = || -> Result<_> {
                    Ok((
                        fields[9].parse::<u64>()?,
                        (
                            protocol.to_owned(),
                            decode_address(fields[1])?,
                            decode_address(fields[2])?,
                            socket_state(protocol, fields[3]),
                        ),
                    ))
                };
                match parsed() {
                    Ok(record) => Some(record),
                    Err(e) => {
                        warnings.push(format!("invalid {protocol} socket row: {e:#}"));
                        None
                    }
                }
            };
            if let Some((inode, record)) = record {
                records.insert(inode, record);
            }
        }
    }
    let mut sockets = Vec::new();
    for descriptor in descriptors.iter().filter(|fd| fd.kind == "socket") {
        if let Some(inode) = descriptor.inode {
            if let Some((protocol, local, remote, state)) = records.get(&inode) {
                sockets.push(Socket {
                    fd: descriptor.fd,
                    inode,
                    protocol: protocol.clone(),
                    local: local.clone(),
                    remote: remote.clone(),
                    state: state.clone(),
                });
            } else {
                warnings.push(format!("FD {} socket inode {inode} has no matching TCP/UDP/Unix entry in this process's network namespace", descriptor.fd));
            }
        }
    }
    sockets
}

fn socket_state(protocol: &str, code: &str) -> String {
    if protocol.starts_with("udp") {
        return format!("UDP({code})");
    }
    match code {
        "01" => "ESTABLISHED",
        "02" => "SYN_SENT",
        "03" => "SYN_RECV",
        "04" => "FIN_WAIT1",
        "05" => "FIN_WAIT2",
        "06" => "TIME_WAIT",
        "07" => "CLOSE",
        "08" => "CLOSE_WAIT",
        "09" => "LAST_ACK",
        "0A" => "LISTEN",
        "0B" => "CLOSING",
        "0C" => "NEW_SYN_RECV",
        _ => return format!("UNKNOWN({code})"),
    }
    .into()
}

fn decode_address(text: &str) -> Result<String> {
    let (hex, port) = text.split_once(':').context("missing socket port")?;
    let port = u16::from_str_radix(port, 16)?;
    if hex.len() == 8 {
        let bytes = u32::from_str_radix(hex, 16)?.to_ne_bytes();
        Ok(format!("{}:{port}", std::net::Ipv4Addr::from(bytes)))
    } else if hex.len() == 32 {
        let mut bytes = [0u8; 16];
        for (i, chunk) in hex.as_bytes().chunks_exact(8).enumerate() {
            let value = u32::from_str_radix(std::str::from_utf8(chunk)?, 16)?;
            bytes[i * 4..i * 4 + 4].copy_from_slice(&value.to_ne_bytes());
        }
        Ok(format!("[{}]:{port}", std::net::Ipv6Addr::from(bytes)))
    } else {
        bail!("invalid socket address {text}")
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const STAT: &str = concat!(
        "42 (worker ) name) S 1 0 0 0 0 0 0 0 0 ",
        "0 0 0 0 0 0 0 4 0 99 8192 2"
    );

    #[test]
    fn stat_handles_spaces_and_parentheses_and_page_size() {
        let process = parse_stat(42, STAT, 65536).unwrap();
        assert_eq!(process.name, "worker ) name");
        assert_eq!(process.start_ticks, 99);
        assert_eq!(process.threads, 4);
        assert_eq!(process.rss_bytes, 131072);
        assert!(parse_stat(42, "42 (bad) S 1", 4096).is_err());
    }

    #[test]
    fn decodes_proc_socket_addresses() {
        #[cfg(target_endian = "little")]
        {
            assert_eq!(decode_address("0100007F:1F90").unwrap(), "127.0.0.1:8080");
            assert_eq!(
                decode_address("00000000000000000000000001000000:0050").unwrap(),
                "[::1]:80"
            );
        }
        assert!(decode_address("XYZ:80").is_err());
        assert_eq!(socket_state("tcp", "08"), "CLOSE_WAIT");
    }

    #[cfg(unix)]
    #[test]
    fn collects_proc_fixture_end_to_end_and_preserves_partial_failures() {
        use std::os::unix::fs::symlink;
        let temp = tempfile::tempdir().unwrap();
        let root = temp.path();
        for directory in ["sys/kernel", "42/fd", "42/fdinfo", "42/net"] {
            fs::create_dir_all(root.join(directory)).unwrap();
        }
        for (path, contents) in [
            ("sys/kernel/hostname", "fixture-host\n"),
            ("sys/kernel/osrelease", "fixture-kernel\n"),
            ("meminfo", "MemTotal: 1024 kB\nMemAvailable: 512 kB\n"),
            ("uptime", "123.5 87.0\n"),
            ("loadavg", "1.25 0.50 0.25 1/2 42\n"),
            ("42/stat", STAT),
            (
                "42/limits",
                "Max open files            64                   128                  files\n",
            ),
            ("42/fdinfo/7", "pos:\t2\nflags:\t02100002\nmnt_id:\t17\n"),
            ("demo.txt", "ABCD"),
        ] {
            fs::write(root.join(path), contents).unwrap();
        }
        symlink(root.join("demo.txt"), root.join("42/fd/7")).unwrap();
        symlink(root.join("demo.txt"), root.join("42/exe")).unwrap();
        let state = collect(root, Some(42), 4096).unwrap();
        assert_eq!(state.system.memory_total_bytes, 1048576);
        assert_eq!(state.system.memory_available_bytes, 524288);
        assert_eq!(state.processes.len(), 1);
        let selected = state.selected.unwrap();
        assert_eq!(selected.fd_soft_limit.as_deref(), Some("64"));
        assert_eq!(selected.descriptors[0].position, Some(2));
        assert_eq!(selected.descriptors[0].mount_id, Some(17));
        assert_eq!(selected.descriptors[0].unlinked, Some(false));
        assert_eq!(selected.process.fd_count, Some(1));
        assert!(
            selected
                .warnings
                .iter()
                .any(|w| w.contains("tcp socket table unavailable"))
        );
        assert_eq!(selected.graph.edges.len(), 2);
        assert!(collect(root, Some(999), 4096).is_err());
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn inspects_real_duplicate_unlinked_file_and_listening_socket() {
        use std::os::fd::AsRawFd;
        let temp = tempfile::tempdir().unwrap();
        let path = temp.path().join("open.txt");
        let file = fs::File::create(&path).unwrap();
        let duplicate = file.try_clone().unwrap();
        fs::remove_file(&path).unwrap();
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let inspection =
            inspect(Path::new("/proc"), std::process::id(), page_size().unwrap()).unwrap();
        let a = inspection
            .descriptors
            .iter()
            .find(|f| f.fd == file.as_raw_fd())
            .unwrap();
        let b = inspection
            .descriptors
            .iter()
            .find(|f| f.fd == duplicate.as_raw_fd())
            .unwrap();
        assert_eq!((a.device, a.inode), (b.device, b.inode));
        assert_eq!(a.unlinked, Some(true));
        assert!(
            inspection
                .sockets
                .iter()
                .any(|s| s.fd == listener.as_raw_fd()
                    && s.state == "LISTEN"
                    && s.local == listener.local_addr().unwrap().to_string())
        );
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn collects_live_system_and_reports_missing_pid() {
        let state = snapshot(Some(std::process::id())).unwrap();
        assert!(state.system.memory_total_bytes > 0);
        assert!(state.selected.is_some());
        assert!(snapshot(Some(u32::MAX)).is_err());
    }
}
