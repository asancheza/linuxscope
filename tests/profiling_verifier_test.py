"""Static acceptance-rule unit tests, explicitly NOT native capture verification."""
import copy
import unittest
from profiling_verify import VerificationBlocked, verify_report


class AcceptanceTests(unittest.TestCase):
    def report(self, mode):
        return {"schema_version": 1, "session_id": 1, "state": "completed", "mode": mode, "weight_unit": "samples" if mode == "on_cpu" else "nanoseconds",
                "coverage": {"lost_events": 0, "unparsed_records": 0, "output_limit_reached": False,
                             "sample_limit_reached": False, "scheduler_events": 12, "raw_bytes": 10000, "decoded_bytes": 1000},
                "stacks": [{"category": "on_cpu", "weight": "20", "frames": ["burn_cpu (STATIC TEST)"]}]
                if mode == "on_cpu" else [
                    {"category": "blocked", "weight": "100000000", "frames": ["schedule (STATIC TEST)"]},
                    {"category": "runnable", "weight": "1", "frames": ["schedule (STATIC TEST)"]}]}

    def test_thresholds_and_resolved_owned_functions_are_required(self):
        for mode in ("on_cpu", "off_cpu"):
            good = self.report(mode)
            verify_report(good, mode)
            low = copy.deepcopy(good)
            low["stacks"][0]["weight"] = "19" if mode == "on_cpu" else "99999999"
            with self.assertRaises(AssertionError):
                verify_report(low, mode)
            unknown = copy.deepcopy(good)
            for stack in unknown["stacks"]:
                stack["frames"] = ["[unresolved 0x1234]"]
            with self.assertRaises(AssertionError):
                verify_report(unknown, mode)

    def test_denial_loss_and_limits_never_pass(self):
        denied = {"state": "failed", "diagnostics": ["Operation not permitted"]}
        with self.assertRaises(VerificationBlocked):
            verify_report(denied, "on_cpu")
        for key in ("lost_events", "unparsed_records", "output_limit_reached", "sample_limit_reached"):
            report = self.report("on_cpu")
            report["coverage"][key] = 1
            with self.assertRaises(AssertionError):
                verify_report(report, "on_cpu")

    def test_unclassified_wait_is_not_measured_blocked_time(self):
        report = self.report("off_cpu")
        report["stacks"][0]["category"] = "unclassified_wait"
        with self.assertRaises(AssertionError):
            verify_report(report, "off_cpu")

    def test_static_fixture_and_empty_recording_never_pass(self):
        fixture = self.report("on_cpu")
        fixture["session_id"] = 0
        with self.assertRaises(AssertionError):
            verify_report(fixture, "on_cpu")
        empty = self.report("on_cpu")
        empty["coverage"]["raw_bytes"] = 0
        with self.assertRaises(AssertionError):
            verify_report(empty, "on_cpu")
        unrelated = self.report("on_cpu")
        unrelated["stacks"][0]["weight"] = "1"
        unrelated["stacks"].append({"category": "on_cpu", "weight": "19", "frames": ["other_function (STATIC TEST)"]})
        with self.assertRaises(AssertionError):
            verify_report(unrelated, "on_cpu")


if __name__ == "__main__":
    unittest.main()
