use anyhow::{Context, Result, bail};
use std::{fs::File, io::Read, path::Path, time::Duration};

pub(crate) fn read_bounded(path: &Path, limit: u64) -> Result<String> {
    let file = File::open(path).with_context(|| format!("opening {}", path.display()))?;
    read_file(file, limit).with_context(|| format!("reading {}", path.display()))
}

pub(crate) fn read_file(file: File, limit: u64) -> Result<String> {
    let mut text = String::new();
    file.take(limit + 1).read_to_string(&mut text)?;
    if text.len() as u64 > limit {
        bail!("text exceeds {limit} byte collection limit");
    }
    Ok(text)
}

pub(crate) fn interval(interval: Duration) -> Result<()> {
    if !(Duration::from_millis(50)..=Duration::from_secs(2)).contains(&interval) {
        bail!("sampling interval must be between 50 and 2000 milliseconds");
    }
    Ok(())
}

pub(crate) fn rate(before: u64, after: u64, seconds: f64) -> Option<f64> {
    if !seconds.is_finite() || seconds <= 0.0 {
        return None;
    }
    after
        .checked_sub(before)
        .map(|delta| delta as f64 / seconds)
}

#[derive(Debug)]
pub(crate) struct ProcessCounters {
    pub start: u64,
    pub minor: u64,
    pub major: u64,
}

pub(crate) fn stat(pid: u32) -> Result<ProcessCounters> {
    parse_stat(
        pid,
        &read_bounded(
            &Path::new("/proc").join(pid.to_string()).join("stat"),
            65536,
        )?,
    )
}

pub(crate) fn parse_stat(pid: u32, text: &str) -> Result<ProcessCounters> {
    let (observed, _) = text.split_once(' ').context("missing stat PID")?;
    if observed.parse::<u32>()? != pid {
        bail!("stat PID does not match requested process");
    }

    let close = text.rfind(')').context("missing stat name boundary")?;
    let fields: Vec<_> = text[close + 1..].split_whitespace().collect();
    if fields.len() < 20 {
        bail!("truncated process stat");
    }
    Ok(ProcessCounters {
        start: fields[19].parse()?,
        minor: fields[7].parse()?,
        major: fields[9].parse()?,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn faults_stat_supports_parentheses_identity_and_excludes_child_faults() {
        let mut fields = vec!["0"; 22];
        fields[0] = "S";
        fields[7] = "123";
        fields[8] = "9999";
        fields[9] = "7";
        fields[10] = "8888";
        fields[19] = "18446744073709551615";
        let text = format!("42 (a (nested) name) {}", fields.join(" "));
        let counters = parse_stat(42, &text).unwrap();
        assert_eq!(counters.minor, 123);
        assert_eq!(counters.major, 7);
        assert_eq!(counters.start, u64::MAX);
        assert!(parse_stat(43, &text).is_err());
        assert!(parse_stat(42, "42 (truncated) S 0").is_err());
        assert_eq!(rate(3, 5, 0.5), Some(4.0));
        assert_eq!(rate(5, 3, 0.5), None);
        assert_eq!(rate(3, 3, 0.5), Some(0.0));
        assert_eq!(rate(3, 5, 0.0), None);
        assert_eq!(rate(3, 5, f64::NAN), None);
    }
}
