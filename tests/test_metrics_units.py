"""리팩터링으로 분리된 함수의 단위 테스트 (경계 조건 보강)."""
import sys
import unittest
from datetime import UTC, datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import collect_metrics as cm


def ev(event_type, ts, change="c1"):
    return {"event_type": event_type, "change_id": change,
            "parsed_time": datetime.fromisoformat(ts)}


NOW = datetime(2026, 12, 13, tzinfo=UTC)


class TestUnits(unittest.TestCase):
    def test_lead_time_none_without_deployment(self):
        self.assertIsNone(cm.lead_time_hours([ev("change_started", "2026-12-01T00:00:00Z")]))

    def test_lead_time_ignores_deployment_before_start(self):
        items = [ev("deployment", "2026-12-01T00:00:00Z"), ev("change_started", "2026-12-01T05:00:00Z")]
        self.assertIsNone(cm.lead_time_hours(items))

    def test_recovery_only_after_failure(self):
        items = [ev("recovery", "2026-12-01T00:00:00Z"), ev("failure", "2026-12-01T01:00:00Z"),
                 ev("recovery", "2026-12-01T03:00:00Z")]
        self.assertEqual(cm.recovery_hours(items), [2.0])

    def test_average_empty(self):
        self.assertIsNone(cm.average([]))

    def test_metrics_with_no_events(self):
        metrics = cm.calculate_metrics([], NOW)
        self.assertIsNone(metrics["change_failure_rate_percent"])
        self.assertEqual(metrics["deployment_count_total"], 0)

    def test_recent_deployments_counted(self):
        events = [ev("change_started", "2026-12-10T00:00:00Z", "c2"),
                  ev("deployment", "2026-12-10T04:00:00Z", "c2")]
        metrics = cm.calculate_metrics(events, NOW)
        self.assertEqual(metrics["deployment_frequency_last_7_days"], 1)
        self.assertEqual(metrics["lead_time_for_changes_hours"], 4.0)
        self.assertEqual(metrics["change_failure_rate_percent"], 0.0)


if __name__ == "__main__":
    unittest.main()
