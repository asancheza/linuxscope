use super::{PerfCounter, TraceReport};

pub(super) fn line(line: &str, report: &mut TraceReport) {
    if report.counters.len() >= report.options.max_events {
        report.limits.event_limit_reached = true;
        return;
    }
    let fields: Vec<_> = line.split('\t').collect();
    if fields.len() < 3
        || ![
            "task-clock",
            "context-switches",
            "cpu-migrations",
            "page-faults",
            "cycles",
            "instructions",
        ]
        .contains(&fields[2].trim())
    {
        if !line.trim().is_empty() {
            report.diagnostic(line.into());
        }
        return;
    }
    let number = fields[0].trim();
    let value = number
        .parse::<f64>()
        .ok()
        .filter(|v| v.is_finite() && *v >= 0.0);
    let availability = if value.is_some() { "available" } else { number };
    let runtime_ns = fields
        .get(3)
        .and_then(|s| s.trim().parse::<u64>().ok())
        .map(|n| n.to_string());
    let running_percent = fields
        .get(4)
        .and_then(|s| s.trim().parse::<f64>().ok())
        .filter(|n| n.is_finite() && (0.0..=100.0).contains(n));
    report.counters.push(PerfCounter {
        event: fields[2].trim().into(),
        value,
        unit: fields[1].trim().into(),
        availability: availability.into(),
        runtime_ns,
        running_percent,
        raw: line.into(),
    });
}
