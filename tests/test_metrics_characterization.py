"""12주차: 레거시 코드(collect_metrics.py) 특성화 테스트 (Golden Master).

리팩터링 전 출력 결과를 tests/fixtures/dora-golden.json 에 고정하고,
리팩터링 후에도 동일한 결과가 나오는지 검증한다.
시간에 의존하는 필드(generated_at, deployment_frequency_last_7_days)는 비교에서 제외한다.
"""
import json
import subprocess
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SCRIPT = ROOT / "scripts" / "collect_metrics.py"
OUTPUT = ROOT / "metrics" / "dora-metrics.json"
GOLDEN = ROOT / "tests" / "fixtures" / "dora-golden.json"
TIME_DEPENDENT = ("generated_at", "deployment_frequency_last_7_days")


class TestGoldenMaster(unittest.TestCase):
    def test_output_matches_golden_master(self):
        subprocess.run([sys.executable, str(SCRIPT)], cwd=ROOT, check=True, capture_output=True)
        actual = json.loads(OUTPUT.read_text(encoding="utf-8"))
        for key in TIME_DEPENDENT:
            self.assertIn(key, actual)
            actual.pop(key)
        expected = json.loads(GOLDEN.read_text(encoding="utf-8"))
        self.assertEqual(actual, expected)


if __name__ == "__main__":
    unittest.main()
