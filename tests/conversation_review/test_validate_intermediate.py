"""索引付き中間サマリの構造検証を確認する。"""

from __future__ import annotations

import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path


ROOT = Path(__file__).parents[2]
SCRIPT = ROOT / ".agents/skills/conversation-review/scripts/validate_intermediate.py"


class ValidateIntermediateTest(unittest.TestCase):
    """別セッションが異なる構造を出した場合に統合を止める。"""

    def test_accepts_exact_contract_and_rejects_alias(self) -> None:
        """正本の構造だけを受け入れ、codex_responseを拒否する。"""

        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            audit = root / "docs/audit/source.jsonl"
            audit.parent.mkdir(parents=True)
            records = [
                {"session_id": "s1", "speaker": "human", "message": "修正して"},
                {"session_id": "s1", "speaker": "codex", "message": "修正した"},
                {"session_id": "s1", "speaker": "human", "message": "OK"},
            ]
            audit.write_text("".join(json.dumps(row, ensure_ascii=False) + "\n" for row in records), encoding="utf-8")
            turn = lambda line: {"path": "docs/audit/source.jsonl", "session_id": "s1", "line": line}
            episode = {
                "episode_id": "ep-0001", "target_context": "目的と手段と成果物の役割。",
                "feedback_rounds": [{
                    "human_feedback": {"summary": "修正要求", "source_turn": turn(1)},
                    "codex_action": {"type": "substance_changing_revision", "summary": "修正", "source_turn": turn(2)},
                    "human_reaction": {"type": "explicit_approval", "summary": "承認", "source_turn": turn(3)},
                }],
                "source_turns": [{"path": "docs/audit/source.jsonl", "session_id": "s1", "line_start": 1, "line_end": 3}],
            }
            index = {"episode_id": "ep-0001", "branch": "x/1", "path": "docs/audit/source.jsonl", "session_id": "s1", "properties": ["根拠の不足"], "target": "説明・報告", "codex_action_types": ["substance_changing_revision"], "final_reaction": "explicit_approval", "summary_ref": "episodes.jsonl#ep-0001"}
            episodes = root / "episodes.jsonl"
            indexes = root / "index.jsonl"
            episodes.write_text(json.dumps(episode, ensure_ascii=False) + "\n", encoding="utf-8")
            indexes.write_text(json.dumps(index, ensure_ascii=False) + "\n", encoding="utf-8")
            valid = subprocess.run([sys.executable, str(SCRIPT), str(episodes), str(indexes), "--repository", str(root)], text=True, capture_output=True)
            self.assertEqual(valid.returncode, 0, valid.stderr)
            episode["feedback_rounds"][0]["codex_response"] = episode["feedback_rounds"][0].pop("codex_action")
            episodes.write_text(json.dumps(episode, ensure_ascii=False) + "\n", encoding="utf-8")
            invalid = subprocess.run([sys.executable, str(SCRIPT), str(episodes), str(indexes), "--repository", str(root)], text=True, capture_output=True)
            self.assertEqual(invalid.returncode, 2)
            self.assertIn("expected keys", invalid.stderr)

    def test_new_property_contract(self) -> None:
        """複数基準、該当なし、判定不能を区別し、履歴版も読める。"""

        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            audit = root / "docs/audit/source.jsonl"
            audit.parent.mkdir(parents=True)
            records = [
                {"session_id": "s1", "speaker": "human", "message": "出典と手順が不足"},
                {"session_id": "s1", "speaker": "codex", "message": "修正した"},
                {"session_id": "s1", "speaker": "human", "message": "OK"},
            ]
            audit.write_text("".join(json.dumps(row, ensure_ascii=False) + "\n" for row in records), encoding="utf-8")
            turn = lambda line: {"path": "docs/audit/source.jsonl", "session_id": "s1", "line": line}
            feedback = {"summary": "出典と手順が不足", "source_turn": turn(1)}
            episode = {
                "episode_id": "ep-0001", "target_context": "手順を説明する成果物。",
                "feedback_rounds": [{
                    "human_feedback": feedback,
                    "codex_action": {"type": "substance_changing_revision", "summary": "修正", "source_turn": turn(2)},
                    "human_reaction": {"type": "explicit_approval", "summary": "承認", "source_turn": turn(3)},
                }],
                "source_turns": [{"path": "docs/audit/source.jsonl", "session_id": "s1", "line_start": 1, "line_end": 3}],
            }
            index = {"episode_id": "ep-0001", "branch": "x/1", "path": "docs/audit/source.jsonl", "session_id": "s1", "properties": [], "target": "説明・報告", "codex_action_types": ["substance_changing_revision"], "final_reaction": "explicit_approval", "summary_ref": "episodes.jsonl#ep-0001", "property_schema_version": 2}
            episodes = root / "episodes.jsonl"
            indexes = root / "index.jsonl"

            def check(expected: int) -> None:
                """現在の詳細と索引をCLIで照合する。"""

                episodes.write_text(json.dumps(episode, ensure_ascii=False) + "\n", encoding="utf-8")
                indexes.write_text(json.dumps(index, ensure_ascii=False) + "\n", encoding="utf-8")
                result = subprocess.run([sys.executable, str(SCRIPT), str(episodes), str(indexes), "--repository", str(root)], text=True, capture_output=True)
                self.assertEqual(result.returncode, expected, result.stderr)

            feedback["property_assessment"] = {"status": "classified", "properties": ["Completeness", "Citation, traceability, or accountability"], "evidence_turns": [turn(1), turn(2)], "reason": "手順と出典の不足を確認"}
            index["properties"] = feedback["property_assessment"]["properties"].copy()
            check(0)
            feedback["property_assessment"]["properties"].append("Completeness")
            check(2)
            feedback["property_assessment"]["properties"].pop()
            feedback["property_assessment"].update(status="none", properties=[], reason="該当基準なし")
            index["properties"] = []
            check(0)
            feedback["property_assessment"].update(status="indeterminate", reason="期待状態が不明")
            check(0)
            feedback["property_assessment"].update(status="classified", properties=["Hallucination-free"], reason="推測")
            index["properties"] = ["Hallucination-free"]
            check(0)
            feedback["property_assessment"].update(properties=["team_emergent"])
            index["properties"] = ["team_emergent"]
            check(2)
            feedback["property_assessment"].update(properties=["Consistency"])
            index["properties"] = ["Completeness"]
            check(2)
            index["properties"] = ["Consistency"]
            feedback["property_assessment"]["evidence_turns"] = [turn(99)]
            check(2)


if __name__ == "__main__":
    unittest.main()
