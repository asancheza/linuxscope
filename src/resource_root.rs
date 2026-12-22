//! Descriptor-relative, no-follow access shared by resource collectors.
use anyhow::{Context, Result, bail};
use std::path::{Component, Path};

pub(crate) fn relative(path: &Path) -> Result<()> {
    #[cfg(unix)]
    {
        use std::os::unix::ffi::OsStrExt;
        if path.as_os_str().as_bytes().len() > 4096 {
            bail!("relative resource path exceeds 4096 bytes");
        }
    }
    if path.is_absolute()
        || path
            .components()
            .any(|c| !matches!(c, Component::Normal(_) | Component::CurDir))
    {
        bail!("path must be relative to the configured root without '..'");
    }
    Ok(())
}

#[cfg(unix)]
mod unix {
    use super::*;
    #[cfg(not(target_os = "linux"))]
    use std::os::unix::fs::MetadataExt;
    use std::{
        ffi::CString,
        fs::File,
        os::{
            fd::{AsRawFd, FromRawFd},
            unix::ffi::OsStrExt,
        },
    };

    pub(crate) struct Root {
        file: File,
    }

    fn open_at(fd: i32, name: &std::ffi::OsStr, flags: i32) -> Result<File> {
        let name = CString::new(name.as_bytes())?;
        #[cfg(target_os = "linux")]
        let nofollow = libc::O_NOFOLLOW;
        #[cfg(not(target_os = "linux"))]
        let nofollow = if flags & libc::O_SYMLINK != 0 {
            0
        } else {
            libc::O_NOFOLLOW
        };
        let fd = unsafe { libc::openat(fd, name.as_ptr(), flags | nofollow | libc::O_CLOEXEC) };
        if fd < 0 {
            return Err(std::io::Error::last_os_error()).context("opening no-follow resource path");
        }
        Ok(unsafe { File::from_raw_fd(fd) })
    }

    impl Root {
        pub(crate) fn new(path: &Path) -> Result<Self> {
            if !path.is_absolute() {
                bail!("configured root must be an explicit absolute path");
            }
            let mut file = File::open("/")?;
            for component in path.components() {
                match component {
                    Component::RootDir | Component::CurDir => {}
                    Component::Normal(name) => {
                        file = open_at(
                            file.as_raw_fd(),
                            name,
                            libc::O_RDONLY | libc::O_DIRECTORY | libc::O_NONBLOCK,
                        )?;
                    }
                    _ => bail!("configured root cannot contain '..'"),
                }
            }
            Ok(Self { file })
        }

        pub(crate) fn open(&self, path: &Path, directory: bool) -> Result<File> {
            let flags =
                libc::O_RDONLY | libc::O_NONBLOCK | if directory { libc::O_DIRECTORY } else { 0 };
            self.open_flags(path, flags)
        }

        fn open_flags(&self, path: &Path, flags: i32) -> Result<File> {
            relative(path)?;
            #[cfg(target_os = "linux")]
            {
                // Resolve from the root on every operation; never follow links or cross mounts.
                #[repr(C)]
                struct OpenHow {
                    flags: u64,
                    mode: u64,
                    resolve: u64,
                }
                let path = if path.as_os_str().is_empty() {
                    Path::new(".")
                } else {
                    path
                };
                let name = CString::new(path.as_os_str().as_bytes())?;
                let how = OpenHow {
                    flags: (flags | libc::O_CLOEXEC | libc::O_NOFOLLOW) as u64,
                    mode: 0,
                    resolve: 0x01 | 0x02 | 0x04 | 0x08, // NO_XDEV, NO_MAGICLINKS, NO_SYMLINKS, BENEATH
                };
                let fd = unsafe {
                    libc::syscall(
                        libc::SYS_openat2,
                        self.file.as_raw_fd(),
                        name.as_ptr(),
                        &how,
                        std::mem::size_of::<OpenHow>(),
                    )
                };
                if fd < 0 {
                    return Err(std::io::Error::last_os_error()).context(
                        "rooted openat2 (Linux 5.6+ required; links/mount crossings denied)",
                    );
                }
                Ok(unsafe { File::from_raw_fd(fd as i32) })
            }
            #[cfg(not(target_os = "linux"))]
            {
                let mut file = open_at(
                    self.file.as_raw_fd(),
                    std::ffi::OsStr::new("."),
                    libc::O_RDONLY | libc::O_DIRECTORY | libc::O_NONBLOCK,
                )?;
                let components: Vec<_> = path
                    .components()
                    .filter_map(|c| match c {
                        Component::Normal(name) => Some(name),
                        _ => None,
                    })
                    .collect();
                let device = self.file.metadata()?.dev();
                for (i, name) in components.iter().enumerate() {
                    file = open_at(
                        file.as_raw_fd(),
                        name,
                        if i + 1 == components.len() {
                            flags
                        } else {
                            libc::O_RDONLY | libc::O_DIRECTORY | libc::O_NONBLOCK
                        },
                    )?;
                    if file.metadata()?.dev() != device {
                        bail!("mount/device crossing denied");
                    }
                }
                Ok(file)
            }
        }

        pub(crate) fn metadata(&self, path: &Path) -> Result<std::fs::Metadata> {
            // Linux O_PATH does not open devices/FIFOs, invoke drivers, or read file contents.
            #[cfg(target_os = "linux")]
            {
                Ok(self.open_flags(path, libc::O_PATH)?.metadata()?)
            }
            #[cfg(not(target_os = "linux"))]
            {
                relative(path)?;
                let parent = path.parent().unwrap_or(Path::new(""));
                let Some(name) = path.file_name() else {
                    return self.file.metadata().map_err(Into::into);
                };
                let directory = self.open(parent, true)?;
                // std does not expose a Metadata constructor; metadata-only O_EVTONLY avoids data access.
                let file = open_at(
                    directory.as_raw_fd(),
                    name,
                    libc::O_EVTONLY | libc::O_SYMLINK,
                )?;
                let metadata = file.metadata()?;
                if metadata.dev() != self.file.metadata()?.dev() {
                    bail!("mount/device crossing denied");
                }
                Ok(metadata)
            }
        }
    }
}

#[cfg(unix)]
pub(crate) use unix::Root;
