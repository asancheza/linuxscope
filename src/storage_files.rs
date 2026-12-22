use crate::resource_root::{Root, relative};
use anyhow::{Context, Result, bail};
use serde::Serialize;
use std::{
    collections::HashSet,
    fs::{File, Metadata},
    os::{
        fd::IntoRawFd,
        unix::{ffi::OsStrExt, fs::MetadataExt},
    },
    path::{Path, PathBuf},
    time::{Duration, Instant},
};

/// Holds only a pinned directory descriptor; safe to share between HTTP workers.
pub struct FilesystemExplorer {
    root: Root,
    configured_root: PathBuf,
}

#[derive(Debug, Serialize)]
pub struct FileMetadata {
    pub kind: String,
    pub apparent_bytes: String,
    pub allocated_bytes: String,
    pub device: String,
    pub inode: String,
    pub hard_links: String,
    pub mode_octal: String,
    pub uid: u32,
    pub gid: u32,
    pub modified_unix_seconds: String,
}

#[derive(Debug, Serialize)]
pub struct DirectoryEntry {
    pub name: String,
    pub relative_path: Option<String>,
    pub metadata: Option<FileMetadata>,
    pub error: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct DirectoryReport {
    pub configured_root: String,
    pub path: String,
    pub entries: Vec<DirectoryEntry>,
    pub partial: bool,
    pub warnings: Vec<String>,
    pub note: String,
}

#[derive(Debug, Clone, Copy)]
pub struct ScanLimits {
    pub max_entries: usize,
    pub max_depth: usize,
    pub max_duration: Duration,
}

impl Default for ScanLimits {
    fn default() -> Self {
        Self {
            max_entries: 10_000,
            max_depth: 8,
            max_duration: Duration::from_millis(250),
        }
    }
}

#[derive(Debug, Serialize)]
pub struct ScanReport {
    pub configured_root: String,
    pub path: String,
    pub visited_entries: usize,
    pub unique_inodes: usize,
    pub duplicate_hard_links: usize,
    pub apparent_bytes: String,
    pub allocated_bytes: String,
    pub partial: bool,
    pub elapsed_ms: f64,
    pub warnings: Vec<String>,
    pub note: String,
}

struct Directory(*mut libc::DIR);

impl Directory {
    fn new(file: File) -> Result<Self> {
        let fd = file.into_raw_fd();
        let pointer = unsafe { libc::fdopendir(fd) };
        if pointer.is_null() {
            let error = std::io::Error::last_os_error();
            unsafe { libc::close(fd) };
            return Err(error).context("opening directory iterator");
        }
        Ok(Self(pointer))
    }

    fn next(&mut self) -> Result<Option<std::ffi::OsString>> {
        loop {
            #[cfg(target_os = "linux")]
            let errno = unsafe { libc::__errno_location() };
            #[cfg(target_os = "macos")]
            let errno = unsafe { libc::__error() };
            unsafe { *errno = 0 };
            let entry = unsafe { libc::readdir(self.0) };
            if entry.is_null() {
                if unsafe { *errno } != 0 {
                    return Err(std::io::Error::last_os_error()).context("reading directory entry");
                }
                return Ok(None);
            }
            let name = unsafe { std::ffi::CStr::from_ptr((*entry).d_name.as_ptr()) };
            if name.to_bytes() != b"." && name.to_bytes() != b".." {
                return Ok(Some(
                    std::ffi::OsStr::from_bytes(name.to_bytes()).to_owned(),
                ));
            }
        }
    }
}

impl Drop for Directory {
    fn drop(&mut self) {
        unsafe { libc::closedir(self.0) };
    }
}

fn describe(metadata: &Metadata) -> FileMetadata {
    let kind = if metadata.is_file() {
        "file"
    } else if metadata.is_dir() {
        "directory"
    } else if metadata.file_type().is_symlink() {
        "symlink"
    } else {
        "special"
    };
    FileMetadata {
        kind: kind.into(),
        apparent_bytes: metadata.len().to_string(),
        allocated_bytes: (u128::from(metadata.blocks()) * 512).to_string(),
        device: metadata.dev().to_string(),
        inode: metadata.ino().to_string(),
        hard_links: metadata.nlink().to_string(),
        mode_octal: format!("{:o}", metadata.mode()),
        uid: metadata.uid(),
        gid: metadata.gid(),
        modified_unix_seconds: metadata.mtime().to_string(),
    }
}

const NOTE: &str = "Read-only metadata, never file contents. Paths are relative to the explicit, pinned root; '..', symlink traversal and mount/device crossings are denied. On Linux openat2 requires kernel 5.6+ and fails closed if unavailable. Directory entries and metadata can change between calls; this is not an atomic snapshot. macOS uses component-wise no-follow directory descriptors (a renamed directory remains the pinned object). Allocated size is st_blocks * 512, not exclusive physical usage: reflinks/compression/snapshots can share space. Individual filesystem syscalls may block; time limits are cooperative, not hard deadlines.";

fn warn(warnings: &mut Vec<String>, message: String) {
    if warnings.len() < 128 {
        warnings.push(message);
    } else if warnings.len() == 128 {
        warnings.push("Further scan warnings omitted after 128 entries".into());
    }
}

impl FilesystemExplorer {
    pub fn new(root: impl AsRef<Path>) -> Result<Self> {
        let configured_root = root.as_ref().to_owned();
        Ok(Self {
            root: Root::new(&configured_root)?,
            configured_root,
        })
    }

    pub fn metadata(&self, path: &Path) -> Result<FileMetadata> {
        relative(path)?;
        Ok(describe(&self.root.metadata(path)?))
    }

    pub fn list(&self, path: &Path, max_entries: usize) -> Result<DirectoryReport> {
        if !(1..=10_000).contains(&max_entries) {
            bail!("directory limit must be between 1 and 10000 entries");
        }
        let mut directory = Directory::new(self.root.open(path, true)?)?;
        let at = Instant::now();
        let mut report = DirectoryReport {
            configured_root: self.configured_root.display().to_string(),
            path: path.display().to_string(),
            entries: Vec::new(),
            partial: false,
            warnings: Vec::new(),
            note: NOTE.into(),
        };
        while let Some(name) = directory.next()? {
            if report.entries.len() == max_entries || at.elapsed() >= Duration::from_secs(2) {
                report.partial = true;
                report
                    .warnings
                    .push("directory entry/time limit reached; listing is partial".into());
                break;
            }
            let child = path.join(&name);
            let (metadata, error) = match self.root.metadata(&child) {
                Ok(metadata) => (Some(describe(&metadata)), None),
                Err(error) => {
                    report.partial = true;
                    (None, Some(format!("{error:#}")))
                }
            };
            let relative_path = child.to_str().map(String::from);
            if relative_path.is_none() {
                report
                    .warnings
                    .push("non-UTF-8 name shown lossily and cannot be navigated via JSON".into());
            }
            report.entries.push(DirectoryEntry {
                name: name.to_string_lossy().into(),
                relative_path,
                metadata,
                error,
            });
        }
        report.entries.sort_by(|a, b| a.name.cmp(&b.name));
        Ok(report)
    }

    /// Recursive scans happen only on an explicit call, never as a side effect of listing.
    pub fn scan(&self, path: &Path, limits: ScanLimits) -> Result<ScanReport> {
        if limits.max_entries == 0
            || limits.max_entries > 100_000
            || limits.max_depth > 32
            || limits.max_duration.is_zero()
            || limits.max_duration > Duration::from_secs(5)
        {
            bail!("scan bounds require 1–100000 entries, depth 0–32 and time >0–5s");
        }
        relative(path)?;
        let initial = self.root.open(path, true)?;
        let device = initial.metadata()?.dev();
        let mut stack = vec![(path.to_path_buf(), 0, Directory::new(initial)?)];
        let at = Instant::now();
        let mut seen = HashSet::new();
        let mut apparent = 0u128;
        let mut allocated = 0u128;
        let mut report = ScanReport {
            configured_root: self.configured_root.display().to_string(),
            path: path.display().to_string(),
            visited_entries: 0,
            unique_inodes: 0,
            duplicate_hard_links: 0,
            apparent_bytes: String::new(),
            allocated_bytes: String::new(),
            partial: false,
            elapsed_ms: 0.0,
            warnings: Vec::new(),
            note: format!(
                "{NOTE} Scan totals include observed regular files and directory metadata, excluding the starting directory and symlinks/special files. Each observed (device,inode) is counted once; hard links outside the scanned tree are unknown. Mounts are not traversed; totals do not represent unique physical disk usage."
            ),
        };
        while !stack.is_empty() {
            if report.visited_entries == limits.max_entries || at.elapsed() >= limits.max_duration {
                report.partial = true;
                report.warnings.push("scan entry/time limit reached".into());
                break;
            }
            let (parent, depth, iterator) = stack.last_mut().expect("nonempty directory stack");
            let name = match iterator.next() {
                Ok(Some(name)) => name,
                Ok(None) => {
                    stack.pop();
                    continue;
                }
                Err(error) => {
                    report.partial = true;
                    warn(
                        &mut report.warnings,
                        format!("{}: {error:#}", parent.display()),
                    );
                    stack.pop();
                    continue;
                }
            };
            let child = parent.join(name);
            let next_depth = *depth + 1;
            report.visited_entries += 1;
            let metadata = match self.root.metadata(&child) {
                Ok(metadata) => metadata,
                Err(error) => {
                    report.partial = true;
                    warn(
                        &mut report.warnings,
                        format!("{}: {error:#}", child.display()),
                    );
                    continue;
                }
            };
            if metadata.dev() != device {
                report.partial = true;
                warn(
                    &mut report.warnings,
                    format!("{}: different device skipped", child.display()),
                );
                continue;
            }
            if !metadata.is_file() && !metadata.is_dir() {
                continue;
            }
            if !seen.insert((metadata.dev(), metadata.ino())) {
                report.duplicate_hard_links += 1;
                continue;
            }
            apparent += u128::from(metadata.len());
            allocated += u128::from(metadata.blocks()) * 512;
            if metadata.is_dir() {
                if next_depth > limits.max_depth {
                    report.partial = true;
                    warn(
                        &mut report.warnings,
                        format!("{}: depth limit reached", child.display()),
                    );
                } else {
                    match self.root.open(&child, true).and_then(|file| {
                        let observed = file.metadata()?;
                        if (observed.dev(), observed.ino()) != (metadata.dev(), metadata.ino()) {
                            bail!("directory identity changed before traversal");
                        }
                        Directory::new(file)
                    }) {
                        Ok(iterator) => stack.push((child, next_depth, iterator)),
                        Err(error) => {
                            report.partial = true;
                            warn(
                                &mut report.warnings,
                                format!("{}: {error:#}", child.display()),
                            );
                        }
                    }
                }
            }
        }
        report.unique_inodes = seen.len();
        report.apparent_bytes = apparent.to_string();
        report.allocated_bytes = allocated.to_string();
        report.elapsed_ms = at.elapsed().as_secs_f64() * 1000.0;
        Ok(report)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{fs, os::unix::fs::symlink};

    #[test]
    fn rooted_explorer_rejects_escape_and_never_opens_contents() {
        fn send_sync<T: Send + Sync>() {}
        send_sync::<FilesystemExplorer>();
        let temp = tempfile::tempdir().unwrap();
        let root = temp.path().canonicalize().unwrap().join("root");
        fs::create_dir(&root).unwrap();
        fs::write(temp.path().join("secret"), b"outside").unwrap();
        fs::create_dir(root.join("sub")).unwrap();
        fs::write(root.join("sub/file"), b"hello").unwrap();
        symlink(temp.path(), root.join("escape")).unwrap();
        symlink(temp.path().join("secret"), root.join("link")).unwrap();
        let explorer = FilesystemExplorer::new(&root).unwrap();
        assert!(explorer.list(Path::new("../"), 10).is_err());
        assert!(explorer.list(temp.path(), 10).is_err());
        assert!(explorer.list(Path::new("escape"), 10).is_err());
        assert!(explorer.metadata(Path::new("escape/secret")).is_err());
        assert_eq!(
            explorer.metadata(Path::new("link")).unwrap().kind,
            "symlink"
        );
        assert_eq!(
            explorer
                .metadata(Path::new("sub/file"))
                .unwrap()
                .apparent_bytes,
            "5"
        );
        assert!(explorer.list(Path::new("sub/file"), 10).is_err());
        assert!(FilesystemExplorer::new(root.join("escape")).is_err());
    }

    #[test]
    fn bounded_lists_and_explicit_scans_preserve_hardlink_and_sparse_semantics() {
        let temp = tempfile::tempdir().unwrap();
        fs::write(temp.path().join("file"), b"hello").unwrap();
        fs::hard_link(temp.path().join("file"), temp.path().join("alias")).unwrap();
        fs::create_dir(temp.path().join("dir")).unwrap();
        fs::write(temp.path().join("dir/child"), b"world").unwrap();
        let sparse = File::create(temp.path().join("sparse")).unwrap();
        sparse.set_len(1024 * 1024).unwrap();
        let explorer = FilesystemExplorer::new(temp.path().canonicalize().unwrap()).unwrap();
        assert!(explorer.list(Path::new(""), 1).unwrap().partial);
        assert!(!explorer.list(Path::new(""), 100).unwrap().partial);
        let partial = explorer
            .scan(
                Path::new(""),
                ScanLimits {
                    max_entries: 1,
                    ..Default::default()
                },
            )
            .unwrap();
        assert!(partial.partial);
        assert_eq!(partial.visited_entries, 1);
        let depth = explorer
            .scan(
                Path::new(""),
                ScanLimits {
                    max_depth: 0,
                    ..Default::default()
                },
            )
            .unwrap();
        assert!(depth.partial);
        let full = explorer.scan(Path::new(""), ScanLimits::default()).unwrap();
        assert!(!full.partial, "{:?}", full.warnings);
        assert_eq!(full.duplicate_hard_links, 1);
        assert_eq!(full.unique_inodes, 4);
        let sparse = explorer.metadata(Path::new("sparse")).unwrap();
        assert_eq!(sparse.apparent_bytes, "1048576");
        assert!(sparse.allocated_bytes.parse::<u64>().unwrap() < 1024 * 1024);
    }

    #[test]
    fn symlink_replacement_during_navigation_cannot_escape() {
        let temp = tempfile::tempdir().unwrap();
        let outside = tempfile::tempdir().unwrap();
        fs::write(outside.path().join("secret"), b"secret").unwrap();
        fs::create_dir(temp.path().join("dir")).unwrap();
        let explorer = FilesystemExplorer::new(temp.path().canonicalize().unwrap()).unwrap();
        fs::rename(temp.path().join("dir"), temp.path().join("old")).unwrap();
        symlink(outside.path(), temp.path().join("dir")).unwrap();
        assert!(explorer.list(Path::new("dir"), 20).is_err());
        assert!(explorer.metadata(Path::new("dir/secret")).is_err());
    }

    #[test]
    #[cfg(target_os = "linux")]
    fn non_utf8_entries_cannot_be_ambiguously_navigated_via_json() {
        let temp = tempfile::tempdir().unwrap();
        let name = std::ffi::OsStr::from_bytes(b"invalid-\xff");
        fs::write(temp.path().join(name), b"").unwrap();
        let explorer = FilesystemExplorer::new(temp.path().canonicalize().unwrap()).unwrap();
        let listing = explorer.list(Path::new(""), 10).unwrap();
        assert!(listing.entries[0].relative_path.is_none());
        assert!(!listing.warnings.is_empty());
    }

    #[test]
    fn permission_errors_are_explicit_not_empty_successes() {
        use std::os::unix::fs::PermissionsExt;
        if unsafe { libc::geteuid() } == 0 {
            return;
        }
        let temp = tempfile::tempdir().unwrap();
        let sub = temp.path().join("denied");
        fs::create_dir(&sub).unwrap();
        fs::set_permissions(&sub, fs::Permissions::from_mode(0o0)).unwrap();
        let explorer = FilesystemExplorer::new(temp.path().canonicalize().unwrap()).unwrap();
        let error = explorer.list(Path::new("denied"), 10).unwrap_err();
        assert!(error.chain().any(|e| {
            e.downcast_ref::<std::io::Error>()
                .is_some_and(|e| e.kind() == std::io::ErrorKind::PermissionDenied)
        }));
        let scan = explorer.scan(Path::new(""), ScanLimits::default()).unwrap();
        assert!(scan.partial);
        assert!(!scan.warnings.is_empty());
        fs::set_permissions(&sub, fs::Permissions::from_mode(0o700)).unwrap();
    }

    #[test]
    fn concurrent_symlink_swaps_cannot_expose_an_outside_entry() {
        let temp = tempfile::tempdir().unwrap();
        let outside = tempfile::tempdir().unwrap();
        fs::write(outside.path().join("secret"), b"outside").unwrap();
        fs::create_dir(temp.path().join("slot")).unwrap();
        let root = temp.path().canonicalize().unwrap();
        let explorer = FilesystemExplorer::new(&root).unwrap();
        let outside = outside.path().to_owned();
        let worker = std::thread::spawn(move || {
            for _ in 0..200 {
                fs::rename(root.join("slot"), root.join("parked")).unwrap();
                symlink(&outside, root.join("slot")).unwrap();
                fs::remove_file(root.join("slot")).unwrap();
                fs::rename(root.join("parked"), root.join("slot")).unwrap();
            }
        });
        for _ in 0..500 {
            assert!(explorer.metadata(Path::new("slot/secret")).is_err());
            if let Ok(listing) = explorer.list(Path::new("slot"), 10) {
                assert!(listing.entries.is_empty());
            }
        }
        worker.join().unwrap();
    }
}
