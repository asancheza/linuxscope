//! Read-only, configuration-based resolver context, not a trace of DNS or libc calls.
#[cfg(target_os = "linux")]
use anyhow::Context;
use anyhow::{Result, bail};
use serde::{Deserialize, Serialize};

pub const MAX_SOURCE_BYTES: usize = 64 * 1024;
pub const MAX_ENTRIES: usize = 256;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ProcessIdentity {
    pub pid: u32,
    #[serde(with = "decimal")]
    pub start_ticks: u64,
    pub name: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ObjectIdentity {
    #[serde(with = "decimal")]
    pub device: u64,
    #[serde(with = "decimal")]
    pub inode: u64,
}

mod decimal {
    use serde::{Deserialize, Deserializer, Serializer, de::Error};

    pub fn serialize<S: Serializer>(value: &u64, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(&value.to_string())
    }

    pub fn deserialize<'de, D: Deserializer<'de>>(deserializer: D) -> Result<u64, D::Error> {
        String::deserialize(deserializer)?
            .parse()
            .map_err(D::Error::custom)
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ProcessContext {
    pub process: ProcessIdentity,
    pub root: ObjectIdentity,
    pub mount_namespace: ObjectIdentity,
    pub network_namespace: ObjectIdentity,
    pub pid_namespace: ObjectIdentity,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct Source {
    pub path: String,
    pub text: String,
}

#[derive(Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct NssRule {
    pub service: String,
    pub actions: Vec<String>,
}

#[derive(Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct HostsEntry {
    pub address: String,
    pub names: Vec<String>,
}

#[derive(Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct ResolvConfig {
    pub nameservers: Vec<String>,
    pub search: Vec<String>,
    pub domain: Option<String>,
    pub options: Vec<String>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct ResolverReport {
    pub schema_version: u32,
    pub context: ProcessContext,
    pub nsswitch: Option<Source>,
    pub hosts: Option<Source>,
    pub resolv_conf: Option<Source>,
    pub hosts_policy: Option<Vec<NssRule>>,
    pub hosts_entries: Option<Vec<HostsEntry>>,
    pub resolver: Option<ResolvConfig>,
    pub possible_resolution_path: Vec<String>,
    pub limitations: Vec<String>,
    pub warnings: Vec<String>,
}

/// Read three fixed resolver files through the selected process's pinned root.
///
/// Requires Linux openat2 support and readable process/root/namespace identities;
/// individual missing, denied, non-regular or oversized sources become null with
/// warnings. No host-root fallback or DNS queries are performed.
pub fn inspect(pid: u32) -> Result<ResolverReport> {
    #[cfg(target_os = "linux")]
    {
        let target = native::Target::open(pid)?;
        let mut warnings = Vec::new();
        let mut source = |path| match target.read_config(path) {
            Ok(text) => Some(Source {
                path: path.into(),
                text,
            }),
            Err(error) => {
                warnings.push(format!("{path} unavailable: {error:#}"));
                None
            }
        };
        let nsswitch = source("/etc/nsswitch.conf");
        let hosts = source("/etc/hosts");
        let resolv_conf = source("/etc/resolv.conf");
        let hosts_policy = nsswitch
            .as_ref()
            .and_then(|s| parse_nss(&s.text, &mut warnings));
        let hosts_entries = hosts.as_ref().map(|s| parse_hosts(&s.text, &mut warnings));
        let resolver = resolv_conf
            .as_ref()
            .map(|s| parse_resolv(&s.text, &mut warnings));
        target.verify()?;
        Ok(ResolverReport {
            schema_version: 1,
            context: target.context,
            nsswitch,
            hosts,
            resolv_conf,
            hosts_policy,
            hosts_entries,
            resolver,
            possible_resolution_path: vec![
                "Configuration/explanation only, NOT an observed timeline.".into(),
                "An application may use glibc NSS hosts policy, or musl/Go/custom resolution instead.".into(),
                "Configured NSS services and action clauses can consult files, caches, systemd-resolved or other modules; only some paths need DNS.".into(),
                "If the resolver uses this resolv.conf, its nameservers/search/options influence DNS requests; a stub may forward elsewhere.".into(),
            ],
            limitations: limitations(),
            warnings,
        })
    }
    #[cfg(not(target_os = "linux"))]
    {
        let _ = pid;
        bail!(
            "process resolver context requires Linux /proc and openat2; unsupported on this platform"
        )
    }
}

#[cfg(target_os = "linux")]
fn limitations() -> Vec<String> {
    [
        "Local configuration evidence only; files may contain sensitive names or addresses. Do not publish host captures.",
        "No DNS queries, cache flushing, cache-hit observations, libc call stacks or dynamic lookup timeline are collected.",
        "glibc NSS differs from musl, Go and custom resolvers; applications can ignore these files or use cached configuration.",
        "nscd, systemd-resolved, application caches and /etc/hosts can avoid DNS packets; encrypted DoH/DoT hides DNS payloads.",
        "strace observes syscalls, not getaddrinfo itself; packet capture alone cannot observe NSS policy or library calls.",
        "Identity/root/namespace checks bracket collection; this is not an atomic snapshot of concurrent file edits or mount changes.",
        "Files are resolved within the pinned process root. Absolute symlinks and .. cannot escape it; procfs magic links are rejected.",
    ]
    .into_iter()
    .map(String::from)
    .collect()
}

#[cfg(any(target_os = "linux", test))]
fn uncomment(line: &str) -> &str {
    line.split('#').next().unwrap_or("").trim()
}

#[cfg(any(target_os = "linux", test))]
fn parse_nss(text: &str, warnings: &mut Vec<String>) -> Option<Vec<NssRule>> {
    let joined = text.replace("\\\n", " ");
    let mut hosts = joined.lines().filter_map(|line| {
        let (key, value) = uncomment(line).split_once(':')?;
        (key.trim() == "hosts").then_some(value)
    });
    let Some(policy) = hosts.next() else {
        warnings.push("nsswitch.conf has no hosts policy; no libc default is assumed".into());
        return None;
    };
    if hosts.next().is_some() {
        warnings.push("duplicate NSS hosts policy; only the first entry is displayed".into());
    }
    let mut rules: Vec<NssRule> = Vec::new();
    let mut rest = policy.trim();
    let mut count = 0;
    while !rest.is_empty() {
        if count == MAX_ENTRIES {
            warnings
                .push("NSS hosts policy token limit reached; parsed policy is incomplete".into());
            break;
        }
        count += 1;
        if let Some(action) = rest.strip_prefix('[') {
            let Some((action, tail)) = action.split_once(']') else {
                warnings.push("unterminated NSS action clause; parsed policy is incomplete".into());
                break;
            };
            if let Some(rule) = rules.last_mut() {
                rule.actions.push(format!("[{}]", action.trim()));
            } else {
                warnings.push("NSS action clause without a preceding service".into());
            }
            rest = tail.trim_start();
        } else {
            let end = rest
                .find(|c: char| c.is_whitespace() || c == '[')
                .unwrap_or(rest.len());
            rules.push(NssRule {
                service: rest[..end].into(),
                actions: Vec::new(),
            });
            rest = rest[end..].trim_start();
        }
    }
    Some(rules)
}

#[cfg(any(target_os = "linux", test))]
fn parse_hosts(text: &str, warnings: &mut Vec<String>) -> Vec<HostsEntry> {
    let mut entries = Vec::new();
    let mut count = 0;
    for (index, line) in text.lines().enumerate() {
        let mut fields = uncomment(line).split_whitespace();
        let Some(address) = fields.next() else {
            continue;
        };
        if count == MAX_ENTRIES {
            warnings.push("hosts entry limit reached; parsed entries are incomplete".into());
            break;
        }
        count += 1;
        if address.parse::<std::net::IpAddr>().is_err() {
            warnings.push(format!(
                "hosts line {} has an invalid IP address",
                index + 1
            ));
            continue;
        }
        let mut names: Vec<String> = fields
            .by_ref()
            .take(MAX_ENTRIES)
            .map(String::from)
            .collect();
        if fields.next().is_some() {
            warnings.push(format!("hosts line {} alias limit reached", index + 1));
        }
        if names.is_empty() {
            warnings.push(format!("hosts line {} has no names", index + 1));
            continue;
        }
        entries.push(HostsEntry {
            address: address.into(),
            names: std::mem::take(&mut names),
        });
    }
    entries
}

#[cfg(any(target_os = "linux", test))]
fn parse_resolv(text: &str, warnings: &mut Vec<String>) -> ResolvConfig {
    let mut config = ResolvConfig::default();
    let mut count = 0;
    for line in text.lines() {
        let line = line.split(['#', ';']).next().unwrap_or("").trim();
        let mut fields = line.split_whitespace();
        let Some(key) = fields.next() else { continue };
        if matches!(key, "search" | "domain") {
            config.search.clear();
            config.domain = None;
        }
        for value in fields {
            if count == MAX_ENTRIES {
                warnings.push(
                    "resolv.conf token limit reached; parsed configuration is incomplete".into(),
                );
                return config;
            }
            count += 1;
            match key {
                "nameserver" => config.nameservers.push(value.into()),
                "search" => config.search.push(value.into()),
                "domain" => {
                    if config.domain.is_none() {
                        config.domain = Some(value.into());
                    } else {
                        warnings.push("extra domain token in resolv.conf".into());
                    }
                }
                "options" => config.options.push(value.into()),
                _ => {}
            }
        }
    }
    config
}

#[cfg(target_os = "linux")]
pub(crate) mod native {
    use super::*;
    use std::ffi::CString;
    use std::fs::{self, File};
    use std::io::Read;
    use std::os::fd::{AsRawFd, FromRawFd, RawFd};
    use std::os::unix::fs::{MetadataExt, OpenOptionsExt};

    pub(crate) struct Target {
        pub context: ProcessContext,
        root: File,
    }

    fn identity(meta: &fs::Metadata) -> ObjectIdentity {
        ObjectIdentity {
            device: meta.dev(),
            inode: meta.ino(),
        }
    }

    pub(crate) fn process_identity(pid: u32) -> Result<ProcessIdentity> {
        let process = crate::collector::process(pid)?;
        Ok(ProcessIdentity {
            pid,
            start_ticks: process.start_ticks,
            name: process.name,
        })
    }

    fn context(pid: u32) -> Result<ProcessContext> {
        let base = format!("/proc/{pid}");
        let object = |suffix| -> Result<ObjectIdentity> {
            Ok(identity(
                &fs::metadata(format!("{base}/{suffix}"))
                    .with_context(|| format!("reading PID {pid} {suffix} identity"))?,
            ))
        };
        Ok(ProcessContext {
            process: process_identity(pid)?,
            root: object("root")?,
            mount_namespace: object("ns/mnt")?,
            network_namespace: object("ns/net")?,
            pid_namespace: object("ns/pid")?,
        })
    }

    impl Target {
        pub(crate) fn open(pid: u32) -> Result<Self> {
            let before = context(pid)?;
            let path = CString::new(format!("/proc/{pid}/root"))?;
            // This one intentional procfs magic link pins the selected process's root.
            let fd = unsafe {
                libc::open(
                    path.as_ptr(),
                    libc::O_PATH | libc::O_DIRECTORY | libc::O_CLOEXEC,
                )
            };
            if fd < 0 {
                return Err(std::io::Error::last_os_error())
                    .context("pinning selected process root (no host-root fallback)");
            }
            // open returned an owned descriptor.
            let root = unsafe { File::from_raw_fd(fd) };
            if identity(&root.metadata()?) != before.root {
                bail!("selected process root changed while pinning; retry");
            }
            let target = Self {
                context: before,
                root,
            };
            target.verify()?;
            // Probe even if all three configuration files happen to be absent.
            let _ = rooted_regular(&target.root, "/")?;
            Ok(target)
        }

        pub(crate) fn verify(&self) -> Result<()> {
            let after = context(self.context.process.pid)?;
            if after != self.context {
                bail!(
                    "selected process identity, root or namespaces changed during collection; retry"
                );
            }
            Ok(())
        }

        pub(crate) fn read_config(&self, path: &str) -> Result<String> {
            if !matches!(
                path,
                "/etc/nsswitch.conf" | "/etc/hosts" | "/etc/resolv.conf"
            ) {
                bail!("only fixed resolver configuration paths are supported");
            }
            let pinned = rooted_regular(&self.root, path)?;
            if !pinned.metadata()?.is_file() {
                bail!("not a regular file");
            }
            // Reopen the already validated, pinned regular inode, not the mutable pathname.
            let mut file = File::options()
                .read(true)
                .custom_flags(libc::O_NONBLOCK | libc::O_NOCTTY)
                .open(format!("/proc/self/fd/{}", pinned.as_raw_fd()))?;
            if identity(&file.metadata()?) != identity(&pinned.metadata()?) {
                bail!("pinned resolver source identity changed");
            }
            read_limited(&mut file)
        }
    }

    #[repr(C)]
    struct OpenHow {
        flags: u64,
        mode: u64,
        resolve: u64,
    }

    fn rooted_regular(root: &File, path: &str) -> Result<File> {
        let path = CString::new(path)?;
        let how = OpenHow {
            flags: (libc::O_PATH | libc::O_CLOEXEC) as u64,
            mode: 0,
            resolve: 0x10 | 0x02, // RESOLVE_IN_ROOT | RESOLVE_NO_MAGICLINKS
        };
        // openat2 resolves ordinary symlinks under root and never follows procfs magic links.
        let fd = unsafe {
            libc::syscall(
                libc::SYS_openat2,
                root.as_raw_fd(),
                path.as_ptr(),
                &how,
                std::mem::size_of::<OpenHow>(),
            )
        };
        if fd < 0 {
            let error = std::io::Error::last_os_error();
            if matches!(error.raw_os_error(), Some(libc::ENOSYS | libc::EINVAL)) {
                bail!(
                    "safe rooted resolution unsupported: openat2 RESOLVE_IN_ROOT/NO_MAGICLINKS required ({error})"
                );
            }
            return Err(error).context("safe rooted openat2 resolution failed (no fallback)");
        }
        // syscall returned a new descriptor owned by this File.
        Ok(unsafe { File::from_raw_fd(fd as RawFd) })
    }

    pub(crate) fn read_limited(file: &mut File) -> Result<String> {
        let mut bytes = Vec::new();
        file.take((MAX_SOURCE_BYTES + 1) as u64)
            .read_to_end(&mut bytes)?;
        if bytes.len() > MAX_SOURCE_BYTES {
            bail!("source exceeds {MAX_SOURCE_BYTES}-byte limit; omitted, not partially parsed");
        }
        String::from_utf8(bytes).context("source is not UTF-8")
    }

    #[cfg(test)]
    mod tests {
        use super::*;
        use std::os::unix::fs::symlink;
        use std::process::{Child, Command, Stdio};
        use std::time::{Duration, Instant};

        struct OwnedChild(Child);

        impl Drop for OwnedChild {
            fn drop(&mut self) {
                let _ = self.0.kill();
                let _ = self.0.wait();
            }
        }

        fn fixture() -> (tempfile::TempDir, Target) {
            let dir = tempfile::tempdir().unwrap();
            fs::create_dir(dir.path().join("etc")).unwrap();
            let root = fs::OpenOptions::new()
                .read(true)
                .custom_flags(libc::O_PATH | libc::O_DIRECTORY)
                .open(dir.path())
                .unwrap();
            let target = Target {
                context: context(std::process::id()).unwrap(),
                root,
            };
            (dir, target)
        }

        #[test]
        fn rooted_symlinks_allow_in_root_and_do_not_escape() {
            let (dir, target) = fixture();
            fs::create_dir(dir.path().join("run")).unwrap();
            fs::write(dir.path().join("run/resolv"), "nameserver 192.0.2.1\n").unwrap();
            symlink("/run/resolv", dir.path().join("etc/resolv.conf")).unwrap();
            assert_eq!(
                target.read_config("/etc/resolv.conf").unwrap(),
                "nameserver 192.0.2.1\n"
            );
            fs::remove_file(dir.path().join("etc/resolv.conf")).unwrap();
            let outside = tempfile::NamedTempFile::new().unwrap();
            symlink(outside.path(), dir.path().join("etc/resolv.conf")).unwrap();
            assert!(target.read_config("/etc/resolv.conf").is_err());
            fs::remove_file(dir.path().join("etc/resolv.conf")).unwrap();
            symlink("../../run/resolv", dir.path().join("etc/resolv.conf")).unwrap();
            assert!(target.read_config("/etc/resolv.conf").is_ok());
            assert!(target.read_config("/arbitrary").is_err());
        }

        #[test]
        fn fifo_directory_oversize_and_invalid_utf8_are_rejected() {
            let (dir, target) = fixture();
            let path = dir.path().join("etc/hosts");
            let cpath = CString::new(path.as_os_str().as_encoded_bytes()).unwrap();
            assert_eq!(unsafe { libc::mkfifo(cpath.as_ptr(), 0o600) }, 0);
            assert!(
                target
                    .read_config("/etc/hosts")
                    .unwrap_err()
                    .to_string()
                    .contains("regular")
            );
            fs::remove_file(&path).unwrap();
            fs::create_dir(&path).unwrap();
            assert!(target.read_config("/etc/hosts").is_err());
            fs::remove_dir(&path).unwrap();
            fs::write(&path, vec![b'a'; MAX_SOURCE_BYTES + 1]).unwrap();
            assert!(
                target
                    .read_config("/etc/hosts")
                    .unwrap_err()
                    .to_string()
                    .contains("limit")
            );
            fs::write(&path, [0xff]).unwrap();
            assert!(target.read_config("/etc/hosts").is_err());
        }

        #[test]
        fn real_self_context_is_guarded() {
            let report = inspect(std::process::id()).unwrap();
            assert_eq!(report.context.process.pid, std::process::id());
            assert!(report.context.process.start_ticks > 0);
            let mut target = Target::open(std::process::id()).unwrap();
            target.context.process.start_ticks = target.context.process.start_ticks.wrapping_add(1);
            assert!(target.verify().is_err());
            assert!(inspect(u32::MAX).is_err());
        }

        #[test]
        fn denied_sources_are_not_replaced_by_host_files() {
            if unsafe { libc::geteuid() } == 0 {
                return;
            }
            let (dir, target) = fixture();
            fs::write(dir.path().join("etc/hosts"), "192.0.2.2 fixture\n").unwrap();
            use std::os::unix::fs::PermissionsExt;
            fs::set_permissions(
                dir.path().join("etc/hosts"),
                fs::Permissions::from_mode(0o0),
            )
            .unwrap();
            assert!(target.read_config("/etc/hosts").is_err());
            assert!(target.read_config("/etc/resolv.conf").is_err());
        }

        #[test]
        fn magic_links_are_rejected() {
            let root = File::open("/").unwrap();
            let error = rooted_regular(&root, "/proc/self/fd/0").unwrap_err();
            assert!(format!("{error:#}").contains("openat2"));
        }

        #[test]
        fn selected_process_root_is_used_instead_of_collectors_root() {
            const CHILD_ROOT: &str = "LINUXSCOPE_TEST_RESOLVER_ROOT";
            if let Some(path) = std::env::var_os(CHILD_ROOT) {
                let path = CString::new(path.as_encoded_bytes()).unwrap();
                assert_eq!(unsafe { libc::chroot(path.as_ptr()) }, 0);
                std::env::set_current_dir("/").unwrap();
                std::thread::sleep(Duration::from_secs(10));
                return;
            }
            if unsafe { libc::geteuid() } != 0 {
                return;
            }
            let dir = tempfile::tempdir().unwrap();
            fs::create_dir(dir.path().join("etc")).unwrap();
            fs::create_dir(dir.path().join("run")).unwrap();
            fs::write(dir.path().join("etc/nsswitch.conf"), "hosts: files dns\n").unwrap();
            fs::write(dir.path().join("etc/hosts"), "192.0.2.9 owned-fixture\n").unwrap();
            fs::write(dir.path().join("run/resolv"), "nameserver 192.0.2.10\n").unwrap();
            symlink("/run/resolv", dir.path().join("etc/resolv.conf")).unwrap();
            let mut child = OwnedChild(
                Command::new(std::env::current_exe().unwrap())
                    .args(["--exact", "resolver::native::tests::selected_process_root_is_used_instead_of_collectors_root"])
                    .env(CHILD_ROOT, dir.path())
                    .stdin(Stdio::null())
                    .stdout(Stdio::null())
                    .spawn()
                    .unwrap(),
            );
            let expected = identity(&fs::metadata(dir.path()).unwrap());
            let started = Instant::now();
            loop {
                let root = fs::metadata(format!("/proc/{}/root", child.0.id())).unwrap();
                if identity(&root) == expected {
                    break;
                }
                assert!(
                    child.0.try_wait().unwrap().is_none(),
                    "owned fixture exited before chroot"
                );
                assert!(
                    started.elapsed() < Duration::from_secs(3),
                    "owned chroot fixture timed out"
                );
                std::thread::sleep(Duration::from_millis(5));
            }
            let report = inspect(child.0.id()).unwrap();
            assert_eq!(report.context.root, expected);
            assert_eq!(report.hosts_entries.unwrap()[0].names, ["owned-fixture"]);
            assert_eq!(report.resolver.unwrap().nameservers, ["192.0.2.10"]);
            assert!(report.warnings.is_empty());
        }

        #[test]
        fn unsupported_openat2_fails_closed() {
            const CHILD_MODE: &str = "LINUXSCOPE_TEST_NO_OPENAT2";
            if std::env::var_os(CHILD_MODE).is_some() {
                let mut filter = [
                    libc::sock_filter {
                        code: (libc::BPF_LD | libc::BPF_W | libc::BPF_ABS) as u16,
                        jt: 0,
                        jf: 0,
                        k: 0,
                    },
                    libc::sock_filter {
                        code: (libc::BPF_JMP | libc::BPF_JEQ | libc::BPF_K) as u16,
                        jt: 0,
                        jf: 1,
                        k: libc::SYS_openat2 as u32,
                    },
                    libc::sock_filter {
                        code: (libc::BPF_RET | libc::BPF_K) as u16,
                        jt: 0,
                        jf: 0,
                        k: libc::SECCOMP_RET_ERRNO | libc::ENOSYS as u32,
                    },
                    libc::sock_filter {
                        code: (libc::BPF_RET | libc::BPF_K) as u16,
                        jt: 0,
                        jf: 0,
                        k: libc::SECCOMP_RET_ALLOW,
                    },
                ];
                let program = libc::sock_fprog {
                    len: filter.len() as u16,
                    filter: filter.as_mut_ptr(),
                };
                // Restrict only this owned test subprocess, never the collector or host.
                assert_eq!(
                    unsafe { libc::prctl(libc::PR_SET_NO_NEW_PRIVS, 1, 0, 0, 0) },
                    0
                );
                assert_eq!(
                    unsafe {
                        libc::prctl(libc::PR_SET_SECCOMP, libc::SECCOMP_MODE_FILTER, &program)
                    },
                    0
                );
                let error = inspect(std::process::id()).unwrap_err();
                assert!(format!("{error:#}").contains("safe rooted resolution unsupported"));
                return;
            }
            let status = Command::new(std::env::current_exe().unwrap())
                .args([
                    "--exact",
                    "resolver::native::tests::unsupported_openat2_fails_closed",
                ])
                .env(CHILD_MODE, "1")
                .stdin(Stdio::null())
                .stdout(Stdio::null())
                .status()
                .unwrap();
            assert!(status.success());
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn nss_actions_continuations_and_missing_policy() {
        let mut warnings = Vec::new();
        let policy = parse_nss(
            "passwd: files\nhosts: files resolve [!UNAVAIL=return] \\\n dns [SUCCESS=return NOTFOUND=continue] # local\n",
            &mut warnings,
        ).unwrap();
        assert_eq!(policy.len(), 3);
        assert_eq!(policy[1].service, "resolve");
        assert_eq!(policy[1].actions, ["[!UNAVAIL=return]"]);
        assert_eq!(policy[2].actions, ["[SUCCESS=return NOTFOUND=continue]"]);
        assert!(warnings.is_empty());
        assert!(parse_nss("passwd: files", &mut warnings).is_none());
        assert!(!warnings.is_empty());
        warnings.clear();
        parse_nss("hosts: files [SUCCESS=return", &mut warnings);
        assert!(!warnings.is_empty());
    }

    #[test]
    fn hosts_and_resolv_preserve_configuration_not_lookup_claims() {
        let mut warnings = Vec::new();
        let hosts = parse_hosts(
            "127.0.0.1 localhost alias # note\n::1 localhost\nbad invalid\n",
            &mut warnings,
        );
        assert_eq!(hosts.len(), 2);
        assert_eq!(hosts[0].names, ["localhost", "alias"]);
        assert_eq!(warnings.len(), 1);
        warnings.clear();
        let config = parse_resolv(
            "nameserver 192.0.2.1\nnameserver fe80::1%eth0\nsearch first.test\noptions ndots:2 timeout:1\ndomain final.test # later overrides search\n",
            &mut warnings,
        );
        assert_eq!(config.nameservers, ["192.0.2.1", "fe80::1%eth0"]);
        assert!(config.search.is_empty());
        assert_eq!(config.domain.as_deref(), Some("final.test"));
        assert_eq!(config.options, ["ndots:2", "timeout:1"]);
        assert!(warnings.is_empty());
    }

    #[test]
    fn parser_entry_limits_are_explicit() {
        let mut warnings = Vec::new();
        let hosts = parse_hosts(
            &"192.0.2.1 fixture\n".repeat(MAX_ENTRIES + 1),
            &mut warnings,
        );
        assert_eq!(hosts.len(), MAX_ENTRIES);
        assert!(!warnings.is_empty());
        warnings.clear();
        let nss = parse_nss(
            &format!("hosts: {}", "files ".repeat(MAX_ENTRIES + 1)),
            &mut warnings,
        )
        .unwrap();
        assert_eq!(nss.len(), MAX_ENTRIES);
        assert!(!warnings.is_empty());
        warnings.clear();
        let resolv = parse_resolv(
            &"nameserver 192.0.2.1\n".repeat(MAX_ENTRIES + 1),
            &mut warnings,
        );
        assert_eq!(resolv.nameservers.len(), MAX_ENTRIES);
        assert!(!warnings.is_empty());
    }

    #[test]
    fn exact_identities_roundtrip_as_decimal_strings() {
        let value = ProcessIdentity {
            pid: 42,
            start_ticks: u64::MAX,
            name: "fixture".into(),
        };
        let json = serde_json::to_value(&value).unwrap();
        assert_eq!(json["start_ticks"], u64::MAX.to_string());
        assert_eq!(
            serde_json::from_value::<ProcessIdentity>(json).unwrap(),
            value
        );
        let value = ObjectIdentity {
            device: u64::MAX,
            inode: u64::MAX - 1,
        };
        let json = serde_json::to_value(&value).unwrap();
        assert!(json["device"].is_string() && json["inode"].is_string());
        assert_eq!(
            serde_json::from_value::<ObjectIdentity>(json).unwrap(),
            value
        );
    }

    #[cfg(not(target_os = "linux"))]
    #[test]
    fn non_linux_is_explicitly_unsupported() {
        assert!(
            inspect(std::process::id())
                .unwrap_err()
                .to_string()
                .contains("requires Linux")
        );
    }
}
