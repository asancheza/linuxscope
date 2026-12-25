pub mod binary;
pub mod boot;
pub mod capabilities;
pub mod collector;
pub mod cpu;
pub mod debugger;
pub mod health;
pub mod investigation;
pub mod kernel_types;
pub mod lab;
pub mod memory;
pub mod model;
pub mod profiling;
pub mod resolver;
mod resource_io;
mod resource_root;
pub mod storage;
pub mod tracing;
pub mod traffic;
pub mod tui;
pub mod web;

pub const FD_EXPLANATION: &str = "\
A file descriptor is an index in a process's descriptor table.
An open file description (OFD) is a kernel object holding the offset and
file status flags. An inode represents a filesystem object, not its name.

open(path) twice: two FDs, two OFDs, usually the same filesystem object.
dup(fd): two FDs sharing one OFD, including its offset and status flags.
fork(): the child inherits descriptors referring to the same OFDs.
FD_CLOEXEC is per descriptor; it is not an OFD status flag.
unlink(path): removes a directory entry, not an open descriptor.
The inode/data can remain while open references or other hard links exist.

An inode number alone is not globally unique: include the filesystem/device.
/proc/PID/fdinfo exposes position, flags, mount ID and often inode.
Matching inode, position and flags DOES NOT prove that two FDs share an OFD.
LinuxScope does not invent OFD edges from those observations.
Linux kcmp(KCMP_FILE) can compare OFDs when permitted, but is not used here.

Inspect a live process:
  ls -l /proc/PID/fd
  cat /proc/PID/fdinfo/FD
  cat /proc/PID/limits
  lsof -p PID

Run `linuxscope lab run fd-relations` for a controlled demonstration.";
