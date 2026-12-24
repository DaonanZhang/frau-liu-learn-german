from django.core.management import call_command, get_commands
from django.test import TestCase

from apps.exam_preparation.models import ExerciseBase, ListeningExercise, SpeakingTeilExercise, WritingExampleText, WritingExercise


class ExamWordBreakRepairTests(TestCase):
    def test_repairs_the_internal_space_in_open_air_compounds(self):
        writing_base = ExerciseBase.objects.create(
            exam_type="TELC", level="B2", skill="WRITING",
            exercise_type="WRITING_PROMPT", external_id="1",
        )
        writing = WritingExercise.objects.create(exercise_base=writing_base)
        example = WritingExampleText.objects.create(
            writing_exercise=writing, example_text="Ich mag Open-Air- Konzerte und Open-Air-Kino.",
        )
        call_command("repair_exam_word_breaks", apply=True)
        example.refresh_from_db()
        self.assertEqual(example.example_text, "Ich mag Open-Air-Konzerte und Open-Air-Kino.")

    def test_repairs_confirmed_splits_without_joining_legitimate_hyphens(self):
        self.assertIn("repair_exam_word_breaks", get_commands())
        listening_base = ExerciseBase.objects.create(
            exam_type="TELC", level="B2", skill="LISTENING",
            exercise_type="LISTENING_TEIL2", external_id="1",
        )
        original = "Präsen- tation<br>begrü- ßen<br>im In- als auch im Ausland; Vor- als auch Nachteile."
        exercise = ListeningExercise.objects.create(exercise_base=listening_base, script=original)
        speaking_base = ExerciseBase.objects.create(
            exam_type="TELC", level="B2", skill="SPEAKING",
            exercise_type="SPEAKING_TEIL1", external_id="1",
        )
        speaking = SpeakingTeilExercise.objects.create(
            exercise_base=speaking_base, content={"dialogue": [{"text": "Mit den Keynote- Sprechern"}]},
        )

        call_command("repair_exam_word_breaks")
        exercise.refresh_from_db()
        self.assertEqual(exercise.script, original)
        for _ in range(2):
            call_command("repair_exam_word_breaks", apply=True)
        exercise.refresh_from_db()
        speaking.refresh_from_db()
        self.assertEqual(exercise.script, "Präsentation<br>begrüßen<br>im In- als auch im Ausland; Vor- als auch Nachteile.")
        self.assertEqual(speaking.content["dialogue"][0]["text"], "Mit den Keynote-Sprechern")
