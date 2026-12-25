use super::*;

fn records(family: &str) -> Vec<Value> {
    let (observed, recovered) = match family {
        "fd-exhaustion" => (
            json!({"event":family,"errno":24,"soft_limit":64,"highest_fd":63,"opened":61}),
            json!({"event":"recovered","released":61,"open_succeeded":true,"reopened_fd":3}),
        ),
        "zombies" => (
            json!({"event":"zombie","state":"Z","child_pid":7,"parent_pid":6}),
            json!({"event":"recovered","waited_pid":7,"raw_wait_status":5888,"wait_exit_status":23,"proc_entry_exists":false}),
        ),
        "deleted-open" => (
            json!({"event":family,"fd":3,"nlink":0,"path_exists":false,"size_bytes":1048576,"read_after_unlink":"L","allocated_blocks_512":2048}),
            json!({"event":"recovered","closed_fd":3,"close_probe_errno":9,"descriptor_closed":true}),
        ),
        "cpu-throttling" => (
            json!({"event":family,"quota_us":25000,"period_us":100000,"wall_seconds":3.01,"process_cpu_seconds":0.75,
            "before":{"nr_periods":10,"nr_throttled":2,"throttled_usec":100},
            "after":{"nr_periods":40,"nr_throttled":22,"throttled_usec":2200100},
            "interval":{"nr_periods":30,"nr_throttled":20,"throttled_usec":2200000}}),
            json!({"event":"recovered","busy_loop_stopped":true,"quiet_wall_seconds":0.6,"quiet_cpu_seconds":0.0001}),
        ),
        _ => unreachable!(),
    };
    vec![
        json!({"event":"started","schema":1,"family":family,"uid":65534,"native":true,"deadline_seconds":12,"pid":6,"active_non_loopback_interfaces":[]}),
        observed,
        json!({"event":"observe","pid":6,"seconds":0}),
        recovered,
        json!({"event":"complete","family":family}),
    ]
}

fn encode(records: &[Value]) -> String {
    records
        .iter()
        .map(Value::to_string)
        .collect::<Vec<_>>()
        .join("\n")
}

#[test]
fn complete_or_success_claim_without_measured_records_is_rejected() {
    assert!(
        evidence(
            "fd-exhaustion",
            0,
            r#"{"event":"complete","family":"fd-exhaustion"}"#
        )
        .is_err()
    );
    let mut events = records("fd-exhaustion");
    events[3]["open_succeeded"] = json!(false);
    assert!(evidence("fd-exhaustion", 0, &encode(&events)).is_err());
    events[3]["open_succeeded"] = json!(true);
    events[3]["released"] = json!(60);
    assert!(evidence("fd-exhaustion", 0, &encode(&events)).is_err());
}

#[test]
fn each_family_requires_consistent_actual_failure_and_recovery_shapes() {
    for family in ["fd-exhaustion", "zombies", "deleted-open", "cpu-throttling"] {
        let events = records(family);
        assert_eq!(
            evidence(family, 0, &encode(&events)).unwrap()["status"],
            "passed"
        );
        let mut missing = events.clone();
        missing.remove(3);
        assert!(evidence(family, 0, &encode(&missing)).is_err());
        let mut contradictory = events.clone();
        contradictory.insert(4, json!({"event":"failed","reason":"recovery failed"}));
        assert!(evidence(family, 0, &encode(&contradictory)).is_err());
    }
    let mut zombie = records("zombies");
    zombie[3]["waited_pid"] = json!(8);
    assert!(evidence("zombies", 0, &encode(&zombie)).is_err());
    let mut deleted = records("deleted-open");
    deleted[3]["close_probe_errno"] = json!(0);
    assert!(evidence("deleted-open", 0, &encode(&deleted)).is_err());
}

#[test]
fn cpu_claims_must_match_raw_counters_and_measured_quiet_recovery() {
    let mut cpu = records("cpu-throttling");
    cpu[1]["interval"]["throttled_usec"] = json!(0);
    assert!(evidence("cpu-throttling", 0, &encode(&cpu)).is_err());
    cpu = records("cpu-throttling");
    cpu[3]["quiet_cpu_seconds"] = json!(0.5);
    assert!(evidence("cpu-throttling", 0, &encode(&cpu)).is_err());
    cpu = records("cpu-throttling");
    cpu[1]["process_cpu_seconds"] = json!(2.0);
    assert!(evidence("cpu-throttling", 0, &encode(&cpu)).is_err());
}
