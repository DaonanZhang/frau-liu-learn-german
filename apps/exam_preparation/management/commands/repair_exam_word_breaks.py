import re

from django.core.management.base import BaseCommand
from django.db import transaction

from apps.exam_preparation.models import (
    ListeningExercise,
    ReadingAdMatchingAd,
    ReadingTitleMatchingItem,
    ReadingUnderstandingExercise,
    SpeakingTeilExercise,
    WritingExampleText,
)


REPAIRS = (
    (ListeningExercise, "script", {
        "Präsen- tation": "Präsentation",
        "begrü- ßen": "begrüßen",
        "heu- tigen": "heutigen",
        "gele- sen": "gelesen",
        "deutsch- sprachigen": "deutschsprachigen",
        "wesent- liche": "wesentliche",
        "prag- matische": "pragmatische",
        "ein- nimmt": "einnimmt",
        "aus- schließlich": "ausschließlich",
        "wichti- ger": "wichtiger",
        "erschei- nen": "erscheinen",
        "milli- onenfach": "millionenfach",
        "anspre- chen": "ansprechen",
        "wissen- schaftlich": "wissenschaftlich",
        "aus- gerichtet": "ausgerichtet",
        "dop- pelsinnig": "doppelsinnig",
        "ent- scheiden": "entscheiden",
        "selbstbe- stimmtes": "selbstbestimmtes",
        "handlungsorientier- ten": "handlungsorientierten",
        "fakten- reichen": "faktenreichen",
    }),
    (ReadingTitleMatchingItem, "text", {"GSF- Forschungszentrum": "GSF-Forschungszentrum"}),
    (ReadingUnderstandingExercise, "text_markdown", {
        "abgeschlos- sene": "abgeschlossene",
        "Büro- Werkstatt": "Büro-Werkstatt",
    }),
    (ReadingAdMatchingAd, "ad_text_markdown", {
        "ARD- Ausstrahlungen": "ARD-Ausstrahlungen",
        "Gütenacht- Geschichte": "Gute-Nacht-Geschichte",
    }),
    (SpeakingTeilExercise, "content", {"Keynote- Sprechern": "Keynote-Sprechern"}),
    (WritingExampleText, "example_text", {"Open-Air- Konzerte": "Open-Air-Konzerte"}),
)


def repair_value(value, replace):
    if isinstance(value, str):
        return replace(value)
    if isinstance(value, list):
        return [repair_value(item, replace) for item in value]
    if isinstance(value, dict):
        return {key: repair_value(item, replace) for key, item in value.items()}
    return value


class Command(BaseCommand):
    help = "Repair confirmed line-break damage in exam content. Defaults to dry run."

    def add_arguments(self, parser):
        parser.add_argument("--apply", action="store_true")

    @transaction.atomic
    def handle(self, *args, **options):
        apply = options["apply"]
        rows = replacements = 0
        for model, field, rules in REPAIRS:
            pattern = re.compile(r"(?<!\w)(?:" + "|".join(re.escape(word) for word in rules) + r")(?!\w)")

            def replace(text, match_pattern=pattern, values=rules):
                nonlocal replacements
                updated, count = match_pattern.subn(lambda match: values[match.group()], text)
                replacements += count
                return updated

            queryset = model.objects.all()
            if apply:
                queryset = queryset.select_for_update()
            for pk, value in queryset.values_list("pk", field).iterator():
                updated = repair_value(value, replace)
                if updated != value:
                    rows += 1
                    if apply:
                        model.objects.filter(pk=pk).update(**{field: updated})
        mode = "Applied" if apply else "Dry run"
        self.stdout.write(f"{mode}: {replacements} repairs in {rows} rows.")
