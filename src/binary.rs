use anyhow::{Context, Result, bail};
use goblin::elf::{Elf, header, program_header};
use serde::Serialize;
use std::{fs::File, io::Read, path::Path};

const MAX_BYTES: u64 = 128 * 1024 * 1024;

#[derive(Debug, Serialize)]
pub struct BinaryReport {
    pub path: String,
    pub pid: Option<u32>,
    pub process_start_ticks: Option<String>,
    pub file_bytes: u64,
    pub class: String,
    pub byte_order: String,
    pub architecture: String,
    pub elf_type: String,
    pub entry: String,
    pub interpreter: Option<String>,
    pub needed_libraries: Vec<String>,
    pub static_symbol_entries: usize,
    pub dynamic_symbol_entries: usize,
    pub segments: Vec<Segment>,
    pub sections: Vec<Section>,
    pub note: String,
}

#[derive(Debug, Serialize)]
pub struct Segment {
    pub kind: String,
    pub permissions: String,
    pub offset: String,
    pub virtual_address: String,
    pub file_bytes: String,
    pub memory_bytes: String,
}

#[derive(Debug, Serialize)]
pub struct Section {
    pub name: String,
    pub address: String,
    pub offset: String,
    pub size_bytes: String,
}

pub fn inspect(path: &Path) -> Result<BinaryReport> {
    let file = File::open(path).with_context(|| format!("opening ELF {}", path.display()))?;
    let metadata = file.metadata()?;
    if !metadata.is_file() || metadata.len() > MAX_BYTES {
        bail!("ELF inspection requires a regular file no larger than 128 MiB");
    }
    let mut bytes = Vec::new();
    file.take(MAX_BYTES + 1).read_to_end(&mut bytes)?;
    if bytes.len() as u64 > MAX_BYTES {
        bail!("ELF grew beyond the 128 MiB inspection limit");
    }
    parse(&path.to_string_lossy(), &bytes)
}

pub fn inspect_pid(pid: u32) -> Result<BinaryReport> {
    let before = crate::collector::process(pid)?;
    let mut report = inspect(&Path::new("/proc").join(pid.to_string()).join("exe"))?;
    let after = crate::collector::process(pid)?;
    if before.start_ticks != after.start_ticks {
        bail!("PID {pid} was reused during ELF inspection");
    }
    report.pid = Some(pid);
    report.process_start_ticks = Some(before.start_ticks.to_string());
    Ok(report)
}

fn parse(path: &str, bytes: &[u8]) -> Result<BinaryReport> {
    let elf = Elf::parse(bytes).context("parsing ELF (only ELF files are supported)")?;
    let segments = elf
        .program_headers
        .iter()
        .map(|segment| Segment {
            kind: match segment.p_type {
                program_header::PT_LOAD => "LOAD".into(),
                program_header::PT_INTERP => "INTERP".into(),
                program_header::PT_DYNAMIC => "DYNAMIC".into(),
                program_header::PT_NOTE => "NOTE".into(),
                program_header::PT_PHDR => "PHDR".into(),
                program_header::PT_TLS => "TLS".into(),
                program_header::PT_GNU_STACK => "GNU_STACK".into(),
                program_header::PT_GNU_RELRO => "GNU_RELRO".into(),
                other => format!("0x{other:x}"),
            },
            permissions: format!(
                "{}{}{}",
                if segment.p_flags & program_header::PF_R != 0 {
                    "R"
                } else {
                    "-"
                },
                if segment.p_flags & program_header::PF_W != 0 {
                    "W"
                } else {
                    "-"
                },
                if segment.p_flags & program_header::PF_X != 0 {
                    "X"
                } else {
                    "-"
                }
            ),
            offset: format!("0x{:x}", segment.p_offset),
            virtual_address: format!("0x{:x}", segment.p_vaddr),
            file_bytes: segment.p_filesz.to_string(),
            memory_bytes: segment.p_memsz.to_string(),
        })
        .collect();
    let sections = elf
        .section_headers
        .iter()
        .map(|section| {
            let name = elf
                .shdr_strtab
                .get_at(section.sh_name)
                .context("invalid ELF section-name offset")?;
            Ok(Section {
                name: if name.is_empty() {
                    "(unnamed)".into()
                } else {
                    name.into()
                },
                address: format!("0x{:x}", section.sh_addr),
                offset: format!("0x{:x}", section.sh_offset),
                size_bytes: section.sh_size.to_string(),
            })
        })
        .collect::<Result<_>>()?;
    Ok(BinaryReport {
        path: path.into(), pid: None, process_start_ticks: None, file_bytes: bytes.len() as u64,
        class: if elf.is_64 { "ELF64" } else { "ELF32" }.into(),
        byte_order: if elf.little_endian { "little-endian" } else { "big-endian" }.into(),
        architecture: match elf.header.e_machine {
            header::EM_X86_64 => "x86_64".into(),
            header::EM_386 => "x86".into(),
            header::EM_AARCH64 => "aarch64".into(),
            header::EM_ARM => "arm".into(),
            header::EM_RISCV => "riscv".into(),
            other => format!("ELF machine {other}"),
        },
        elf_type: match elf.header.e_type {
            header::ET_EXEC => "ET_EXEC",
            header::ET_DYN => "ET_DYN (PIE or shared object)",
            header::ET_REL => "ET_REL",
            header::ET_CORE => "ET_CORE",
            _ => "Other ELF type",
        }.into(),
        entry: format!("0x{:x}", elf.entry),
        interpreter: elf.interpreter.map(String::from),
        needed_libraries: elf.libraries.iter().map(|name| (*name).into()).collect(),
        static_symbol_entries: elf.syms.len(),
        dynamic_symbol_entries: elf.dynsyms.len(),
        segments, sections,
        note: "Static ELF inspection only; the file was not executed. DT_NEEDED names are declarations, not resolved/transitive libraries. Segments drive loading; sections describe link/debug organization. ELF entry is a virtual address before any runtime load bias, not necessarily main. An interpreter may execute first. A PID's executable can change during non-atomic observation.".into(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_minimal_elf_and_rejects_non_elf_or_truncated_headers() {
        let mut bytes = [0u8; 64];
        bytes[..7].copy_from_slice(b"\x7fELF\x02\x01\x01");
        bytes[16..18].copy_from_slice(&header::ET_EXEC.to_le_bytes());
        bytes[18..20].copy_from_slice(&header::EM_X86_64.to_le_bytes());
        bytes[20..24].copy_from_slice(&1u32.to_le_bytes());
        bytes[24..32].copy_from_slice(&0x401000u64.to_le_bytes());
        bytes[52..54].copy_from_slice(&64u16.to_le_bytes());
        let report = parse("fixture", &bytes).unwrap();
        assert_eq!(report.entry, "0x401000");
        assert_eq!(report.architecture, "x86_64");
        assert!(report.interpreter.is_none());
        assert!(report.segments.is_empty());
        assert!(parse("text", b"not ELF").is_err());
        assert!(parse("truncated", &bytes[..20]).is_err());
    }

    #[test]
    #[cfg(target_os = "linux")]
    fn inspects_real_executable_without_running_it() {
        let report = inspect_pid(std::process::id()).unwrap();
        assert_eq!(report.pid, Some(std::process::id()));
        assert!(report.segments.iter().any(|segment| segment.kind == "LOAD"));
        assert!(
            report
                .sections
                .iter()
                .any(|section| section.name == ".text")
        );
    }
}
