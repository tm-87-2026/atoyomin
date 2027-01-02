"""監査ログからセッション別CSVを作る処理を確認する。"""

from __future__ import annotations

import csv
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path


REPOSITORY_ROOT = Path(__file__).parents[2]
SCRIPT = (
    REPOSITORY_ROOT
    / ".agents/skills/conversation-review/scripts/prepare_analysis_input.py"
)


class PrepareAnalysisInputTest(unittest.TestCase):
    """セッション分割、完全復元、入力失敗を確認する。"""

    def run_script(
        self, output_dir: Path, *logs: Path
    ) -> subprocess.CompletedProcess[str]:
        """CSV変換CLIを実行する。

        Args:
            output_dir: 新規作成させる出力先。
            *logs: 入力に渡す監査ログ。

        Returns:
            CLIの終了結果。
        """

        return subprocess.run(
            [
                sys.executable,
                str(SCRIPT),
                *(str(path) for path in logs),
                "--output-dir",
                str(output_dir),
            ],
            cwd=REPOSITORY_ROOT,
            text=True,
            capture_output=True,
            check=False,
        )

    def test_writes_headered_csv_per_log_session_and_round_trips_messages(self) -> None:
        """改行や引用符を含む全文をセッション別CSVから復元する。"""

        records_by_log = [
            [
                self.record("shared", "human", "一行目\n二行目, with comma"),
                self.record("other", "codex", '"quoted" response'),
                self.record("shared", "codex", "末尾の発言"),
            ],
            [self.record("shared", "human", "別ログの同じsession_id")],
        ]
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            logs = []
            for index, records in enumerate(records_by_log, 1):
                log = root / f"source-{index}.jsonl"
                self.write_jsonl(log, records)
                logs.append(log)
            output = root / "analysis-input"

            result = self.run_script(output, *logs)

            self.assertEqual(result.returncode, 0, result.stderr)
            manifest = json.loads((output / "manifest.json").read_text(encoding="utf-8"))
            self.assertEqual(manifest["version"], 1)
            self.assertEqual(len(manifest["sources"]), 2)
            self.assertEqual(len(manifest["sessions"]), 3)
            self.assertTrue(
                all(len(source["sha256"]) == 64 for source in manifest["sources"])
            )
            self.assertEqual(
                [session["session_id"] for session in manifest["sessions"]],
                ["shared", "other", "shared"],
            )
            for session in manifest["sessions"]:
                self.assertGreaterEqual(session["source_line_start"], 1)
                self.assertGreaterEqual(
                    session["source_line_end"], session["source_line_start"]
                )
                self.assertGreater(session["record_count"], 0)
                with (output / session["csv_path"]).open(
                    encoding="utf-8", newline=""
                ) as source:
                    reader = csv.DictReader(source)
                    self.assertEqual(
                        reader.fieldnames, ["source_line", "speaker", "message"]
                    )
                    rows = list(reader)
                original = records_by_log[
                    0 if Path(session["source_path"]).name == "source-1.jsonl" else 1
                ]
                expected = [
                    (str(line), record["speaker"], record["message"])
                    for line, record in enumerate(original, 1)
                    if record["session_id"] == session["session_id"]
                ]
                self.assertEqual(
                    [(row["source_line"], row["speaker"], row["message"]) for row in rows],
                    expected,
                )
                self.assertEqual(session["record_count"], len(expected))
                self.assertEqual(
                    session["character_count"], sum(len(item[2]) for item in expected)
                )

    def test_rejects_invalid_jsonl_without_publishing_partial_output(self) -> None:
        """不正JSONLでは途中のCSVを完成出力として残さない。"""

        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            valid = root / "valid.jsonl"
            invalid = root / "invalid.jsonl"
            output = root / "analysis-input"
            self.write_jsonl(valid, [self.record("s1", "human", "ok")])
            invalid.write_text('{"session_id":"missing fields"}\n', encoding="utf-8")

            result = self.run_script(output, valid, invalid)

            self.assertEqual(result.returncode, 2)
            self.assertIn("missing required field", result.stderr)
            self.assertFalse(output.exists())

    def test_refuses_to_overwrite_existing_output_directory(self) -> None:
        """既存の分析入力を上書きしない。"""

        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            log = root / "source.jsonl"
            output = root / "analysis-input"
            output.mkdir()
            marker = output / "keep.txt"
            marker.write_text("keep", encoding="utf-8")
            self.write_jsonl(log, [self.record("s1", "human", "ok")])

            result = self.run_script(output, log)

            self.assertEqual(result.returncode, 2)
            self.assertIn("already exists", result.stderr)
            self.assertEqual(marker.read_text(encoding="utf-8"), "keep")

    @staticmethod
    def record(session_id: str, speaker: str, message: str) -> dict[str, object]:
        """テスト用の監査ログレコードを作る。

        Args:
            session_id: セッション識別子。
            speaker: 発言者。
            message: 発言本文。

        Returns:
            監査ログの1レコード。
        """

        return {
            "timestamp": "2026-12-04T00:00:00Z",
            "session_id": session_id,
            "speaker": speaker,
            "message": message,
            "phase": None,
        }

    @staticmethod
    def write_jsonl(path: Path, records: list[dict[str, object]]) -> None:
        """テスト用レコードをJSONLへ保存する。

        Args:
            path: 保存先。
            records: 保存するレコード。
        """

        path.write_text(
            "".join(json.dumps(record, ensure_ascii=False) + "\n" for record in records),
            encoding="utf-8",
        )


if __name__ == "__main__":
    unittest.main()
