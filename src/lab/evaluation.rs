use anyhow::{Context, Result, ensure};
use serde_json::{Value, json};

#[cfg(test)]
mod tests;

pub(super) fn safety(config: &Value, image_id: &str) -> Result<()> {
    for (path, expected) in [
        ("/Config/User", json!("65534:65534")),
        ("/Image", json!(image_id)),
        ("/HostConfig/NetworkMode", json!("none")),
        ("/HostConfig/Privileged", json!(false)),
        ("/HostConfig/ReadonlyRootfs", json!(true)),
        ("/HostConfig/Memory", json!(67108864)),
        ("/HostConfig/MemorySwap", json!(67108864)),
        ("/HostConfig/NanoCpus", json!(250000000)),
        ("/HostConfig/PidsLimit", json!(32)),
        ("/HostConfig/Init", json!(true)),
        ("/HostConfig/AutoRemove", json!(true)),
        ("/HostConfig/PidMode", json!("")),
        ("/HostConfig/Tmpfs/~1tmp", json!("rw,noexec,nosuid,size=8m")),
    ] {
        ensure!(
            config.pointer(path) == Some(&expected),
            "inspected safety setting disagrees: {path}"
        );
    }
    for path in ["/HostConfig/Binds", "/HostConfig/Devices"] {
        ensure!(
            config
                .pointer(path)
                .is_some_and(|v| v.is_null() || v.as_array().is_some_and(Vec::is_empty)),
            "unexpected host mounts/devices: {path}"
        );
    }
    let caps = config
        .pointer("/HostConfig/CapDrop")
        .and_then(Value::as_array)
        .context("missing inspected capabilities")?;
    ensure!(
        caps.contains(&json!("ALL")),
        "all capabilities must be dropped"
    );
    let security = config
        .pointer("/HostConfig/SecurityOpt")
        .and_then(Value::as_array)
        .context("missing inspected security options")?;
    ensure!(
        security.iter().any(|v| v
            .as_str()
            .is_some_and(|s| s == "no-new-privileges" || s == "no-new-privileges=true")),
        "no-new-privileges missing"
    );
    let limits = config
        .pointer("/HostConfig/Ulimits")
        .and_then(Value::as_array)
        .context("missing inspected FD limit")?;
    ensure!(
        limits
            .iter()
            .any(|v| v["Name"] == "nofile" && v["Soft"] == 64 && v["Hard"] == 64),
        "inspected FD limit must be 64:64"
    );
    let mounts = config["Mounts"]
        .as_array()
        .context("missing inspected mount list")?;
    ensure!(
        mounts
            .iter()
            .all(|m| m["Type"] == "tmpfs" && m["Destination"] == "/tmp"),
        "unexpected persistent/host mount"
    );
    Ok(())
}

fn equal(event: &Value, field: &str, expected: Value) -> Result<()> {
    ensure!(
        event.get(field) == Some(&expected),
        "evaluation disagrees at {field}: expected {expected}"
    );
    Ok(())
}

fn number(event: &Value, field: &str) -> Result<f64> {
    let value = event
        .get(field)
        .and_then(Value::as_f64)
        .with_context(|| format!("missing numeric evidence: {field}"))?;
    ensure!(
        value.is_finite() && value >= 0.,
        "invalid numeric evidence: {field}"
    );
    Ok(value)
}

pub(super) fn evidence(family: &str, hold: u64, output: &str) -> Result<Value> {
    let events: Vec<Value> = output
        .lines()
        .filter(|line| !line.trim().is_empty())
        .map(|line| serde_json::from_str(line).context("lab emitted malformed/non-JSON evidence"))
        .collect::<Result<_>>()?;
    let observed_name = match family {
        "fd-exhaustion" | "deleted-open" | "cpu-throttling" => family,
        "zombies" => "zombie",
        _ => anyhow::bail!("unsupported evaluation family"),
    };
    ensure!(
        events.len() == 5,
        "evaluation requires exactly five ordered evidence records, not exit status alone"
    );
    for (event, name) in
        events
            .iter()
            .zip(["started", observed_name, "observe", "recovered", "complete"])
    {
        equal(event, "event", json!(name))?;
    }

    let (started, observed, scope, recovered, complete) =
        (&events[0], &events[1], &events[2], &events[3], &events[4]);
    equal(started, "schema", json!(1))?;
    equal(started, "family", json!(family))?;
    equal(started, "uid", json!(65534))?;
    equal(started, "native", json!(true))?;
    equal(started, "deadline_seconds", json!(hold + 12))?;
    equal(started, "active_non_loopback_interfaces", json!([]))?;
    ensure!(
        started["pid"].as_u64().is_some_and(|pid| pid > 1),
        "invalid workload PID"
    );
    equal(scope, "pid", started["pid"].clone())?;
    equal(scope, "seconds", json!(hold))?;
    equal(complete, "family", json!(family))?;
    let criteria = match family {
        "fd-exhaustion" => {
            equal(observed, "errno", json!(24))?;
            equal(observed, "soft_limit", json!(64))?;
            equal(observed, "highest_fd", json!(63))?;
            let opened = number(observed, "opened")?;
            ensure!(opened > 0. && opened <= 61., "invalid exhausted FD count");
            equal(recovered, "released", observed["opened"].clone())?;
            equal(recovered, "open_succeeded", json!(true))?;
            ensure!(
                number(recovered, "reopened_fd")? < 64.,
                "reopen is outside allocatable FD range"
            );
            "EMFILE=24 at FD63/limit64, same opened/released count, real reopen below limit"
        }
        "zombies" => {
            equal(observed, "state", json!("Z"))?;
            equal(observed, "parent_pid", started["pid"].clone())?;
            ensure!(
                number(observed, "child_pid")? > 1. && observed["child_pid"] != started["pid"],
                "invalid child identity"
            );
            equal(recovered, "waited_pid", observed["child_pid"].clone())?;
            equal(recovered, "wait_exit_status", json!(23))?;
            equal(recovered, "raw_wait_status", json!(23 << 8))?;
            equal(recovered, "proc_entry_exists", json!(false))?;
            "same child observed Z, waitpid returned child/status23, proc entry absent"
        }
        "deleted-open" => {
            ensure!(
                observed["fd"].as_u64().is_some_and(|fd| fd < 64),
                "invalid deleted-file FD"
            );
            equal(observed, "nlink", json!(0))?;
            equal(observed, "path_exists", json!(false))?;
            equal(observed, "size_bytes", json!(1048576))?;
            equal(observed, "read_after_unlink", json!("L"))?;
            number(observed, "allocated_blocks_512")?;
            equal(recovered, "closed_fd", observed["fd"].clone())?;
            equal(recovered, "close_probe_errno", json!(9))?;
            equal(recovered, "descriptor_closed", json!(true))?;
            "nlink0/path absent, 1MiB object readable, same FD rejects fstat with EBADF=9 after close"
        }
        "cpu-throttling" => {
            let period = number(observed, "period_us")?;
            ensure!(
                period > 0. && number(observed, "quota_us")? / period == 0.25,
                "CPU quota ratio disagrees"
            );
            let wall = number(observed, "wall_seconds")?;
            ensure!(
                (3.0..12.0).contains(&wall)
                    && number(observed, "process_cpu_seconds")? / wall < 0.55,
                "busy interval CPU/wall evidence disagrees"
            );
            let delta = &observed["interval"];
            for key in ["nr_periods", "nr_throttled", "throttled_usec"] {
                let before = number(&observed["before"], key)?;
                let after = number(&observed["after"], key)?;
                ensure!(
                    after >= before && after - before == number(delta, key)?,
                    "reported interval disagrees with raw counters: {key}"
                );
            }
            ensure!(
                number(delta, "nr_periods")? > 0.
                    && number(delta, "nr_throttled")? > 0.
                    && number(delta, "nr_throttled")? <= number(delta, "nr_periods")?
                    && number(delta, "throttled_usec")? > 0.,
                "no consistent interval throttling"
            );
            equal(recovered, "busy_loop_stopped", json!(true))?;
            let quiet_wall = number(recovered, "quiet_wall_seconds")?;
            ensure!(
                quiet_wall >= 0.5 && number(recovered, "quiet_cpu_seconds")? / quiet_wall < 0.1,
                "recovery disagrees: quiet interval still consumes busy CPU"
            );
            "quota .25, >=3s busy interval, positive consistent throttling deltas, CPU/wall<.55, quiet CPU/wall<.1"
        }
        _ => unreachable!(),
    };
    Ok(
        json!({"event":"evaluation", "status":"passed", "family":family,
        "criteria":criteria, "boundary":"audited fixed-workload evidence plus Docker-inspected isolation; not a host incident diagnosis or image attestation"}),
    )
}
