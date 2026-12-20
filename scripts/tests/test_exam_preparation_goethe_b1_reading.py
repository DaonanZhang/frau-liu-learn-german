from pathlib import Path
import sys
import tempfile

import pandas as pd
from django.test import TestCase


SCRIPTS_DIR = Path(__file__).resolve().parents[1]
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

import exam_preparation_importer as shared  # noqa: E402
from exam_preparation_importer_goethe_b1 import (  # noqa: E402
    import_goethe_b1_reading_teil1,
    import_goethe_b1_reading_teil5,
    import_goethe_b1_speaking_teil1,
    import_goethe_b1_speaking_teil2,
    parse_goethe_b1_reading_teil1,
    parse_goethe_b1_reading_teil5,
    parse_goethe_b1_speaking_teil1,
    parse_goethe_b1_speaking_teil2,
)


class GoetheB1ReadingTeil1ImporterTests(TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()

    def tearDown(self):
        self.temp_dir.cleanup()

    def write_workbook(
        self,
        name="reading_teil1_001.xlsx",
        *,
        meta_id="001",
        exercise_id="001",
        include_example=True,
        example_question="Das ist ein Beispiel.",
        example_answer="Richtig",
        example_is_correct=True,
        title="Blog",
        text="Lesetext",
    ):
        exercise_rows = []
        if include_example:
            exercise_rows.append({
                "exercise_id": exercise_id,
                "question_id": "Beispiel",
                "question": example_question,
                "answer": example_answer,
                "is_correct": example_is_correct,
                "explanation": "",
            })
        for question_number in range(1, 7):
            exercise_rows.extend([
                {
                    "exercise_id": exercise_id,
                    "question_id": question_number,
                    "question": f"Aussage {question_number}",
                    "answer": "Richtig",
                    "is_correct": question_number % 2 == 1,
                    "explanation": f"Erklärung {question_number}",
                },
                {
                    "exercise_id": exercise_id,
                    "question_id": question_number,
                    "question": f"Aussage {question_number}",
                    "answer": "Falsch",
                    "is_correct": question_number % 2 == 0,
                    "explanation": "",
                },
            ])
        path = Path(self.temp_dir.name) / name
        with pd.ExcelWriter(path, engine="openpyxl") as writer:
            pd.DataFrame([{
                "ID": meta_id,
                "Description": "Lesen Sie den Text. Arbeitszeit: 10 Minuten",
                "标题": title,
                "文本": text,
                "考试类型": "Goethe B1",
                "Time": "10 Min.",
                "是否真题": False,
            }]).to_excel(writer, sheet_name="meta", index=False)
            pd.DataFrame(exercise_rows).to_excel(writer, sheet_name="exercise", index=False)
        return path

    def test_imports_six_true_false_questions_and_is_idempotent(self):
        path = self.write_workbook()

        import_goethe_b1_reading_teil1(path)
        import_goethe_b1_reading_teil1(path)

        base = shared.ExerciseBase.objects.get(
            exam_type="GOETHE",
            level="B1",
            exercise_type=shared.ExerciseBase.ExerciseType.READING_UNDERSTANDING,
            external_id="teil1-001",
        )
        self.assertEqual(base.title, "Blog")
        self.assertFalse(base.is_real_exam)
        exercise = base.reading_understanding_exercise
        self.assertEqual(exercise.text_markdown, "Lesetext")
        self.assertEqual(exercise.questions.count(), 6)
        self.assertEqual(
            sum(question.answer_options.count() for question in exercise.questions.all()),
            12,
        )
        self.assertEqual(
            [
                question.answer_options.get(is_correct=True).option_text
                for question in exercise.questions.order_by("question_number")
            ],
            ["Richtig", "Falsch", "Richtig", "Falsch", "Richtig", "Falsch"],
        )

    def test_rejects_child_ids_that_do_not_match_meta_and_filename(self):
        path = self.write_workbook(
            name="reading_teil1_020.xlsx",
            meta_id="020",
            exercise_id="018",
        )

        with self.assertRaisesRegex(shared.ImportErrorWithContext, "exercise.exercise_id"):
            parse_goethe_b1_reading_teil1(path)

    def test_allows_missing_example_row(self):
        path = self.write_workbook(include_example=False)

        parsed = parse_goethe_b1_reading_teil1(path)

        self.assertEqual(len(parsed["questions"]), 6)

    def test_allows_empty_example_row(self):
        path = self.write_workbook(
            example_question="",
            example_answer="",
            example_is_correct="",
        )

        parsed = parse_goethe_b1_reading_teil1(path)

        self.assertEqual(len(parsed["questions"]), 6)

    def test_rejects_partially_filled_example_row(self):
        path = self.write_workbook(example_question="", example_answer="Richtig")

        with self.assertRaisesRegex(shared.ImportErrorWithContext, "Beispiel question"):
            parse_goethe_b1_reading_teil1(path)

    def test_rejects_empty_title_and_text(self):
        path = self.write_workbook(title="", text="")

        with self.assertRaisesRegex(shared.ImportErrorWithContext, "meta.标题"):
            parse_goethe_b1_reading_teil1(path)


class GoetheB1ReadingTeil5ImporterTests(TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()

    def tearDown(self):
        self.temp_dir.cleanup()

    def write_workbook(self, *, description="Lesen Sie die Hausordnung.", title="Hausordnung"):
        rows = []
        for question_number in range(1, 5):
            for option_number, option_text in enumerate(("Antwort A", "Antwort B", "Antwort C")):
                rows.append({
                    "exercise_id": "001",
                    "question_id": question_number,
                    "question": f"Frage {question_number}",
                    "answer": option_text,
                    "is_correct": option_number == question_number % 3,
                    "explanation": f"Erklärung {question_number}" if option_number == 0 else "",
                })
        path = Path(self.temp_dir.name) / "reading_teil5_001.xlsx"
        with pd.ExcelWriter(path, engine="openpyxl") as writer:
            pd.DataFrame([{
                "ID": "001",
                "task": "Welche Antwort ist richtig?",
                "description": description,
                "标题": title,
                "文本": "Bitte beachten Sie die folgenden Regeln.",
                "考试类型": "Goethe B1",
                "Time": "10 Minuten",
                "是否真题": False,
            }]).to_excel(writer, sheet_name="meta", index=False)
            pd.DataFrame(rows).to_excel(writer, sheet_name="exercise", index=False)
        return path

    def test_imports_four_three_option_questions_with_teil5_scope(self):
        path = self.write_workbook()

        import_goethe_b1_reading_teil5(path)
        import_goethe_b1_reading_teil5(path)

        base = shared.ExerciseBase.objects.get(
            exam_type="GOETHE",
            level="B1",
            exercise_type=shared.ExerciseBase.ExerciseType.READING_UNDERSTANDING,
            external_id="teil5-001",
        )
        exercise = base.reading_understanding_exercise
        self.assertEqual(base.title, "Hausordnung")
        self.assertEqual(
            exercise.text_markdown,
            "Lesen Sie die Hausordnung.\n\nBitte beachten Sie die folgenden Regeln.",
        )
        self.assertEqual(exercise.questions.count(), 4)
        self.assertEqual(
            sum(question.answer_options.count() for question in exercise.questions.all()),
            12,
        )

    def test_allows_an_empty_description_without_adding_blank_lines(self):
        path = self.write_workbook(description="")

        parsed = parse_goethe_b1_reading_teil5(path)

        self.assertEqual(parsed["text_markdown"], "Bitte beachten Sie die folgenden Regeln.")

    def test_rejects_a_missing_title(self):
        path = self.write_workbook(title="")

        with self.assertRaisesRegex(shared.ImportErrorWithContext, "meta.标题"):
            parse_goethe_b1_reading_teil5(path)


class GoetheB1SpeakingTeil1ImporterTests(TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()

    def tearDown(self):
        self.temp_dir.cleanup()

    def write_workbook(self, *, meta_id="003", example_id="003", title="Eine Ausstellung planen"):
        path = Path(self.temp_dir.name) / "Ausstellung_Sprechen_Teil1_003.xlsx"
        with pd.ExcelWriter(path, engine="openpyxl") as writer:
            pd.DataFrame([{
                "ID": meta_id,
                "标题": title,
                "题目": "Planen Sie gemeinsam eine Ausstellung.<br>Entscheiden Sie zusammen.",
                "Tasks": "- Wo?<br>- Welche Medien?",
                "考试类型": "Goethe B1",
                "Dauer": "c.a. 3 Min.",
                "是否真题": False,
            }]).to_excel(writer, sheet_name="meta", index=False)
            pd.DataFrame([
                {
                    "exercise_id": example_id,
                    "Rolle": "TN1",
                    "example_text": "Wo machen wir die Ausstellung?",
                    "example_translate": "我们在哪里办展览？",
                },
                {
                    "exercise_id": example_id,
                    "Rolle": "TN2",
                    "example_text": "Wie wäre es mit einem Kursraum?",
                    "example_translate": "在教室里怎么样？",
                },
            ]).to_excel(writer, sheet_name="example", index=False)
        return path

    def test_imports_planning_content_as_goethe_teil1(self):
        path = self.write_workbook()

        import_goethe_b1_speaking_teil1(path)
        import_goethe_b1_speaking_teil1(path)

        base = shared.ExerciseBase.objects.get(
            exam_type="GOETHE",
            level="B1",
            exercise_type=shared.ExerciseBase.ExerciseType.SPEAKING_TEIL1,
            external_id="3",
        )
        exercise = base.speaking_teil_exercise
        self.assertEqual(exercise.content["format"], "goethe_b1_planning")
        self.assertEqual(exercise.content["topics"], ["Wo?", "Welche Medien?"])
        self.assertEqual(len(exercise.content["dialogue"]), 2)
        self.assertEqual(exercise.content["dialogue"][0]["translation_zh"], "我们在哪里办展览？")
        self.assertEqual(
            exercise.content["dialogue"][0]["audio_url"],
            "/resources/ExamPreparation/exam_preparation_audio/goethe_b1_speaking/teil1/B1_003_1.mp3",
        )

    def test_rejects_mismatched_example_id(self):
        path = self.write_workbook(example_id="002")

        with self.assertRaisesRegex(shared.ImportErrorWithContext, "example.exercise_id"):
            parse_goethe_b1_speaking_teil1(path)

    def test_rejects_empty_template(self):
        path = self.write_workbook(title="")

        with self.assertRaisesRegex(shared.ImportErrorWithContext, "meta.标题"):
            parse_goethe_b1_speaking_teil1(path)


class GoetheB1SpeakingTeil2ImporterTests(TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()

    def tearDown(self):
        self.temp_dir.cleanup()

    def write_workbook(self, *, slide_ids=None):
        slide_ids = slide_ids or [f"Folie_{number:02}" for number in range(1, 6)]
        slides = [{
            "ID": "027",
            "Folie_ID": slide_id,
            "Folie_Description": f"Beschreibung {index}",
            "Folie_content": f"<central><bold>Folie {index}</bold></central>",
        } for index, slide_id in enumerate(slide_ids, start=1)]
        examples = []
        for sequence, task in enumerate([*slide_ids, *(["Antwort/Frage"] * 5)], start=1):
            examples.append({
                "exercise_id": "027",
                "Rolle": "TN1" if sequence % 2 else "TN2",
                "task": task,
                "example_text": f"Beispiel {sequence}",
            })
        path = Path(self.temp_dir.name) / "Reisen_Sprechen_Teil2_027.xlsx"
        with pd.ExcelWriter(path, engine="openpyxl") as writer:
            pd.DataFrame([{
                "ID": "027",
                "标题": "Reisen",
                "题目": "Präsentieren Sie das Thema Reisen.",
                "tag": "Reise",
                "考试类型": "Goethe B1",
                "Dauer": "3–4 Minuten",
                "是否真题": False,
            }]).to_excel(writer, sheet_name="meta", index=False)
            pd.DataFrame(slides).to_excel(writer, sheet_name="Folien", index=False)
            pd.DataFrame(examples).to_excel(writer, sheet_name="example", index=False)
        return path

    def test_imports_five_slides_and_ten_audio_turns(self):
        path = self.write_workbook()

        import_goethe_b1_speaking_teil2(path)
        import_goethe_b1_speaking_teil2(path)

        base = shared.ExerciseBase.objects.get(
            exam_type="GOETHE",
            level="B1",
            exercise_type=shared.ExerciseBase.ExerciseType.SPEAKING_TEIL2,
            external_id="27",
        )
        exercise = base.speaking_teil_exercise
        self.assertEqual(exercise.task, "Präsentieren Sie das Thema Reisen.")
        self.assertEqual(exercise.content["format"], "goethe_b1_presentation")
        self.assertEqual(exercise.content["duration"], "3–4 Minuten")
        self.assertEqual(len(exercise.content["slides"]), 5)
        self.assertEqual(len(exercise.content["dialogue"]), 10)
        self.assertEqual(
            exercise.content["dialogue"][0]["audio_url"],
            "/resources/ExamPreparation/exam_preparation_audio/goethe_b1_speaking/teil2/B1_027_1.mp3",
        )

    def test_rejects_unordered_or_missing_slide_ids(self):
        path = self.write_workbook(
            slide_ids=["Folie_01", "Folie_03", "Folie_02", "Folie_04", "Folie_05"],
        )

        with self.assertRaisesRegex(shared.ImportErrorWithContext, "expected Folie_02"):
            parse_goethe_b1_speaking_teil2(path)
