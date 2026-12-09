#!/usr/bin/env python3
"""索引付き中間サマリの構造と原文位置を検証する。"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any


ACTION_TYPES = {"substance_preserving_revision", "substance_changing_revision", "explanation"}
REACTIONS = {"explicit_approval", "accepted_and_continued", "partial_approval", "revision_requested", "clarification_requested", "indeterminate"}
EPISODE_KEYS = {"episode_id", "target_context", "feedback_rounds", "source_turns"}
ROUND_KEYS = {"human_feedback", "codex_action", "human_reaction"}
TURN_KEYS = {"path", "session_id", "line"}
INDEX_KEYS = {"episode_id", "branch", "path", "session_id", "properties", "target", "codex_action_types", "final_reaction", "summary_ref"}
PROPERTY_KEYS = {"Accuracy", "Groundedness or faithfulness", "Completeness", "Relevance", "Consistency", "Clarity and coherence", "Terminology or compliance", "Citation, traceability, or accountability", "Formatting and presentation", "Context awareness", "Hallucination-free"}
ASSESSMENT_KEYS = {"status", "properties", "evidence_turns", "reason"}


class ValidationError(ValueError):
    """中間サマリが契約を満たさない。"""


def load_jsonl(path: Path) -> list[dict[str, Any]]:
    """JSON Linesを辞書の配列として読む。"""

    rows = []
    for number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
        try:
            value = json.loads(line)
        except json.JSONDecodeError as error:
            raise ValidationError(f"{path}:{number}: invalid JSON: {error}") from error
        if not isinstance(value, dict):
            raise ValidationError(f"{path}:{number}: object required")
        rows.append(value)
    return rows


def require_keys(value: dict[str, Any], keys: set[str], field: str) -> None:
    """キー集合を完全一致で検証する。"""

    if set(value) != keys:
        raise ValidationError(f"{field}: expected keys {sorted(keys)}, got {sorted(value)}")


def validate_turn(turn: Any, field: str, speaker: str | None, repository: Path) -> None:
    """単一発言の位置と話者を原文へ照合する。"""

    if not isinstance(turn, dict):
        raise ValidationError(f"{field}: object required")
    require_keys(turn, TURN_KEYS, field)
    line = turn["line"]
    if not isinstance(line, int) or isinstance(line, bool) or line < 1:
        raise ValidationError(f"{field}.line: positive integer required")
    path = repository / turn["path"]
    records = load_jsonl(path)
    if line > len(records):
        raise ValidationError(f"{field}.line: outside source")
    record = records[line - 1]
    if record.get("session_id") != turn["session_id"] or record.get("speaker") not in ({speaker} if speaker else {"human", "codex"}):
        raise ValidationError(f"{field}: source session or speaker mismatch")


def validate_assessment(value: Any, field: str, repository: Path) -> list[str]:
    """公式基準の判定と、その判定に使った原文位置を検証する。"""

    if not isinstance(value, dict):
        raise ValidationError(f"{field}: object required")
    require_keys(value, ASSESSMENT_KEYS, field)
    status, properties, evidence, reason = (value[key] for key in ("status", "properties", "evidence_turns", "reason"))
    if not isinstance(status, str) or status not in {"classified", "none", "indeterminate"}:
        raise ValidationError(f"{field}.status: invalid value")
    if not isinstance(properties, list) or any(not isinstance(name, str) or name not in PROPERTY_KEYS for name in properties) or len(set(properties)) != len(properties):
        raise ValidationError(f"{field}.properties: unique official criteria required")
    if (status == "classified") != bool(properties):
        raise ValidationError(f"{field}.properties: inconsistent with status")
    if not isinstance(evidence, list) or not evidence:
        raise ValidationError(f"{field}.evidence_turns: non-empty list required")
    for number, turn in enumerate(evidence, 1):
        validate_turn(turn, f"{field}.evidence_turns[{number}]", None, repository)
    if not isinstance(reason, str) or not reason.strip():
        raise ValidationError(f"{field}.reason: non-empty string required")
    return properties


def validate(episodes_path: Path, index_path: Path, repository: Path) -> None:
    """詳細記録、索引、原文参照の対応を検証する。"""

    episodes = load_jsonl(episodes_path)
    indexes = load_jsonl(index_path)
    episode_ids: set[str] = set()
    actions: dict[str, list[str]] = {}
    reactions: dict[str, str] = {}
    assessments: dict[str, list[str]] = {}
    has_assessment: dict[str, bool] = {}
    for position, episode in enumerate(episodes, 1):
        field = f"episodes[{position}]"
        require_keys(episode, EPISODE_KEYS, field)
        episode_id = episode["episode_id"]
        if not isinstance(episode_id, str) or not episode_id or episode_id in episode_ids:
            raise ValidationError(f"{field}.episode_id: unique non-empty string required")
        episode_ids.add(episode_id)
        if not isinstance(episode["target_context"], str) or not episode["target_context"].strip():
            raise ValidationError(f"{field}.target_context: non-empty string required")
        rounds = episode["feedback_rounds"]
        if not isinstance(rounds, list) or not rounds:
            raise ValidationError(f"{field}.feedback_rounds: non-empty list required")
        episode_actions = []
        episode_properties: list[str] = []
        round_versions: set[bool] = set()
        for round_number, item in enumerate(rounds, 1):
            round_field = f"{field}.feedback_rounds[{round_number}]"
            if not isinstance(item, dict):
                raise ValidationError(f"{round_field}: object required")
            require_keys(item, ROUND_KEYS, round_field)
            for name, speaker in (("human_feedback", "human"), ("codex_action", "codex"), ("human_reaction", "human")):
                part = item[name]
                expected = {"summary", "source_turn"} | ({"type"} if name != "human_feedback" else set())
                if not isinstance(part, dict):
                    raise ValidationError(f"{round_field}.{name}: object required")
                if name == "human_feedback" and "property_assessment" in part:
                    expected.add("property_assessment")
                require_keys(part, expected, f"{round_field}.{name}")
                validate_turn(part["source_turn"], f"{round_field}.{name}.source_turn", speaker, repository)
                if name == "human_feedback":
                    new_version = "property_assessment" in part
                    round_versions.add(new_version)
                    if new_version:
                        episode_properties.extend(validate_assessment(part["property_assessment"], f"{round_field}.{name}.property_assessment", repository))
            if item["codex_action"]["type"] not in ACTION_TYPES:
                raise ValidationError(f"{round_field}.codex_action.type: invalid value")
            if item["human_reaction"]["type"] not in REACTIONS:
                raise ValidationError(f"{round_field}.human_reaction.type: invalid value")
            episode_actions.append(item["codex_action"]["type"])
        actions[episode_id] = episode_actions
        reactions[episode_id] = rounds[-1]["human_reaction"]["type"]
        if len(round_versions) != 1:
            raise ValidationError(f"{field}: mixed property schema versions")
        has_assessment[episode_id] = True in round_versions
        assessments[episode_id] = episode_properties
    index_ids: set[str] = set()
    for position, item in enumerate(indexes, 1):
        field = f"index[{position}]"
        new_version = "property_schema_version" in item
        require_keys(item, INDEX_KEYS | ({"property_schema_version"} if new_version else set()), field)
        episode_id = item["episode_id"]
        if episode_id not in episode_ids or episode_id in index_ids:
            raise ValidationError(f"{field}.episode_id: missing or duplicate detail")
        index_ids.add(episode_id)
        if new_version != has_assessment[episode_id] or (new_version and (type(item["property_schema_version"]) is not int or item["property_schema_version"] != 2)):
            raise ValidationError(f"{field}: property schema version mismatch")
        if item["codex_action_types"] != actions[episode_id] or item["final_reaction"] != reactions[episode_id]:
            raise ValidationError(f"{field}: action or reaction differs from detail")
        if new_version:
            expected_properties = list(dict.fromkeys(assessments[episode_id]))
            if item["properties"] != expected_properties:
                raise ValidationError(f"{field}.properties: differs from feedback assessments")
        elif not isinstance(item["properties"], list) or not item["properties"]:
            raise ValidationError(f"{field}.properties: non-empty list required")
    if episode_ids != index_ids:
        raise ValidationError("episode and index IDs differ")


def main() -> int:
    """CLIエントリポイント。"""

    parser = argparse.ArgumentParser()
    parser.add_argument("episodes", type=Path)
    parser.add_argument("index", type=Path)
    parser.add_argument("--repository", type=Path, default=Path.cwd())
    args = parser.parse_args()
    try:
        validate(args.episodes, args.index, args.repository.resolve())
    except (OSError, ValidationError) as error:
        print(error, file=sys.stderr)
        return 2
    print(json.dumps({"episodes": len(load_jsonl(args.episodes)), "status": "valid"}))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
