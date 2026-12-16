from pathlib import Path
import sys
import tempfile

import pandas as pd
from django.test import TestCase


SCRIPTS_DIR = Path(__file__).resolve().parents[1]
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

import exam_preparation_importer as importer  # noqa: E402


class GoetheB1WritingImporterTests(TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()

    def tearDown(self):
        self.temp_dir.cleanup()

    def write_workbook(self, name, rows):
        path = Path(self.temp_dir.name) / name
        with pd.ExcelWriter(path, engine="openpyxl") as writer:
            pd.DataFrame(rows).to_excel(writer, sheet_name="meta", index=False)
        return path

    def teil1_rows(self, identifier):
        common = {
            "ID": identifier,
            "Title": f"Teil 1 {identifier}",
            "request": "Ihre Freundin schreibt Ihnen.",
            "考试类型": "Goethe",
            "等级": "B1",
            "是否真题": True,
            "time_limit": 20,
            "words_limit": "c.a. 80 Wörter",
            "task": "Antworten Sie.",
            "task_translate": "请回复。",
        }
        return [
            {**common, "Example_Text": f"Mustertext {identifier} A", "Example_translate": f"范文 {identifier} A"},
            {**common, "Example_Text": f"Mustertext {identifier} B", "Example_translate": f"范文 {identifier} B"},
        ]

    def test_teil1_010_and_011_each_create_one_exercise_with_two_examples(self):
        for identifier in ("010", "011"):
            workbook = self.write_workbook(
                f"B1_Goethe_Schreiben_Teil1_{identifier}.xlsx",
                self.teil1_rows(identifier),
            )
            self.assertEqual(importer.import_writing(workbook), 1)

        exercises = importer.WritingExercise.objects.filter(
            exercise_base__exam_type="GOETHE",
            exercise_base__level="B1",
            exercise_base__external_id__in=("teil1-010", "teil1-011"),
        ).order_by("exercise_base__external_id")
        self.assertEqual(exercises.count(), 2)
        self.assertEqual([exercise.example_texts.count() for exercise in exercises], [2, 2])
        self.assertEqual(
            list(exercises[0].example_texts.values_list("example_text", flat=True)),
            ["Mustertext 010 A", "Mustertext 010 B"],
        )

    def test_goethe_meta_rows_are_grouped_and_namespaced_by_writing_part(self):
        teil1 = self.write_workbook(
            "B1_Goethe_Schreiben_Teil1_001.xlsx",
            [
                {
                    "ID": "001",
                    "Title": "Besuch",
                    "request": "Ihre Freundin schreibt Ihnen.",
                    "考试类型": "Goethe",
                    "等级": "B1",
                    "是否真题": True,
                    "time_limit": 20,
                    "words_limit": "c.a. 80 Wörter",
                    "task": "Antworten Sie.",
                    "task_translate": "请回复。",
                    "Example_Text": "Liebe Anna, ...",
                    "Example_translate": "亲爱的安娜，……",
                },
                {
                    "ID": "001",
                    "Title": "Besuch",
                    "request": "Ihre Freundin schreibt Ihnen.",
                    "考试类型": "Goethe",
                    "等级": "B1",
                    "是否真题": True,
                    "time_limit": 20,
                    "words_limit": "c.a. 80 Wörter",
                    "task": "Antworten Sie.",
                    "task_translate": "请回复。",
                    "Example_Text": "Viele Grüße, ...",
                    "Example_translate": "致以问候，……",
                },
            ],
        )
        teil2 = self.write_workbook(
            "B1_Goethe_Schreiben_Teil2_001.xlsx",
            [{
                "ID": "001",
                "Title": "Gästebuch",
                "request": "Sie waren zu Gast.",
                "考试类型": "Goethe",
                "等级": "B1",
                "是否真题": True,
                "time_limit": 20,
                "words_limit": "c.a. 80 Wörter",
                "task": "Schreiben Sie einen Eintrag.",
                "task_translate": "请写留言。",
                "Example_Text": "Das Essen war lecker.",
                "Example_translate": "饭菜很好吃。",
            }],
        )

        self.assertEqual(importer.import_writing(teil1), 1)
        self.assertEqual(importer.import_writing(teil2), 1)

        teil1_base = importer.ExerciseBase.objects.get(exam_type="GOETHE", level="B1", external_id="teil1-001")
        teil1_exercise = importer.WritingExercise.objects.get(exercise_base=teil1_base)
        self.assertEqual(teil1_exercise.words_limit, "c.a. 80 Wörter")
        self.assertEqual(teil1_exercise.content["writing_part"], 1)
        self.assertEqual(teil1_exercise.content["task_translation_zh"], "请回复。")
        self.assertEqual(teil1_exercise.example_texts.count(), 2)
        self.assertEqual(
            list(teil1_exercise.example_texts.order_by("sort_order").values_list("translation_zh", flat=True)),
            ["亲爱的安娜，……", "致以问候，……"],
        )

        teil2_base = importer.ExerciseBase.objects.get(exam_type="GOETHE", level="B1", external_id="teil2-001")
        self.assertEqual(teil2_base.title, "Gästebuch")

