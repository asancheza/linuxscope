use anyhow::{Context, Result, bail};
use std::{ffi::OsString, io::IsTerminal, path::Path, process::Command};

pub fn run(program: &Path, args: &[OsString]) -> Result<()> {
    if !cfg!(target_os = "linux") {
        bail!("the execution debugger requires Linux and an installed GDB");
    }
    if !std::io::stdin().is_terminal() || !std::io::stdout().is_terminal() {
        bail!(
            "debug requires an interactive terminal; binary inspection is available with `linuxscope binary PATH`"
        );
    }
    let path = program
        .canonicalize()
        .context("resolving executable path")?;
    let elf = crate::binary::inspect(&path)?;
    eprintln!(
        "{} | {} | ELF entry {}",
        elf.path.escape_debug(),
        elf.architecture,
        elf.entry
    );
    eprintln!(
        "Launching GDB with starti to request a stop at the first instruction (often the ELF interpreter)."
    );
    eprintln!(
        "This executes your selected program. It is not a sandbox and does not elevate privileges."
    );
    eprintln!("GDB: info inferiors | info proc mappings | info registers | x/8i $pc");
    eprintln!(
        "Step: si / ni | break main + continue (symbols required) | catch syscall + continue"
    );
    eprintln!(
        "Threads: info threads | thread apply all bt | quit: terminates the owned inferior after confirmation"
    );
    let status = Command::new("gdb")
        .args([
            "--nx",
            "--nh",
            "--quiet",
            "-iex",
            "set auto-load off",
            "-iex",
            "set startup-with-shell off",
            "-ex",
            "starti",
            "--args",
        ])
        .arg(&path)
        .args(args)
        .status()
        .context(
            "starting GDB; install gdb on this Linux host (no automatic installation or sudo)",
        )?;
    if !status.success() {
        bail!("GDB exited unsuccessfully: {status}");
    }
    Ok(())
}
