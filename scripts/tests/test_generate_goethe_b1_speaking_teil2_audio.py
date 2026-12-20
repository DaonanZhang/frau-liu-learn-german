from pathlib import Path
import sys
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch

from openpyxl import Workbook


SCRIPTS_DIR = Path(__file__).resolve().parents[1]
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

import generate_goethe_b1_speaking_teil2_audio as generator


def build_workbook(path: Path, identifier: str) -> None:
    workbook = Workbook()
    meta = workbook.active
    meta.title = "meta"
    meta.append(["ID", "标题"])
    meta.append([identifier, f"Thema {identifier}"])
    slides = workbook.create_sheet("Folien")
    slides.append(["ID", "Folie_ID", "Folie_Description", "Folie_content"])
    for number in range(1, 6):
        slides.append([identifier, f"Folie_{number:02}", "Beschreibung", "Inhalt"])
    example = workbook.create_sheet("example")
    example.append(["exercise_id", "Rolle", "task", "example_text"])
    for number in range(1, 6):
        example.append([identifier, "TN1", f"Folie_{number:02}", f"Text {number}"])
    for number, role in enumerate(["Prüfer/in", "TN2", "TN1", "Prüfer/in", "TN1"], start=6):
        example.append([identifier, role, "Antwort/Frage", f"Text {number}"])
    workbook.save(path)


class GoetheB1SpeakingTeil2AudioTests(TestCase):
    def test_parse_workbook_accepts_expected_structure(self):
        with TemporaryDirectory() as directory:
            path = Path(directory) / "Thema_Sprechen_Teil2_027.xlsx"
            build_workbook(path, "027")
            parsed = generator.parse_workbook(path)
        self.assertEqual(parsed["external_id"], "027")
        self.assertEqual(len(parsed["turns"]), 10)

    def test_parse_workbook_rejects_mismatched_example_id(self):
        with TemporaryDirectory() as directory:
            path = Path(directory) / "Thema_Sprechen_Teil2_027.xlsx"
            build_workbook(path, "022")
            with self.assertRaisesRegex(generator.WorkbookValidationError, "do not match"):
                generator.parse_workbook(path)

    def test_generate_audio_uses_goethe_b1_teil2_scope(self):
        batch = [{
            "external_id": "027",
            "turns": [{"sequence": 1, "role": "TN1", "text": "Guten Tag"}],
        }]
        with (
            patch.object(generator, "speaking_turn_audio_path") as audio_path,
            patch.object(generator, "ensure_speaking_turn_audio") as ensure,
        ):
            audio_path.return_value.is_file.return_value = False
            generator.generate_audio(batch, apply=True)
        ensure.assert_called_once_with(
            exercise_type="SPEAKING_TEIL2",
            exam_type="GOETHE",
            level="B1",
            external_id="027",
            sequence=1,
            text="Guten Tag",
            voice=generator.DEFAULT_VOICE,
            overwrite=False,
        )
