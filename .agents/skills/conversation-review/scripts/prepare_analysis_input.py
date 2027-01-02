#!/usr/bin/env python3
"""監査ログを、会話分析で読むセッション別CSVへ変換する。

JSONLを正本として検証し、発言本文を変更せずにセッション別CSVへ分ける。
生成後はCSVを読み戻して元の発言と一致することを確認し、対応関係を
manifestへ保存する。
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
import os
import shutil
import sys
import tempfile
from collections import defaultdict
from pathlib import Path
from typing import Sequence

from extract_signals import Message, SignalInputError, read_log


CSV_FIELDS = ("source_line", "speaker", "message")


class AnalysisInputError(ValueError):
    """分析入力を安全に生成できないことを表す。"""


def parse_arguments(arguments: Sequence[str]) -> argparse.Namespace:
    """コマンドライン引数を読み取る。

    Args:
        arguments: プログラム名を除いた引数。

    Returns:
        検証前のコマンドライン引数。
    """

    parser = argparse.ArgumentParser(
        description="監査ログJSONLをセッション別CSVとmanifestへ変換します。"
    )
    parser.add_argument("logs", nargs="+", type=Path, help="監査ログJSONLのパス")
    parser.add_argument(
        "--output-dir", required=True, type=Path, help="新規作成する出力ディレクトリ"
    )
    return parser.parse_args(arguments)


def sha256(path: Path) -> str:
    """ファイルのSHA-256を返す。

    Args:
        path: ハッシュを計算するファイル。

    Returns:
        16進数表記のSHA-256。

    Raises:
        AnalysisInputError: ファイルを読み取れない場合。
    """

    digest = hashlib.sha256()
    try:
        with path.open("rb") as source:
            for block in iter(lambda: source.read(1024 * 1024), b""):
                digest.update(block)
    except OSError as error:
        raise AnalysisInputError(f"{path}: cannot calculate SHA-256: {error}") from error
    return digest.hexdigest()


def group_sessions(messages: list[Message]) -> list[tuple[str, list[Message]]]:
    """発言を最初に現れたセッション順でまとめる。

    Args:
        messages: 1つの監査ログから読んだ発言。

    Returns:
        セッションIDと、そのセッションに属する発言の組。
    """

    grouped: dict[str, list[Message]] = defaultdict(list)
    for message in messages:
        grouped[message.session_id].append(message)
    return list(grouped.items())


def write_session_csv(path: Path, messages: list[Message]) -> None:
    """1セッションの発言をヘッダー付きCSVへ書き込む。

    Args:
        path: 出力するCSVパス。
        messages: 同じログ・セッションに属する発言。

    Raises:
        AnalysisInputError: CSVを書き込めない場合。
    """

    try:
        with path.open("w", encoding="utf-8", newline="") as destination:
            writer = csv.DictWriter(destination, fieldnames=CSV_FIELDS, lineterminator="\n")
            writer.writeheader()
            for message in messages:
                writer.writerow(
                    {
                        "source_line": message.line_number,
                        "speaker": message.speaker,
                        "message": message.message,
                    }
                )
            destination.flush()
            os.fsync(destination.fileno())
        path.chmod(0o600)
    except OSError as error:
        raise AnalysisInputError(f"{path}: cannot write CSV: {error}") from error


def read_session_csv(path: Path) -> list[tuple[int, str, str]]:
    """生成したCSVを標準CSVパーサーで読み戻す。

    Args:
        path: 読み戻すCSVパス。

    Returns:
        元ログ行番号、話者、発言本文の組。

    Raises:
        AnalysisInputError: CSVを読めない、または形式が不正な場合。
    """

    try:
        with path.open(encoding="utf-8", newline="") as source:
            reader = csv.DictReader(source)
            if tuple(reader.fieldnames or ()) != CSV_FIELDS:
                raise AnalysisInputError(
                    f"{path}: CSV header must be {','.join(CSV_FIELDS)}"
                )
            records = []
            for record_number, record in enumerate(reader, 2):
                if None in record or set(record) != set(CSV_FIELDS):
                    raise AnalysisInputError(f"{path}: record {record_number}: invalid columns")
                try:
                    source_line = int(record["source_line"])
                except (TypeError, ValueError) as error:
                    raise AnalysisInputError(
                        f"{path}: record {record_number}: source_line must be an integer"
                    ) from error
                speaker = record["speaker"]
                message = record["message"]
                if speaker not in ("human", "codex") or message is None:
                    raise AnalysisInputError(
                        f"{path}: record {record_number}: invalid speaker or message"
                    )
                records.append((source_line, speaker, message))
    except (OSError, csv.Error) as error:
        raise AnalysisInputError(f"{path}: cannot read CSV: {error}") from error
    return records


def verify_session_csv(path: Path, messages: list[Message]) -> None:
    """CSVから全発言を欠落・改変なく復元できることを確認する。

    Args:
        path: 検証するCSVパス。
        messages: 変換前の発言。

    Raises:
        AnalysisInputError: CSVから復元した発言が変換前と異なる場合。
    """

    expected = [
        (message.line_number, message.speaker, message.message) for message in messages
    ]
    if read_session_csv(path) != expected:
        raise AnalysisInputError(f"{path}: CSV round-trip verification failed")


def prepare(logs: list[Path], output_dir: Path) -> dict[str, object]:
    """監査ログからセッション別CSVとmanifestを生成する。

    Args:
        logs: 変換する監査ログJSONL。
        output_dir: 新規作成する出力ディレクトリ。

    Returns:
        保存したmanifestと同じ辞書。

    Raises:
        AnalysisInputError: 入力重複、既存出力、変換・検証・公開に失敗した場合。
        SignalInputError: 監査ログが不正な場合。
    """

    resolved_logs = [path.resolve() for path in logs]
    if len(set(resolved_logs)) != len(resolved_logs):
        raise AnalysisInputError("input log paths must be unique")
    if output_dir.exists():
        raise AnalysisInputError(f"{output_dir}: output directory already exists")

    output_parent = output_dir.resolve().parent
    try:
        output_parent.mkdir(parents=True, exist_ok=True)
        temporary = Path(tempfile.mkdtemp(prefix=f".{output_dir.name}-", dir=output_parent))
        temporary.chmod(0o700)
    except OSError as error:
        raise AnalysisInputError(f"{output_dir}: cannot create temporary output: {error}") from error

    manifest: dict[str, object] = {"version": 1, "sources": [], "sessions": []}
    try:
        session_number = 0
        for log in resolved_logs:
            source_hash = sha256(log)
            messages = read_log(log)
            if sha256(log) != source_hash:
                raise AnalysisInputError(f"{log}: input changed while it was being read")
            manifest["sources"].append(
                {
                    "path": str(log),
                    "sha256": source_hash,
                    "record_count": len(messages),
                }
            )
            for session_id, session_messages in group_sessions(messages):
                session_number += 1
                csv_name = f"session-{session_number:04d}.csv"
                csv_path = temporary / csv_name
                write_session_csv(csv_path, session_messages)
                verify_session_csv(csv_path, session_messages)
                source_lines = [message.line_number for message in session_messages]
                manifest["sessions"].append(
                    {
                        "session_id": session_id,
                        "source_path": str(log),
                        "source_sha256": source_hash,
                        "csv_path": csv_name,
                        "source_line_start": min(source_lines),
                        "source_line_end": max(source_lines),
                        "record_count": len(session_messages),
                        "character_count": sum(
                            len(message.message) for message in session_messages
                        ),
                    }
                )

        manifest_path = temporary / "manifest.json"
        with manifest_path.open("w", encoding="utf-8") as destination:
            json.dump(manifest, destination, ensure_ascii=False, indent=2)
            destination.write("\n")
            destination.flush()
            os.fsync(destination.fileno())
        manifest_path.chmod(0o600)
        for source in manifest["sources"]:
            source_path = Path(source["path"])
            if sha256(source_path) != source["sha256"]:
                raise AnalysisInputError(
                    f"{source_path}: input changed before output was published"
                )
        temporary.rename(output_dir)
    except Exception:
        shutil.rmtree(temporary, ignore_errors=True)
        raise
    return manifest


def main(arguments: Sequence[str] | None = None) -> int:
    """CLIを実行し、manifestの要約またはエラーを出力する。

    Args:
        arguments: プログラム名を除いた引数。省略時はプロセス引数を使う。

    Returns:
        成功時は0、入力または生成エラー時は2。
    """

    options = parse_arguments(sys.argv[1:] if arguments is None else arguments)
    try:
        manifest = prepare(options.logs, options.output_dir)
    except (AnalysisInputError, SignalInputError) as error:
        print(error, file=sys.stderr)
        return 2
    print(
        json.dumps(
            {
                "sources": len(manifest["sources"]),
                "sessions": len(manifest["sessions"]),
                "output_dir": str(options.output_dir),
            },
            ensure_ascii=False,
        )
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
