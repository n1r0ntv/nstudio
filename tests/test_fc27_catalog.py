import json
import re
import unittest
from pathlib import Path

DIST = Path(__file__).resolve().parents[1] / "dist"

class FC27CatalogTests(unittest.TestCase):
    def test_catalog_consistency(self):
        data = json.loads((DIST / "gameplay-catalog.json").read_text(encoding="utf-8"))
        js = (DIST / "gameplay.js").read_text(encoding="utf-8")
        embedded = json.loads(re.search(r"^const gameplayCatalog = (.*);$", js, re.M).group(1))
        self.assertEqual(data, embedded)
        self.assertEqual(len(data), len({x["id"] for x in data}))
        fc = [x for x in data if x["game"] == "FC27"]
        self.assertEqual(len(fc), 5)
        for row in fc:
            self.assertTrue(row["youtube"] and not row.get("checkPermission"))
            self.assertIn("Creative Commons", row["credit"])
            self.assertEqual(row["source"], "https://www.youtube.com/watch?v=" + row["id"])
            self.assertIn(row["id"], row["thumb"])
        self.assertIn('<option value="FC27">', (DIST / "index.html").read_text(encoding="utf-8"))

if __name__ == "__main__":
    unittest.main()
