use super::{SyscallEvent, TraceReport};
use std::collections::{BTreeMap, BTreeSet};

struct Pending {
    timestamp: u64,
    name: String,
    arguments: String,
    raw: String,
}

pub(super) struct Parser {
    tids: BTreeSet<u32>,
    pending: BTreeMap<u32, Pending>,
    next_id: usize,
}

impl Parser {
    pub fn new(tids: Vec<u32>) -> Self {
        Self {
            tids: tids.into_iter().collect(),
            pending: BTreeMap::new(),
            next_id: 0,
        }
    }

    pub fn line(&mut self, line: &str, report: &mut TraceReport) {
        if let Some(message) = line.strip_prefix("strace: Process ")
            && let Some(id) = message.strip_suffix(" attached")
            && let Ok(tid) = id.parse::<u32>()
            && self.tids.contains(&tid)
        {
            if !report.attached_tids.contains(&tid) {
                report.attached_tids.push(tid);
            }
            return;
        }
        let Some((tid, timestamp, body)) = self.prefix(line) else {
            if line.starts_with("[pid ") || line.as_bytes().first().is_some_and(u8::is_ascii_digit)
            {
                report.limits.unparsed_records += 1;
            }
            report.diagnostic(line.to_owned());
            return;
        };
        if !self.tids.contains(&tid) {
            report.diagnostic(format!("unselected TID record (not attributed): {line}"));
            return;
        }
        if body.starts_with("--- ") || body.starts_with("+++ ") {
            report.diagnostic(line.to_owned());
            return;
        }
        if let Some(body) = body.strip_suffix("<unfinished ...>") {
            let Some((name, args)) = call(body) else {
                report.limits.unparsed_records += 1;
                report.diagnostic(format!("unparsed unfinished record: {line}"));
                return;
            };
            if let Some(old) = self.pending.remove(&tid) {
                self.incomplete(tid, old, report);
            }
            self.pending.insert(
                tid,
                Pending {
                    timestamp,
                    name: name.into(),
                    arguments: args.into(),
                    raw: line.into(),
                },
            );
            return;
        }
        if let Some(body) = body.strip_prefix("<... ") {
            let Some((name, rest)) = body.split_once(" resumed>") else {
                report.limits.unparsed_records += 1;
                report.diagnostic(format!("unparsed resumed record: {line}"));
                return;
            };
            let Some(pending) = self.pending.remove(&tid) else {
                report.limits.unparsed_records += 1;
                report.diagnostic(format!("resumed syscall without captured entry: {line}"));
                return;
            };
            if name != pending.name {
                report.limits.unparsed_records += 1;
                self.incomplete(tid, pending, report);
                report.diagnostic(format!(
                    "resumed syscall does not match pending entry: {line}"
                ));
                return;
            }
            let joined = format!("{}({}{}", pending.name, pending.arguments, rest);
            if !self.complete(
                tid,
                pending.timestamp,
                &joined,
                vec![pending.raw.clone(), line.into()],
                report,
            ) {
                report.limits.unparsed_records += 1;
                self.incomplete(tid, pending, report);
                report.diagnostic(format!("unparsed resumed record: {line}"));
            }
            return;
        }
        if !self.complete(tid, timestamp, body, vec![line.into()], report) {
            report.limits.unparsed_records += 1;
            report.diagnostic(format!("unparsed syscall record: {line}"));
        }
    }

    fn prefix<'a>(&self, line: &'a str) -> Option<(u32, u64, &'a str)> {
        let mut body = line.trim_start();
        let tid;
        if let Some(rest) = body.strip_prefix("[pid ") {
            let (id, rest) = rest.split_once(']')?;
            tid = id.trim().parse().ok()?;
            body = rest.trim_start();
        } else {
            let (first, rest) = body.split_once(char::is_whitespace)?;
            if !first.contains('.') {
                tid = first.parse().ok()?;
                body = rest.trim_start();
            } else if self.tids.len() == 1 {
                tid = *self.tids.first()?;
            } else {
                return None;
            }
        }
        let (time, rest) = body.split_once(char::is_whitespace)?;
        Some((tid, decimal_ns(time)?, rest.trim_start()))
    }

    fn complete(
        &mut self,
        tid: u32,
        timestamp: u64,
        body: &str,
        raw: Vec<String>,
        report: &mut TraceReport,
    ) -> bool {
        let Some((name, rest)) = call(body) else {
            return false;
        };
        let Some((arguments, returned)) = rest.rsplit_once(") = ") else {
            return false;
        };
        if returned == "?" {
            let id = self.id();
            if report.events.len() < report.options.max_events {
                report.events.push(SyscallEvent {
                    id,
                    tid,
                    syscall: name.into(),
                    arguments: arguments.into(),
                    result: Some("?".into()),
                    error: None,
                    entry_unix_ns: timestamp.to_string(),
                    return_unix_ns: None,
                    duration_ns: None,
                    complete: false,
                    raw,
                });
            }
            return true;
        }
        let Some((result, elapsed)) = returned.rsplit_once(" <") else {
            return false;
        };
        let Some(duration) = elapsed.strip_suffix('>').and_then(decimal_ns) else {
            return false;
        };
        let Some(end) = timestamp.checked_add(duration) else {
            return false;
        };
        let error = result
            .strip_prefix("-1 ")
            .and_then(|s| s.split_whitespace().next())
            .map(String::from);
        let complete = !result.starts_with('?');
        let id = self.id();
        if report.events.len() >= report.options.max_events {
            report.limits.event_limit_reached = true;
            return true;
        }
        report.events.push(SyscallEvent {
            id,
            tid,
            syscall: name.into(),
            arguments: arguments.into(),
            result: Some(result.into()),
            error,
            entry_unix_ns: timestamp.to_string(),
            return_unix_ns: complete.then(|| end.to_string()),
            duration_ns: Some(duration.to_string()),
            complete,
            raw,
        });
        true
    }

    fn id(&mut self) -> usize {
        let id = self.next_id;
        self.next_id += 1;
        id
    }

    fn incomplete(&mut self, tid: u32, pending: Pending, report: &mut TraceReport) {
        if report.events.len() >= report.options.max_events {
            report.limits.event_limit_reached = true;
            return;
        }
        let id = self.id();
        report.events.push(SyscallEvent {
            id,
            tid,
            syscall: pending.name,
            arguments: pending.arguments,
            result: None,
            error: None,
            entry_unix_ns: pending.timestamp.to_string(),
            return_unix_ns: None,
            duration_ns: None,
            complete: false,
            raw: vec![pending.raw],
        });
    }

    pub fn finish(&mut self, report: &mut TraceReport) {
        for (tid, pending) in std::mem::take(&mut self.pending) {
            self.incomplete(tid, pending, report);
        }
    }
}

fn call(body: &str) -> Option<(&str, &str)> {
    let (name, args) = body.split_once('(')?;
    if name.is_empty() || !name.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'_') {
        return None;
    }
    Some((name, args))
}

pub(super) fn decimal_ns(text: &str) -> Option<u64> {
    let (seconds, fraction) = text.split_once('.')?;
    if fraction.is_empty()
        || fraction.len() > 9
        || !fraction.bytes().all(|c| c.is_ascii_digit())
        || !seconds.bytes().all(|c| c.is_ascii_digit())
    {
        return None;
    }
    seconds
        .parse::<u64>()
        .ok()?
        .checked_mul(1_000_000_000)?
        .checked_add(
            fraction
                .parse::<u64>()
                .ok()?
                .checked_mul(10_u64.pow(9 - fraction.len() as u32))?,
        )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn exact_timestamps_and_invalid_numbers() {
        assert_eq!(
            decimal_ns("1700000000.000001"),
            Some(1_700_000_000_000_001_000)
        );
        for bad in [
            "1",
            "1.1234567890",
            "nan.1",
            "1.-1",
            "18446744073709551615.0",
        ] {
            assert_eq!(decimal_ns(bad), None);
        }
    }
}
