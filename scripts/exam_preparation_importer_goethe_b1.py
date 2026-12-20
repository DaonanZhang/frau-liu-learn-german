#!/usr/bin/env python3
from __future__ import annotations

import re
from collections import defaultdict
from pathlib import Path

import pandas as pd

import exam_preparation_importer as shared
from apps.exam_preparation.speaking_audio import speaking_turn_audio_url


GOETHE_B1_READING_TEIL1_META_COLUMNS = [
    "ID",
    "Description",
    "标题",
    "文本",
    "考试类型",
    "Time",
    "是否真题",
]
GOETHE_B1_READING_TEIL1_EXERCISE_COLUMNS = [
    "exercise_id",
    "question_id",
    "question",
    "answer",
    "is_correct",
    "explanation",
]
GOETHE_B1_READING_TEIL5_META_COLUMNS = [
    "ID",
    "task",
    "description",
    "标题",
    "文本",
    "考试类型",
    "Time",
    "是否真题",
]
GOETHE_B1_READING_TEIL5_EXERCISE_COLUMNS = GOETHE_B1_READING_TEIL1_EXERCISE_COLUMNS
GOETHE_B1_SPEAKING_TEIL2_META_COLUMNS = [
    "ID",
    "标题",
    "题目",
    "tag",
    "考试类型",
    "Dauer",
    "是否真题",
]
GOETHE_B1_SPEAKING_TEIL1_META_COLUMNS = [
    "ID",
    "标题",
    "题目",
    "Tasks",
    "考试类型",
    "Dauer",
    "是否真题",
]
GOETHE_B1_SPEAKING_TEIL1_EXAMPLE_COLUMNS = [
    "exercise_id",
    "Rolle",
    "example_text",
    "example_translate",
]
GOETHE_B1_SPEAKING_TEIL2_SLIDE_COLUMNS = [
    "ID",
    "Folie_ID",
    "Folie_Description",
    "Folie_content",
]
GOETHE_B1_SPEAKING_TEIL2_EXAMPLE_COLUMNS = [
    "exercise_id",
    "Rolle",
    "task",
    "example_text",
]


def _meaningful_rows(frame: pd.DataFrame) -> list[dict[str, str]]:
    return [
        row
        for row in shared.iter_records(frame)
        if any(shared.clean_text(value) for value in row.values())
    ]


def _filename_id(path: Path) -> tuple[str, str]:
    match = re.fullmatch(r"reading_teil1_(\d+)", path.stem, flags=re.IGNORECASE)
    if not match:
        raise shared.ImportErrorWithContext(
            f"{path.name}: filename must match reading_teil1_<numeric ID>.xlsx or .xlsm"
        )
    return shared.normalize_link_id(match.group(1)), match.group(1)


def _scoped_filename_id(path: Path, pattern: str, expected: str) -> tuple[str, str]:
    match = re.fullmatch(pattern, path.stem, flags=re.IGNORECASE)
    if not match:
        raise shared.ImportErrorWithContext(f"{path.name}: filename must match {expected}")
    return shared.normalize_link_id(match.group(1)), match.group(1)


def _require_goethe_b1(path: Path, value: object) -> None:
    try:
        scope = shared.ExamScope.from_values(value, "B1")
    except ValueError as exc:
        raise shared.ImportErrorWithContext(f"{path.name}: {exc}") from exc
    if scope.exam_type != "GOETHE" or scope.level != "B1":
        raise shared.ImportErrorWithContext(
            f"{path.name}: expected Goethe B1 scope; found {scope.exam_type} {scope.level}"
        )


def _plain_text(value: object) -> str:
    return re.sub(r"<br\s*/?>", "\n", shared.clean_text(value), flags=re.IGNORECASE).strip()


def parse_goethe_b1_reading_teil1(path: Path) -> dict[str, object]:
    xlsx = pd.ExcelFile(path, engine="openpyxl")
    if xlsx.sheet_names != ["meta", "exercise"]:
        raise shared.ImportErrorWithContext(
            f"{path.name}: expected worksheets ['meta', 'exercise']; found {xlsx.sheet_names}"
        )

    meta_frame = shared.get_sheet(xlsx, "meta")
    exercise_frame = shared.get_sheet(xlsx, "exercise")
    shared.require_columns(meta_frame, GOETHE_B1_READING_TEIL1_META_COLUMNS, "meta")
    shared.require_columns(
        exercise_frame,
        GOETHE_B1_READING_TEIL1_EXERCISE_COLUMNS,
        "exercise",
    )

    meta_rows = _meaningful_rows(meta_frame)
    shared.require_one_exercise_per_file(path, len(meta_rows))
    meta = meta_rows[0]
    filename_id, filename_id_padded = _filename_id(path)
    meta_id = shared.normalize_link_id(meta["ID"])
    if meta_id != filename_id:
        raise shared.ImportErrorWithContext(
            f"{path.name}: meta.ID {meta_id!r} does not match filename ID {filename_id!r}"
        )

    try:
        scope = shared.ExamScope.from_values(meta["考试类型"], "B1")
    except ValueError as exc:
        raise shared.ImportErrorWithContext(f"{path.name}: {exc}") from exc
    if scope.exam_type != "GOETHE" or scope.level != "B1":
        raise shared.ImportErrorWithContext(
            f"{path.name}: expected Goethe B1 scope; found {scope.exam_type} {scope.level}"
        )
    if "等级" in meta_frame.columns and shared.clean_text(meta.get("等级")).upper() != "B1":
        raise shared.ImportErrorWithContext(
            f"{path.name}: 等级 must be B1 when the column is present"
        )

    for column in ("Description", "标题", "文本", "Time"):
        if not shared.clean_text(meta[column]):
            raise shared.ImportErrorWithContext(
                f"{path.name}: meta.{column} must not be empty"
            )
    if not re.search(r"\b10\b", shared.clean_text(meta["Time"])):
        raise shared.ImportErrorWithContext(
            f"{path.name}: Goethe B1 Lesen Teil 1 Time must be 10 minutes"
        )

    rows = _meaningful_rows(exercise_frame)
    if not rows:
        raise shared.ImportErrorWithContext(f"{path.name}: exercise sheet is empty")
    mismatched_ids = sorted({
        shared.normalize_link_id(row["exercise_id"])
        for row in rows
        if shared.normalize_link_id(row["exercise_id"]) != meta_id
    })
    if mismatched_ids:
        raise shared.ImportErrorWithContext(
            f"{path.name}: exercise.exercise_id values {mismatched_ids} do not match meta.ID {meta_id!r}"
        )

    example_rows = [
        row for row in rows
        if shared.clean_text(row["question_id"]).lower().startswith("beispiel")
    ]
    if len(example_rows) > 1:
        raise shared.ImportErrorWithContext(
            f"{path.name}: expected at most one Beispiel row; found {len(example_rows)}"
        )
    if example_rows:
        example = example_rows[0]
        example_question = shared.clean_text(example["question"])
        example_answer = shared.clean_text(example["answer"])
        if example_question or example_answer:
            if not example_question:
                raise shared.ImportErrorWithContext(
                    f"{path.name}: Beispiel question must not be empty when an answer is present"
                )
            if example_answer not in {"Richtig", "Falsch"}:
                raise shared.ImportErrorWithContext(
                    f"{path.name}: Beispiel answer must be Richtig or Falsch"
                )
            if not shared.parse_bool(example["is_correct"]):
                raise shared.ImportErrorWithContext(
                    f"{path.name}: Beispiel row must be marked correct"
                )

    grouped_questions: dict[int, list[dict[str, str]]] = defaultdict(list)
    for row in rows:
        if shared.clean_text(row["question_id"]).lower().startswith("beispiel"):
            continue
        question_number = shared.parse_int(row["question_id"], "question_id")
        grouped_questions[question_number].append(row)
    if set(grouped_questions) != {1, 2, 3, 4, 5, 6}:
        raise shared.ImportErrorWithContext(
            f"{path.name}: expected question IDs 1-6; found {sorted(grouped_questions)}"
        )

    questions = []
    for question_number in range(1, 7):
        question_rows = grouped_questions[question_number]
        if len(question_rows) != 2:
            raise shared.ImportErrorWithContext(
                f"{path.name}: question {question_number} must have exactly two options"
            )
        question_texts = {shared.clean_text(row["question"]) for row in question_rows}
        if len(question_texts) != 1 or not next(iter(question_texts), ""):
            raise shared.ImportErrorWithContext(
                f"{path.name}: question {question_number} text is empty or inconsistent"
            )
        answers = {shared.clean_text(row["answer"]) for row in question_rows}
        if answers != {"Richtig", "Falsch"}:
            raise shared.ImportErrorWithContext(
                f"{path.name}: question {question_number} must contain Richtig and Falsch options"
            )
        context = f"{path.name}: question {question_number}"
        shared.require_exactly_one_correct_answer(question_rows, context=context)
        explanations = shared.resolve_explanations(
            row["explanation"] for row in question_rows
        )
        questions.append({
            "question_number": question_number,
            "question_text": next(iter(question_texts)),
            "explanation": explanations.question_explanation,
            "explanation_scope": explanations.scope,
            "options": [
                {
                    "option_key": shared.option_key_from_index(index),
                    "option_text": shared.clean_text(row["answer"]),
                    "is_correct": shared.parse_bool(row["is_correct"]),
                    "explanation": explanations.option_explanations[index],
                    "sort_order": index + 1,
                }
                for index, row in enumerate(question_rows)
            ],
        })

    return {
        "external_id": f"teil1-{filename_id_padded}",
        "title": shared.clean_text(meta["标题"]),
        "text_markdown": shared.clean_text(meta["文本"]),
        "is_real_exam": shared.parse_bool(meta["是否真题"]),
        "questions": questions,
    }


def import_goethe_b1_reading_teil1(path: Path) -> int:
    parsed = parse_goethe_b1_reading_teil1(path)
    base = shared.upsert_base(
        level="B1",
        skill=shared.ExerciseBase.Skill.READING,
        exercise_type=shared.ExerciseBase.ExerciseType.READING_UNDERSTANDING,
        external_id=parsed["external_id"],
        title=parsed["title"],
        exam_type="GOETHE",
        is_real_exam=parsed["is_real_exam"],
        imported_from_file=path.name,
    )
    exercise, _ = shared.ReadingUnderstandingExercise.objects.update_or_create(
        exercise_base=base,
        defaults={"text_markdown": parsed["text_markdown"]},
    )
    exercise.questions.all().delete()
    for question_data in parsed["questions"]:
        question = shared.ReadingUnderstandingQuestion.objects.create(
            exercise=exercise,
            question_number=question_data["question_number"],
            question_text=question_data["question_text"],
            explanation=question_data["explanation"],
            explanation_scope=question_data["explanation_scope"],
        )
        for option_data in question_data["options"]:
            shared.ReadingUnderstandingAnswerOption.objects.create(
                question=question,
                **option_data,
            )
    return 1


def parse_goethe_b1_reading_teil5(path: Path) -> dict[str, object]:
    xlsx = pd.ExcelFile(path, engine="openpyxl")
    if xlsx.sheet_names != ["meta", "exercise"]:
        raise shared.ImportErrorWithContext(
            f"{path.name}: expected worksheets ['meta', 'exercise']; found {xlsx.sheet_names}"
        )
    meta_frame = shared.get_sheet(xlsx, "meta")
    exercise_frame = shared.get_sheet(xlsx, "exercise")
    shared.require_columns(meta_frame, GOETHE_B1_READING_TEIL5_META_COLUMNS, "meta")
    shared.require_columns(exercise_frame, GOETHE_B1_READING_TEIL5_EXERCISE_COLUMNS, "exercise")

    meta_rows = _meaningful_rows(meta_frame)
    shared.require_one_exercise_per_file(path, len(meta_rows))
    meta = meta_rows[0]
    filename_id, filename_id_padded = _scoped_filename_id(
        path,
        r"reading_teil5_(\d+)",
        "reading_teil5_<numeric ID>.xlsx or .xlsm",
    )
    meta_id = shared.normalize_link_id(meta["ID"])
    if meta_id != filename_id:
        raise shared.ImportErrorWithContext(
            f"{path.name}: meta.ID {meta_id!r} does not match filename ID {filename_id!r}"
        )
    _require_goethe_b1(path, meta["考试类型"])
    for column in ("task", "标题", "文本", "Time"):
        if not shared.clean_text(meta[column]):
            raise shared.ImportErrorWithContext(f"{path.name}: meta.{column} must not be empty")
    if not re.search(r"\b10\b", shared.clean_text(meta["Time"])):
        raise shared.ImportErrorWithContext(
            f"{path.name}: Goethe B1 Lesen Teil 5 Time must be 10 minutes"
        )

    rows = _meaningful_rows(exercise_frame)
    mismatched_ids = sorted({
        shared.normalize_link_id(row["exercise_id"])
        for row in rows
        if shared.normalize_link_id(row["exercise_id"]) != meta_id
    })
    if mismatched_ids:
        raise shared.ImportErrorWithContext(
            f"{path.name}: exercise.exercise_id values {mismatched_ids} do not match meta.ID {meta_id!r}"
        )

    grouped_questions: dict[int, list[dict[str, str]]] = defaultdict(list)
    for row in rows:
        grouped_questions[shared.parse_int(row["question_id"], "question_id")].append(row)
    if set(grouped_questions) != {1, 2, 3, 4}:
        raise shared.ImportErrorWithContext(
            f"{path.name}: expected question IDs 1-4; found {sorted(grouped_questions)}"
        )

    questions = []
    for question_number in range(1, 5):
        question_rows = grouped_questions[question_number]
        if len(question_rows) != 3:
            raise shared.ImportErrorWithContext(
                f"{path.name}: question {question_number} must have exactly three options"
            )
        question_texts = {shared.clean_text(row["question"]) for row in question_rows}
        if len(question_texts) != 1 or not next(iter(question_texts), ""):
            raise shared.ImportErrorWithContext(
                f"{path.name}: question {question_number} text is empty or inconsistent"
            )
        if any(not shared.clean_text(row["answer"]) for row in question_rows):
            raise shared.ImportErrorWithContext(
                f"{path.name}: question {question_number} contains an empty option"
            )
        context = f"{path.name}: question {question_number}"
        shared.require_exactly_one_correct_answer(question_rows, context=context)
        explanations = shared.resolve_explanations(row["explanation"] for row in question_rows)
        questions.append({
            "question_number": question_number,
            "question_text": next(iter(question_texts)),
            "explanation": explanations.question_explanation,
            "explanation_scope": explanations.scope,
            "options": [
                {
                    "option_key": shared.option_key_from_index(index),
                    "option_text": shared.clean_text(row["answer"]),
                    "is_correct": shared.parse_bool(row["is_correct"]),
                    "explanation": explanations.option_explanations[index],
                    "sort_order": index + 1,
                }
                for index, row in enumerate(question_rows)
            ],
        })

    title = _plain_text(meta["标题"])
    description = _plain_text(meta["description"])
    text = _plain_text(meta["文本"])
    return {
        "external_id": f"teil5-{filename_id_padded}",
        "title": title,
        "text_markdown": "\n\n".join(part for part in (description, text) if part),
        "is_real_exam": shared.parse_bool(meta["是否真题"]),
        "questions": questions,
    }


def import_goethe_b1_reading_teil5(path: Path) -> int:
    parsed = parse_goethe_b1_reading_teil5(path)
    base = shared.upsert_base(
        level="B1",
        skill=shared.ExerciseBase.Skill.READING,
        exercise_type=shared.ExerciseBase.ExerciseType.READING_UNDERSTANDING,
        external_id=parsed["external_id"],
        title=parsed["title"],
        exam_type="GOETHE",
        is_real_exam=parsed["is_real_exam"],
        imported_from_file=path.name,
    )
    exercise, _ = shared.ReadingUnderstandingExercise.objects.update_or_create(
        exercise_base=base,
        defaults={"text_markdown": parsed["text_markdown"]},
    )
    exercise.questions.all().delete()
    for question_data in parsed["questions"]:
        question = shared.ReadingUnderstandingQuestion.objects.create(
            exercise=exercise,
            question_number=question_data["question_number"],
            question_text=question_data["question_text"],
            explanation=question_data["explanation"],
            explanation_scope=question_data["explanation_scope"],
        )
        for option_data in question_data["options"]:
            shared.ReadingUnderstandingAnswerOption.objects.create(question=question, **option_data)
    return 1


def parse_goethe_b1_speaking_teil1(path: Path) -> dict[str, object]:
    xlsx = pd.ExcelFile(path, engine="openpyxl")
    if xlsx.sheet_names != ["meta", "example"]:
        raise shared.ImportErrorWithContext(
            f"{path.name}: expected worksheets ['meta', 'example']; found {xlsx.sheet_names}"
        )
    meta_frame = shared.get_sheet(xlsx, "meta")
    example_frame = shared.get_sheet(xlsx, "example")
    shared.require_columns(meta_frame, GOETHE_B1_SPEAKING_TEIL1_META_COLUMNS, "meta")
    shared.require_columns(
        example_frame,
        GOETHE_B1_SPEAKING_TEIL1_EXAMPLE_COLUMNS,
        "example",
    )

    meta_rows = _meaningful_rows(meta_frame)
    shared.require_one_exercise_per_file(path, len(meta_rows))
    meta = meta_rows[0]
    filename_id, filename_id_padded = _scoped_filename_id(
        path,
        r".*_Sprechen_Teil1_(\d+)",
        "<topic>_Sprechen_Teil1_<numeric ID>.xlsx or .xlsm",
    )
    meta_id = shared.normalize_link_id(meta["ID"])
    if meta_id != filename_id:
        raise shared.ImportErrorWithContext(
            f"{path.name}: meta.ID {meta_id!r} does not match filename ID {filename_id!r}"
        )
    _require_goethe_b1(path, meta["考试类型"])
    for column in ("标题", "题目", "Tasks", "Dauer"):
        if not shared.clean_text(meta[column]):
            raise shared.ImportErrorWithContext(f"{path.name}: meta.{column} must not be empty")

    rows = _meaningful_rows(example_frame)
    if not rows:
        raise shared.ImportErrorWithContext(f"{path.name}: example sheet is empty")
    dialogue = []
    for sequence, row in enumerate(rows, start=1):
        if shared.normalize_link_id(row["exercise_id"]) != meta_id:
            raise shared.ImportErrorWithContext(
                f"{path.name}: example.exercise_id does not match meta.ID at row {sequence + 1}"
            )
        role = shared.clean_text(row["Rolle"])
        text = shared.clean_text(row["example_text"])
        if role not in {"TN1", "TN2"}:
            raise shared.ImportErrorWithContext(
                f"{path.name}: example row {sequence + 1} must use Rolle TN1 or TN2"
            )
        if not text:
            raise shared.ImportErrorWithContext(
                f"{path.name}: example row {sequence + 1} has empty example_text"
            )
        dialogue.append({
            "sequence": sequence,
            "role": role,
            "text": text,
            "translation_zh": shared.clean_text(row["example_translate"]),
            "audio_url": speaking_turn_audio_url(
                exercise_type=shared.ExerciseBase.ExerciseType.SPEAKING_TEIL1,
                exam_type="GOETHE",
                level="B1",
                external_id=filename_id_padded,
                sequence=sequence,
            ),
        })

    task_text = _plain_text(meta["题目"])
    task_points = [
        re.sub(r"^[\s\-–•]+", "", line).strip()
        for line in _plain_text(meta["Tasks"]).splitlines()
        if re.sub(r"^[\s\-–•]+", "", line).strip()
    ]
    combined_task = "\n\n".join(
        part for part in (task_text, "\n".join(f"• {point}" for point in task_points)) if part
    )
    return {
        "external_id": filename_id_padded,
        "level": "B1",
        "title": _plain_text(meta["标题"]),
        "task": combined_task,
        "exam_type": "GOETHE",
        "is_real_exam": shared.parse_bool(meta["是否真题"]),
        "instruction": "Planen und entscheiden Sie gemeinsam, was Sie tun möchten.",
        "content": {
            "schema_version": 1,
            "teil": "3",
            "format": "goethe_b1_planning",
            "duration": shared.clean_text(meta["Dauer"]),
            "task": combined_task,
            "topics": task_points,
            "sections": [{"type": "Beispieldialog", "turns": dialogue}],
            "dialogue": dialogue,
        },
    }


def import_goethe_b1_speaking_teil1(
    path: Path, *, generate_speaking_audio: bool = False
) -> int:
    return shared.save_speaking_exercise(
        path,
        parse_goethe_b1_speaking_teil1(path),
        shared.ExerciseBase.ExerciseType.SPEAKING_TEIL1,
        generate_speaking_audio=generate_speaking_audio,
    )


def parse_goethe_b1_speaking_teil2(path: Path) -> dict[str, object]:
    xlsx = pd.ExcelFile(path, engine="openpyxl")
    if xlsx.sheet_names != ["meta", "Folien", "example"]:
        raise shared.ImportErrorWithContext(
            f"{path.name}: expected worksheets ['meta', 'Folien', 'example']; found {xlsx.sheet_names}"
        )
    meta_frame = shared.get_sheet(xlsx, "meta")
    slide_frame = shared.get_sheet(xlsx, "Folien")
    example_frame = shared.get_sheet(xlsx, "example")
    shared.require_columns(meta_frame, GOETHE_B1_SPEAKING_TEIL2_META_COLUMNS, "meta")
    shared.require_columns(slide_frame, GOETHE_B1_SPEAKING_TEIL2_SLIDE_COLUMNS, "Folien")
    shared.require_columns(example_frame, GOETHE_B1_SPEAKING_TEIL2_EXAMPLE_COLUMNS, "example")

    meta_rows = _meaningful_rows(meta_frame)
    shared.require_one_exercise_per_file(path, len(meta_rows))
    meta = meta_rows[0]
    filename_id, filename_id_padded = _scoped_filename_id(
        path,
        r".+_Sprechen_Teil2_(\d+)",
        "<topic>_Sprechen_Teil2_<numeric ID>.xlsx or .xlsm",
    )
    meta_id = shared.normalize_link_id(meta["ID"])
    if meta_id != filename_id:
        raise shared.ImportErrorWithContext(
            f"{path.name}: meta.ID {meta_id!r} does not match filename ID {filename_id!r}"
        )
    _require_goethe_b1(path, meta["考试类型"])
    for column in ("标题", "题目", "Dauer"):
        if not shared.clean_text(meta[column]):
            raise shared.ImportErrorWithContext(f"{path.name}: meta.{column} must not be empty")

    slide_rows = _meaningful_rows(slide_frame)
    if len(slide_rows) != 5:
        raise shared.ImportErrorWithContext(
            f"{path.name}: expected exactly five Folien rows; found {len(slide_rows)}"
        )
    expected_slide_ids = [f"Folie_{number:02}" for number in range(1, 6)]
    slides = []
    for index, row in enumerate(slide_rows):
        if shared.normalize_link_id(row["ID"]) != meta_id:
            raise shared.ImportErrorWithContext(f"{path.name}: Folien.ID does not match meta.ID")
        slide_id = shared.clean_text(row["Folie_ID"])
        if slide_id != expected_slide_ids[index]:
            raise shared.ImportErrorWithContext(
                f"{path.name}: expected {expected_slide_ids[index]} at Folien row {index + 2}; found {slide_id!r}"
            )
        description = shared.clean_text(row["Folie_Description"])
        content = shared.clean_text(row["Folie_content"])
        if not description or not content:
            raise shared.ImportErrorWithContext(
                f"{path.name}: Folie {slide_id} must have description and content"
            )
        slides.append({
            "id": slide_id,
            "number": index + 1,
            "description": description,
            "content": content,
        })

    example_rows = _meaningful_rows(example_frame)
    if len(example_rows) != 10:
        raise shared.ImportErrorWithContext(
            f"{path.name}: expected exactly ten example rows; found {len(example_rows)}"
        )
    dialogue = []
    expected_tasks = [*expected_slide_ids, *(["Antwort/Frage"] * 5)]
    for sequence, (row, expected_task) in enumerate(zip(example_rows, expected_tasks), start=1):
        if shared.normalize_link_id(row["exercise_id"]) != meta_id:
            raise shared.ImportErrorWithContext(f"{path.name}: example.exercise_id does not match meta.ID")
        role = shared.clean_text(row["Rolle"])
        task = shared.clean_text(row["task"])
        text = shared.clean_text(row["example_text"])
        if task != expected_task:
            raise shared.ImportErrorWithContext(
                f"{path.name}: expected example task {expected_task!r} at row {sequence + 1}; found {task!r}"
            )
        if not role or not text:
            raise shared.ImportErrorWithContext(
                f"{path.name}: example row {sequence + 1} must have Rolle and example_text"
            )
        dialogue.append({
            "sequence": sequence,
            "role": role,
            "task": task,
            "text": text,
            "audio_url": speaking_turn_audio_url(
                exercise_type=shared.ExerciseBase.ExerciseType.SPEAKING_TEIL2,
                exam_type="GOETHE",
                level="B1",
                external_id=filename_id_padded,
                sequence=sequence,
            ),
        })

    return {
        "external_id": filename_id_padded,
        "level": "B1",
        "title": shared.clean_text(meta["标题"]),
        "task": shared.clean_text(meta["题目"]),
        "exam_type": "GOETHE",
        "is_real_exam": shared.parse_bool(meta["是否真题"]),
        "instruction": "Präsentieren Sie ein aktuelles Thema anhand der fünf Folien.",
        "content": {
            "schema_version": 1,
            "teil": "2",
            "format": "goethe_b1_presentation",
            "duration": shared.clean_text(meta["Dauer"]),
            "tag": shared.clean_text(meta["tag"]),
            "slides": slides,
            "dialogue": dialogue,
        },
    }


def import_goethe_b1_speaking_teil2(
    path: Path, *, generate_speaking_audio: bool = False
) -> int:
    return shared.save_speaking_exercise(
        path,
        parse_goethe_b1_speaking_teil2(path),
        shared.ExerciseBase.ExerciseType.SPEAKING_TEIL2,
        generate_speaking_audio=generate_speaking_audio,
    )
