"""監査ログの行範囲からエピソードとモデル設定の索引を作る。"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

from .transcript import AuditMessage


def build_index(audit_path: Path, definitions: object) -> dict:
    """エピソード定義を検証し、各範囲の設定の組を返す。

    Args:
        audit_path: 対象の監査ログJSONL。
        definitions: episodes配列を持つエピソード定義。

    Returns:
        対象ログとエピソードごとの設定の組を含む索引。

    Raises:
        ValueError: 定義または監査ログの形式が不正な場合。
    """

    if not isinstance(definitions, dict) or not isinstance(definitions.get("episodes"), list):
        raise ValueError("episodes must be an array")
    rows = []
    for number, line in enumerate(audit_path.read_text(encoding="utf-8").splitlines(), 1):
        try:
            row = json.loads(line)
            if not isinstance(row, dict):
                raise ValueError("row must be an object")
            # 必須フィールドを持つ実際の監査ログだけを受け付ける。
            message = AuditMessage(**row)
            if (not all(isinstance(value, str) and value for value in
                        (message.timestamp, message.session_id, message.speaker))
                    or not isinstance(message.message, str)
                    or (message.phase is not None and not isinstance(message.phase, str))
                    or not all(isinstance(value, str) and value for value in
                               (message.model, message.reasoning_effort))):
                raise ValueError("invalid audit message")
            rows.append(message)
        except (ValueError, TypeError) as error:
            raise ValueError(f"invalid audit line {number}: {error}") from error
    episodes = []
    ids = set()
    for episode in definitions["episodes"]:
        if not isinstance(episode, dict):
            raise ValueError("episode must be an object")
        identifier, start, end = episode.get("id"), episode.get("start_line"), episode.get("end_line")
        if (not isinstance(identifier, str) or not identifier.strip() or identifier in ids
                or type(start) is not int or type(end) is not int
                or not 1 <= start <= end <= len(rows)):
            raise ValueError("invalid episode id or range")
        ids.add(identifier)
        settings = []
        seen = set()
        for row in rows[start - 1:end]:
            pair = (row.model, row.reasoning_effort)
            if not all(isinstance(value, str) and value for value in pair):
                raise ValueError("invalid model settings")
            if pair not in seen:
                seen.add(pair)
                settings.append({"model": pair[0], "reasoning_effort": pair[1]})
        episodes.append({"id": identifier, "start_line": start, "end_line": end, "model_settings": settings})
    return {"audit_log": str(audit_path), "episodes": episodes}


def main() -> None:
    """定義JSONと監査ログを読み、索引JSONを標準出力へ書く。"""

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("audit_log", type=Path)
    parser.add_argument("definitions", type=Path)
    args = parser.parse_args()
    try:
        definitions = json.loads(args.definitions.read_text(encoding="utf-8"))
        result = build_index(args.audit_log, definitions)
    except (OSError, ValueError) as error:
        parser.exit(1, f"error: {error}\n")
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
