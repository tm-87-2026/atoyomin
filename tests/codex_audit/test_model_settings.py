"""会話ごとの設定とエピソード索引を検証する。"""

import json
import tempfile
import unittest
from pathlib import Path

from tools.codex_audit.transcript import extract_messages, update_branch_audit
from tools.codex_audit.episode_index import build_index


class ModelSettingsTest(unittest.TestCase):
    """設定の抽出と索引の振る舞いを検証する。"""

    def test_snapshots_and_duplicate_formats(self):
        """設定スナップショットを採用された発言の位置に対応付ける。"""

        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "source.jsonl"
            records = [
                {"type": "event_msg", "timestamp": "1", "payload": {"type": "user_message", "message": "before"}},
                {"type": "turn_context", "payload": {"model": "m1", "effort": "high"}},
                {"type": "event_msg", "timestamp": "2", "payload": {"type": "agent_message", "message": "same"}},
                {"type": "response_item", "timestamp": "2", "payload": {"type": "message", "role": "assistant", "content": [{"type": "output_text", "text": "same"}]}},
                {"type": "turn_context", "payload": {"model": "m2", "effort": None}},
                {"type": "event_msg", "timestamp": "3", "payload": {"type": "agent_message", "message": "same"}},
                {"type": "turn_context", "payload": {"model": 3, "effort": "low"}},
                {"type": "event_msg", "timestamp": "4", "payload": {"type": "user_message", "message": "after"}},
            ]
            path.write_text("".join(json.dumps(record) + "\n" for record in records))
            messages = list(extract_messages(path, "s"))
            self.assertEqual([(m.model, m.reasoning_effort) for m in messages], [("unknown", "unknown"), ("m1", "high"), ("m2", "unknown"), ("unknown", "low")])

    def test_same_text_across_contexts_and_duplicate_formats(self):
        """設定変更をまたぐ同文は保持し、各区間の二形式重複を除く。"""

        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "source.jsonl"
            event = {"type": "event_msg", "timestamp": "1", "payload": {"type": "agent_message", "message": "same"}}
            response = {"type": "response_item", "timestamp": "2", "payload": {"type": "message", "role": "assistant", "content": [{"type": "output_text", "text": "same"}]}}
            records = [
                {"type": "turn_context", "payload": {"model": "m1", "effort": "high"}},
                event,
                {"type": "turn_context", "payload": {"model": "m2", "effort": "low"}},
                response,
                {"type": "turn_context", "payload": {"model": "m2", "effort": "low"}},
                event, response,
            ]
            path.write_text("".join(json.dumps(record) + "\n" for record in records))
            messages = list(extract_messages(path, "s"))
            self.assertEqual([(m.model, m.reasoning_effort) for m in messages],
                             [("m1", "high"), ("m2", "low"), ("m2", "low")])

    def test_duplicate_formats_across_context_boundary(self):
        """境界をまたぐ同時刻・同話者・同本文の二形式は一件にする。

        同条件の別発言も原本からは区別できず、同一発言として扱う。
        """

        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "source.jsonl"
            event = {"type": "event_msg", "timestamp": "1", "payload": {"type": "agent_message", "message": "same"}}
            response = {"type": "response_item", "timestamp": "1", "payload": {"type": "message", "role": "assistant", "content": [{"type": "output_text", "text": "same"}]}}
            context = {"type": "turn_context", "payload": {"model": "m", "effort": "high"}}
            for records, expected in (([event, context, response], ("unknown", "unknown")),
                                      ([response, context, event], ("m", "high"))):
                with self.subTest(records=records):
                    path.write_text("".join(json.dumps(record) + "\n" for record in records))
                    messages = list(extract_messages(path, "s"))
                    self.assertEqual([(m.model, m.reasoning_effort) for m in messages], [expected])

    def test_index_and_invalid_definitions(self):
        """設定の組を初出順で集め、不正な範囲を拒否する。"""

        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "audit.jsonl"
            base = {"timestamp": "1", "session_id": "s", "speaker": "human", "message": "text"}
            rows = [dict(base, model="m", reasoning_effort="high"), dict(base, model="m"), dict(base, model="m", reasoning_effort="high")]
            path.write_text("".join(json.dumps(row) + "\n" for row in rows))
            result = build_index(path, {"episodes": [{"id": "e", "start_line": 1, "end_line": 3}]})
            self.assertEqual(result["episodes"][0]["model_settings"], [{"model": "m", "reasoning_effort": "high"}, {"model": "m", "reasoning_effort": "unknown"}])
            for definitions in ([{"id": "e", "start_line": 2, "end_line": 1}], [{"id": "e", "start_line": 1, "end_line": 4}], [{"id": "e", "start_line": 1, "end_line": 1}] * 2):
                with self.assertRaises(ValueError):
                    build_index(path, {"episodes": definitions})

    def test_existing_log_is_preserved(self):
        """旧ログのマスクを維持して欠落値を補う。"""

        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            audit = root / "docs/audit/b.jsonl"
            audit.parent.mkdir(parents=True)
            audit.write_text(json.dumps({"timestamp": "1", "session_id": "old", "speaker": "human", "message": "[masked]", "model": "known"}) + "\n")
            source = root / "source.jsonl"
            source.write_text(json.dumps({"type": "event_msg", "timestamp": "2", "payload": {"type": "user_message", "message": "new"}}) + "\n")
            update_branch_audit(repository_root=root, branch="b", session_id="new", transcript=source)
            first = json.loads(audit.read_text().splitlines()[0])
            self.assertEqual((first["message"], first["model"], first["reasoning_effort"]), ("[masked]", "known", "unknown"))

    def test_source_settings_change_does_not_replace_saved_values(self):
        """原本の設定だけが変わっても保存済み設定とマスクを保つ。"""

        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            source = root / "source.jsonl"
            event = {"type": "event_msg", "timestamp": "1", "payload": {"type": "user_message", "message": "original"}}
            def write_source(model):
                source.write_text(json.dumps({"type": "turn_context", "payload": {"model": model}}) + "\n" + json.dumps(event) + "\n")
            write_source("first")
            audit = update_branch_audit(repository_root=root, branch="b", session_id="s", transcript=source)
            row = json.loads(audit.read_text())
            row["message"] = "[masked]"
            audit.write_text(json.dumps(row) + "\n")
            write_source("second")
            update_branch_audit(repository_root=root, branch="b", session_id="s", transcript=source)
            self.assertEqual((json.loads(audit.read_text())["message"], json.loads(audit.read_text())["model"]), ("[masked]", "first"))

    def test_invalid_audit_rows_are_rejected(self):
        """空行や不正なログ行を索引に含めない。"""

        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "audit.jsonl"
            for content in ("\n", "{}\n", "not json\n"):
                path.write_text(content)
                with self.assertRaises(ValueError):
                    build_index(path, {"episodes": []})
