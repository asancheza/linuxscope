#[path = "../src/capabilities.rs"]
mod capabilities;
#[path = "../src/resource_io.rs"]
#[allow(dead_code)]
mod resource_io;
#[path = "../src/resource_root.rs"]
#[allow(dead_code)]
mod resource_root;

#[test]
fn explicit_probe_returns_scoped_diagnostics_not_live_measurements() {
    let report = capabilities::probe().unwrap();
    assert_eq!(report.source, "explicit_read_only_probe");
    assert_eq!(report.schema_version, 1);
    assert!(report.checks.iter().all(|check| !check.scope.is_empty()));
    assert!(
        report
            .checks
            .iter()
            .find(|c| c.id == "perf_on_cpu")
            .unwrap()
            .status
            != capabilities::CapabilityStatus::Available
    );
    assert!(
        report
            .checks
            .iter()
            .find(|c| c.id == "perf_off_cpu")
            .unwrap()
            .status
            != capabilities::CapabilityStatus::Available
    );
    assert!(
        report
            .semantics
            .iter()
            .any(|s| s.contains("No capture/attach"))
    );
    if std::env::var("LINUXSCOPE_DIAGNOSTICS_TEST_OUTPUT").as_deref() == Ok("1") {
        println!("{}", serde_json::to_string(&report).unwrap());
    }
}
