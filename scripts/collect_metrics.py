"""DORA 4대 지표 계산 스크립트.

12주차 리팩터링: 모듈 최상단에서 바로 실행되던 레거시 코드를
순수 함수(load_events / group_by_change / lead_times / ...) 로 분리했다.
동작은 tests/test_metrics_characterization.py 의 Golden Master 로 보장한다.
"""
import csv
import json
from collections import defaultdict
from datetime import UTC, datetime, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CSV_FILE = ROOT / "metrics" / "events.csv"
JSON_FILE = ROOT / "metrics" / "dora-metrics.json"

NOTES = (
    "Metrics are calculated from the events recorded in the CSV. "
    "Deployment frequency counts deployments in the last 7 days. "
    "Change failure rate uses changes with a recorded failure "
    "divided by the total number of deployments."
)


def load_events(csv_file):
    with Path(csv_file).open("r", encoding="utf-8-sig", newline="") as f:
        events = [
            {**row, "parsed_time": datetime.fromisoformat(row["timestamp"])}
            for row in csv.DictReader(f)
        ]
    return sorted(events, key=lambda e: e["parsed_time"])


def group_by_change(events):
    changes = defaultdict(list)
    for event in events:
        changes[event["change_id"]].append(event)
    return changes


def times_of(items, event_type):
    return [e["parsed_time"] for e in items if e["event_type"] == event_type]


def hours_between(start, end):
    return (end - start).total_seconds() / 3600


def first_after(times, start):
    later = [t for t in times if t >= start]
    return min(later) if later else None


def lead_time_hours(items):
    starts, deployments = times_of(items, "change_started"), times_of(items, "deployment")
    if not (starts and deployments):
        return None
    start = min(starts)
    deployed = first_after(deployments, start)
    return hours_between(start, deployed) if deployed else None


def recovery_hours(items):
    recoveries = times_of(items, "recovery")
    result = []
    for failure in times_of(items, "failure"):
        recovered = first_after(recoveries, failure)
        if recovered:
            result.append(hours_between(failure, recovered))
    return result


def average(values):
    return round(sum(values) / len(values), 2) if values else None


def calculate_metrics(events, now):
    changes = group_by_change(events)
    lead_times = [lt for lt in map(lead_time_hours, changes.values()) if lt is not None]
    recovery_times = [h for items in changes.values() for h in recovery_hours(items)]
    deployment_count = sum(len(times_of(items, "deployment")) for items in changes.values())
    failed_changes = {
        change_id
        for change_id, items in changes.items()
        if times_of(items, "deployment") and times_of(items, "failure")
    }
    week_ago = now - timedelta(days=7)
    recent_deployments = sum(
        1 for e in events
        if e["event_type"] == "deployment" and week_ago <= e["parsed_time"] <= now
    )

    return {
        "generated_at": now.isoformat(),
        "source": "metrics/events.csv",
        "lead_time_for_changes_hours": average(lead_times),
        "deployment_frequency_last_7_days": recent_deployments,
        "mttr_hours": average(recovery_times),
        "change_failure_rate_percent": (
            round(len(failed_changes) / deployment_count * 100, 2)
            if deployment_count else None
        ),
        "deployment_count_total": deployment_count,
        "failed_change_count": len(failed_changes),
        "notes": NOTES,
    }


def write_metrics(metrics, json_file):
    json_file = Path(json_file)
    json_file.parent.mkdir(parents=True, exist_ok=True)
    with json_file.open("w", encoding="utf-8") as f:
        json.dump(metrics, f, ensure_ascii=False, indent=2)
        f.write("\n")


def main(csv_file=CSV_FILE, json_file=JSON_FILE, now=None):
    metrics = calculate_metrics(load_events(csv_file), now or datetime.now(UTC))
    write_metrics(metrics, json_file)
    print(json.dumps(metrics, ensure_ascii=False, indent=2))
    return metrics


if __name__ == "__main__":
    main()
