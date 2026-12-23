//! Read-only type layouts, never live kernel objects or pointer dereferencing.
use anyhow::{Context, Result, bail};
use serde::{Deserialize, Serialize};
use std::{
    path::PathBuf,
    sync::{Mutex, TryLockError},
};

#[derive(Debug, Clone, Copy, Default, clap::ValueEnum, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum DebugFormat {
    #[default]
    Btf,
    Dwarf,
}

#[derive(Debug, Clone)]
pub struct Source {
    pub path: PathBuf,
    pub format: DebugFormat,
}

impl Default for Source {
    fn default() -> Self {
        Self {
            path: "/sys/kernel/btf/vmlinux".into(),
            format: DebugFormat::Btf,
        }
    }
}

impl Source {
    pub fn configured(path: Option<PathBuf>, format: DebugFormat) -> Result<Self> {
        match path {
            Some(path) => {
                let path = path.canonicalize().context(
                    "kernel type source must be an existing, administrator-selected file",
                )?;
                let metadata = std::fs::metadata(&path)?;
                if !metadata.is_file() || metadata.len() > 512 * 1024 * 1024 {
                    bail!("kernel type source must be a regular file of at most 512 MiB");
                }
                Ok(Self { path, format })
            }
            None if matches!(format, DebugFormat::Dwarf) => {
                bail!(
                    "DWARF requires an explicit kernel type source file; use matching vmlinux debuginfo"
                )
            }
            None => Ok(Self::default()),
        }
    }
}

#[derive(Default)]
pub struct Inspector {
    source: Source,
    busy: Mutex<()>,
}

impl Inspector {
    pub fn new(source: Source) -> Self {
        Self {
            source,
            busy: Mutex::new(()),
        }
    }

    pub fn inspect(&self, name: &str) -> Result<LayoutReport> {
        validate_name(name)?;
        let _guard = match self.busy.try_lock() {
            Ok(guard) => guard,
            Err(TryLockError::WouldBlock) => {
                bail!("kernel type inspection already running; retry after it finishes")
            }
            Err(TryLockError::Poisoned(_)) => {
                bail!("kernel type inspector state poisoned; restart the server")
            }
        };
        #[cfg(target_os = "linux")]
        {
            native::inspect(&self.source, name)
        }
        #[cfg(not(target_os = "linux"))]
        {
            let _ = &self.source;
            bail!(
                "native pahole kernel type inspection requires Linux; no demo data was substituted"
            )
        }
    }
}

#[derive(Debug, Serialize, Deserialize)]
pub struct Member {
    pub declaration: String,
    /// Exact pahole annotation: bitfields can include a bit position.
    pub offset: String,
    pub size_bytes: String,
    pub referenced_type: Option<String>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct SourceEvidence {
    pub path: String,
    pub format: DebugFormat,
    pub file_bytes: String,
    pub device: String,
    pub inode: String,
    pub relationship_to_running_kernel: String,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct LayoutReport {
    pub schema_version: u32,
    pub type_name: String,
    pub captured_unix_ms: String,
    pub collector_kernel_release: String,
    pub collector_architecture: String,
    pub tool_version: String,
    pub source: SourceEvidence,
    pub size_bytes: Option<String>,
    pub members: Vec<Member>,
    pub command: crate::boot::CommandEvidence,
    pub warnings: Vec<String>,
    pub limitations: Vec<String>,
}

fn validate_name(name: &str) -> Result<()> {
    if name.is_empty()
        || name.len() > 128
        || !name
            .bytes()
            .enumerate()
            .all(|(i, b)| b == b'_' || b.is_ascii_alphabetic() || (i > 0 && b.is_ascii_digit()))
    {
        bail!(
            "select one C type identifier of at most 128 ASCII characters; paths, lists and options are not accepted"
        );
    }
    Ok(())
}

#[cfg(any(target_os = "linux", test))]
fn parse_layout(name: &str, output: &str) -> Result<(Option<String>, Vec<Member>)> {
    let headers = [format!("struct {name} {{"), format!("union {name} {{")];
    if output
        .lines()
        .filter(|line| headers.iter().any(|header| line.trim() == header))
        .count()
        != 1
        || !output
            .trim()
            .lines()
            .last()
            .is_some_and(|line| line.starts_with('}') && line.ends_with(';'))
    {
        bail!("pahole did not return one complete, unambiguous struct/union definition for {name}");
    }
    let mut size = None;
    let mut members = Vec::new();
    for line in output.lines() {
        let Some((declaration, annotation)) = line.split_once("/*") else {
            continue;
        };
        let Some((annotation, _)) = annotation.split_once("*/") else {
            continue;
        };
        let annotation = annotation.trim();
        if let Some(value) = annotation.strip_prefix("size: ") {
            let value = value.split(',').next().unwrap_or("").trim();
            if !value.is_empty() && value.bytes().all(|b| b.is_ascii_digit()) {
                size = Some(value.to_string());
            }
        }
        let declaration = declaration.trim();
        let Some((offset, bytes)) = annotation.rsplit_once(char::is_whitespace) else {
            continue;
        };
        let offset = offset.trim();
        if !declaration.ends_with(';')
            || offset.is_empty()
            || !offset
                .bytes()
                .all(|b| b.is_ascii_digit() || b == b':' || b.is_ascii_whitespace())
            || bytes.is_empty()
            || !bytes.bytes().all(|b| b.is_ascii_digit())
        {
            continue;
        }
        let words: Vec<_> = declaration.split_whitespace().collect();
        let referenced_type = words.windows(2).find_map(|words| {
            if !["struct", "union"].contains(&words[0]) {
                return None;
            }
            let name = words[1].trim_end_matches('*');
            validate_name(name).ok().map(|()| name.to_string())
        });
        members.push(Member {
            declaration: declaration.into(),
            offset: offset.into(),
            size_bytes: bytes.into(),
            referenced_type,
        });
    }
    Ok((size, members))
}

#[cfg(target_os = "linux")]
mod native {
    use super::*;
    use std::{fs, os::unix::fs::MetadataExt, path::Path, time::Duration};

    fn completed(command: crate::boot::CommandEvidence) -> Result<crate::boot::CommandEvidence> {
        if !command.successful || command.stdout.trim().is_empty() {
            bail!(
                "pahole inspection unavailable/incomplete: exit={:?}, timeout={}, output_limit={}, empty_output={}; {}",
                command.exit_code,
                command.timed_out,
                command.output_truncated,
                command.stdout.trim().is_empty(),
                command.stderr.trim().escape_debug()
            );
        }
        Ok(command)
    }

    pub(super) fn inspect(source: &Source, name: &str) -> Result<LayoutReport> {
        let tool = ["/usr/bin/pahole", "/bin/pahole", "/usr/local/bin/pahole"]
            .iter()
            .map(Path::new)
            .find(|path| path.is_file())
            .context("pahole not installed in fixed system paths; install your distribution's pahole/dwarves package explicitly; LinuxScope never installs it")?;
        let path = source.path.canonicalize().with_context(|| {
            format!("kernel type source {} unavailable; running-kernel BTF needs CONFIG_DEBUG_INFO_BTF, or configure a matching debug file at server startup", source.path.display())
        })?;
        let before = fs::metadata(&path)?;
        if !before.is_file() || before.len() > 512 * 1024 * 1024 {
            bail!("kernel type source must be a regular file of at most 512 MiB");
        }
        let version = completed(crate::boot::run_readonly_command(
            tool,
            &["--version"],
            Duration::from_secs(1),
            4096,
        )?)?;
        let format = match source.format {
            DebugFormat::Btf => "btf",
            DebugFormat::Dwarf => "dwarf",
        };
        let command = completed(crate::boot::run_readonly_command(
            tool,
            &[
                "--jobs=1",
                "-F",
                format,
                "-C",
                name,
                path.to_str()
                    .context("kernel type source path must be UTF-8")?,
            ],
            Duration::from_secs(5),
            1024 * 1024,
        )?)?;
        let after = fs::metadata(&path)?;
        if (
            before.dev(),
            before.ino(),
            before.len(),
            before.mtime(),
            before.mtime_nsec(),
        ) != (
            after.dev(),
            after.ino(),
            after.len(),
            after.mtime(),
            after.mtime_nsec(),
        ) {
            bail!(
                "kernel type source changed during inspection; discard this observation and retry"
            );
        }
        let (size_bytes, members) = parse_layout(name, &command.stdout)?;
        let mut warnings = Vec::new();
        if !command.stderr.trim().is_empty() || !version.stderr.trim().is_empty() {
            warnings.push("pahole emitted diagnostics: treat this report as partial and inspect stderr. Unsupported BTF kinds may require a newer pahole/libbpf; missing types or annotations are not proof of kernel absence.".into());
            if !version.stderr.trim().is_empty() {
                warnings.push(format!(
                    "pahole version diagnostics: {}",
                    version.stderr.trim()
                ));
            }
        }
        Ok(LayoutReport {
            schema_version: 1,
            type_name: name.into(),
            captured_unix_ms: std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH)?.as_millis().to_string(),
            collector_kernel_release: fs::read_to_string("/proc/sys/kernel/osrelease")?.trim().into(),
            collector_architecture: std::env::consts::ARCH.into(),
            tool_version: version.stdout.trim().into(),
            source: SourceEvidence {
                relationship_to_running_kernel: if path == Path::new("/sys/kernel/btf/vmlinux") && matches!(source.format, DebugFormat::Btf) {
                    "Standard running-kernel BTF sysfs source in the collector's mount namespace; not an independent build-ID verification.".into()
                } else {
                    "Administrator-selected debug file. Match to the running kernel and source architecture are NOT verified.".into()
                },
                path: path.display().to_string(),
                format: source.format,
                file_bytes: before.len().to_string(),
                device: before.dev().to_string(),
                inode: before.ino().to_string(),
            },
            size_bytes, members, command, warnings,
            limitations: vec![
                "Type metadata only: no live object values, kernel addresses, memory reads, pointer dereferencing or selected-PID task_struct lookup.".into(),
                "Offsets vary with kernel build, configuration, compiler, architecture and layout randomization; they are not a stable ABI.".into(),
                "Member annotations are preserved as printed by pahole. Nested types, unions and bitfields can overlap; do not sum member sizes. Unparsed lines remain in the full layout.".into(),
                "Cacheline counts and boundaries in pahole output use the tool's rendering assumptions, not measured hardware cache topology.".into(),
                "Source metadata is checked before/after, not an atomic content snapshot. One inspection at a time; each layout command is bounded to 5s, 1 MiB stdout and 32 KiB stderr; sources to 512 MiB.".into(),
            ],
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn identifiers_cannot_be_options_lists_paths_or_remote_sources() {
        for value in [
            "",
            "-R",
            "file://types",
            "../task_struct",
            "a,b",
            "a\nb",
            "1task",
            "struct task_struct",
            "a;id",
            &"x".repeat(129),
        ] {
            assert!(validate_name(value).is_err(), "{value:?}");
        }
        assert!(validate_name("task_struct").is_ok());
        assert!(validate_name("_type2").is_ok());
        assert!(Source::configured(None, DebugFormat::Dwarf).is_err());
    }

    #[test]
    fn layout_keeps_pointer_and_bitfield_evidence_without_inventing_values() {
        let raw = "struct task_struct {\n\tstruct mm_struct * mm; /* 0 8 */\n\tunsigned int flag:1; /* 8: 0 4 */\n\t/* XXX 4 bytes hole, try to pack */\n\t/* size: 16, cachelines: 1, members: 2 */\n};\n";
        let (size, members) = parse_layout("task_struct", raw).unwrap();
        assert_eq!(size.as_deref(), Some("16"));
        assert_eq!(members.len(), 2);
        assert_eq!(members[0].referenced_type.as_deref(), Some("mm_struct"));
        assert_eq!(members[1].offset, "8: 0");
        assert_eq!(members[1].size_bytes, "4");
        assert!(parse_layout("inode", raw).is_err());
        assert!(parse_layout("task_struct", &raw[..raw.len() - 3]).is_err());
        assert!(parse_layout("task_struct", &format!("{raw}{raw}")).is_err());
        let (_, members) = parse_layout("x", "union x {\n int a; /* 0 4 */\n};").unwrap();
        assert_eq!(members.len(), 1);
    }
}
