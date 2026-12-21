import json
import tempfile
import unittest
from pathlib import Path

import pandas as pd

from src.report import export_all


class ReportExportTest(unittest.TestCase):
    def test_export_all_persists_recommendation_history(self):
        recommendation = {
            "id": "suggestion-1",
            "signal": "tension_high",
            "title": "Tension élevée",
            "action": "Faire une pause",
            "explanation": "La tension augmente.",
            "suggests_quiz": False,
            "sent_at_s": 45.0,
            "decision": "accepted",
            "decided_at_s": 51.0,
            "decisions": [{"decision": "accepted", "at_s": 51.0}],
            "reminders": 0,
        }
        empty = pd.DataFrame()
        group = pd.DataFrame([{
            "positivite": 72.0,
            "tension": 12.0,
            "expressivite": 0.4,
        }])

        with tempfile.TemporaryDirectory() as directory:
            files = export_all(
                Path(directory),
                {"source": "test", "duration_s": 60},
                empty,
                empty,
                group,
                empty,
                [],
                None,
                {},
                recommendations=[recommendation],
            )

            report = json.loads(files["json"].read_text(encoding="utf-8"))
        self.assertEqual(report["recommendations"], [recommendation])


if __name__ == '__main__':
    unittest.main()
