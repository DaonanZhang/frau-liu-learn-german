#!/usr/bin/env python3
from __future__ import annotations

import argparse
import os
import re
import sys
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

from openpyxl import load_workbook


REPO_ROOT = Path(__file__).resolve().parent.parent
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")

import django  # noqa: E402

django.setup()

from apps.exam_preparation.models import ExerciseBase  # noqa: E402
from apps.exam_preparation.speaking_audio import (  # noqa: E402
    DEFAULT_VOICE,
    ensure_speaking_turn_audio,
    speaking_turn_audio_path,
)


FILENAME_ID = re.compile(r"_Sprechen_Teil2_(\d{3})\.xlsx$", re.IGNORECASE)
EXPECTED_IDS = {f"{number:03}" for number in range(1, 41)}


class WorkbookValidationError(ValueError):
    pass


def _records(workbook, sheet_name: str) -> list[dict[str, object]]:
    rows = list(workbook[sheet_name].iter_rows(values_only=True))
    headers = [str(value).strip() if value is not None else "" for value in rows[0]]
    return [
        dict(zip(headers, row, strict=False))
        for row in rows[1:]
        if any(value not in (None, "") for value in row)
    ]


def _normalized_id(value: object) -> str:
    text = str(value or "").strip()
    if not re.fullmatch(r"\d+(?:\.0+)?", text):
        return text
    return f"{int(float(text)):03}"


def parse_workbook(path: Path) -> dict[str, object]:
    match = FILENAME_ID.search(path.name)
    if not match:
        raise WorkbookValidationError(f"{path.name}: filename must end with _Sprechen_Teil2_<ID>.xlsx")
    external_id = match.group(1)
    workbook = load_workbook(path, read_only=True, data_only=True)
    required_sheets = {"meta", "Folien", "example"}
    missing_sheets = required_sheets - set(workbook.sheetnames)
    if missing_sheets:
        raise WorkbookValidationError(f"{path.name}: missing sheets {sorted(missing_sheets)}")

    meta = _records(workbook, "meta")
    slides = _records(workbook, "Folien")
    turns = _records(workbook, "example")
    if len(meta) != 1:
        raise WorkbookValidationError(f"{path.name}: expected one meta row; found {len(meta)}")
    if len(slides) != 5:
        raise WorkbookValidationError(f"{path.name}: expected five Folien rows; found {len(slides)}")
    if len(turns) != 10:
        raise WorkbookValidationError(f"{path.name}: expected ten example rows; found {len(turns)}")

    linked_ids = [_normalized_id(row.get("ID")) for row in [*meta, *slides]]
    linked_ids += [_normalized_id(row.get("exercise_id")) for row in turns]
    wrong_ids = sorted({value for value in linked_ids if value != external_id})
    if wrong_ids:
        raise WorkbookValidationError(
            f"{path.name}: linked IDs {wrong_ids} do not match filename ID {external_id}"
        )

    slide_ids = [str(row.get("Folie_ID") or "").strip() for row in slides]
    expected_slide_ids = [f"Folie_{number:02}" for number in range(1, 6)]
    if slide_ids != expected_slide_ids:
        raise WorkbookValidationError(f"{path.name}: invalid Folie_ID order {slide_ids}")

    tasks = [str(row.get("task") or "").strip() for row in turns]
    if tasks[:5] != expected_slide_ids or tasks[5:] != ["Antwort/Frage"] * 5:
        raise WorkbookValidationError(f"{path.name}: invalid example task order {tasks}")
    for sequence, turn in enumerate(turns, start=1):
        for column in ("Rolle", "task", "example_text"):
            if not str(turn.get(column) or "").strip():
                raise WorkbookValidationError(
                    f"{path.name}: example row {sequence} has empty {column}"
                )

    return {
        "external_id": external_id,
        "title": str(meta[0].get("标题") or "").strip(),
        "turns": [
            {
                "sequence": sequence,
                "role": str(turn["Rolle"]).strip(),
                "text": str(turn["example_text"]).strip(),
            }
            for sequence, turn in enumerate(turns, start=1)
        ],
    }


def load_batch(source_dir: Path) -> list[dict[str, object]]:
    paths = sorted(source_dir.glob("*.xlsx"))
    parsed = [parse_workbook(path) for path in paths]
    ids = {item["external_id"] for item in parsed}
    if ids != EXPECTED_IDS:
        missing = sorted(EXPECTED_IDS - ids)
        extra = sorted(ids - EXPECTED_IDS)
        raise WorkbookValidationError(
            f"expected Goethe B1 Sprechen Teil 2 IDs 001-040; missing={missing}, extra={extra}"
        )
    if len(parsed) != len(ids):
        raise WorkbookValidationError("duplicate Goethe B1 Sprechen Teil 2 filename IDs")
    return sorted(parsed, key=lambda item: item["external_id"])


def generate_audio(
    batch: list[dict[str, object]], *, apply: bool, overwrite: bool = False, limit: int = 0,
    workers: int = 1,
) -> tuple[int, int, int]:
    turns = [
        (exercise, turn)
        for exercise in batch
        for turn in exercise["turns"]
    ]
    existing = sum(
        speaking_turn_audio_path(
            exercise_type=ExerciseBase.ExerciseType.SPEAKING_TEIL2,
            exam_type="GOETHE",
            level="B1",
            external_id=exercise["external_id"],
            sequence=turn["sequence"],
        ).is_file()
        for exercise, turn in turns
    )
    missing = len(turns) - existing
    characters = sum(len(turn["text"]) for _, turn in turns)
    print(
        f"Validated {len(batch)} workbooks and {len(turns)} turns "
        f"({characters} characters); {existing} files present, {missing} missing."
    )
    if not apply:
        print("Dry run only. Use --apply to call Azure Speech and write MP3 files.")
        return 0, existing, missing

    pending = []
    for exercise, turn in turns:
        target = speaking_turn_audio_path(
            exercise_type=ExerciseBase.ExerciseType.SPEAKING_TEIL2,
            exam_type="GOETHE",
            level="B1",
            external_id=exercise["external_id"],
            sequence=turn["sequence"],
        )
        if target.is_file() and not overwrite:
            continue
        if limit and len(pending) >= limit:
            break
        pending.append((exercise, turn))

    def generate_one(item) -> None:
        exercise, turn = item
        ensure_speaking_turn_audio(
            exercise_type=ExerciseBase.ExerciseType.SPEAKING_TEIL2,
            exam_type="GOETHE",
            level="B1",
            external_id=exercise["external_id"],
            sequence=turn["sequence"],
            text=turn["text"],
            voice=DEFAULT_VOICE,
            overwrite=overwrite,
        )

    generated = 0
    with ThreadPoolExecutor(max_workers=workers) as executor:
        futures = [executor.submit(generate_one, item) for item in pending]
        for future in as_completed(futures):
            future.result()
            generated += 1
            if generated % 25 == 0:
                print(f"Generated {generated} MP3 files...", flush=True)
    print(f"Generated {generated} MP3 files.")
    return generated, existing, missing


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Validate Goethe B1 Sprechen Teil 2 workbooks and generate Azure turn audio."
    )
    parser.add_argument("source_dir", type=Path)
    parser.add_argument("--apply", action="store_true")
    parser.add_argument("--overwrite", action="store_true")
    parser.add_argument("--limit", type=int, default=0)
    parser.add_argument("--workers", type=int, default=1)
    args = parser.parse_args()
    if args.limit < 0:
        parser.error("--limit must be zero or greater")
    if not 1 <= args.workers <= 8:
        parser.error("--workers must be between 1 and 8")
    batch = load_batch(args.source_dir)
    generate_audio(
        batch,
        apply=args.apply,
        overwrite=args.overwrite,
        limit=args.limit,
        workers=args.workers,
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
