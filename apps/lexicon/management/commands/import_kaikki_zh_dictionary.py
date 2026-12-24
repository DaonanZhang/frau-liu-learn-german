import gzip
import json
from pathlib import Path

from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from apps.lexicon.models import DictionaryEntry, DictionaryForm
from apps.lexicon.models.dictionary import normalize_dictionary_form


class Command(BaseCommand):
    help = "Import a cleaned Kaikki Chinese Wiktionary .jsonl.gz export."

    def add_arguments(self, parser):
        parser.add_argument("export", type=Path)

    @transaction.atomic
    def handle(self, *args, **options):
        path = options["export"]
        added_entries = added_forms = 0
        line_number = 0
        try:
            with gzip.open(path, "rt", encoding="utf-8") as data:
                for line_number, line in enumerate(data, 1):
                    row = json.loads(line)
                    entry_data = row["entry"]
                    headword = entry_data["headword"]
                    translation = entry_data["translation_zh"]
                    part_of_speech = entry_data["part_of_speech"]
                    normalized_headword = checked_normalized_form(headword, entry_data["normalized_headword"])
                    if (
                        entry_data["source"] != "kaikki_zh"
                        or not isinstance(translation, str) or not translation.strip()
                        or not isinstance(part_of_speech, str) or len(part_of_speech) > 16
                        or entry_data["importance"] is not None
                    ):
                        raise ValueError("Invalid Kaikki Chinese dictionary entry")
                    form_data = {}
                    for item in row["forms"]:
                        form, tag = item["form"], item["morphology_tag"]
                        normalized = checked_normalized_form(form, item["normalized_form"])
                        if not isinstance(tag, str) or len(tag) > 64:
                            raise ValueError("Invalid morphology tag")
                        form_data[(form, tag)] = normalized
                    if (headword, "") not in form_data:
                        raise ValueError("Missing headword lookup form")

                    entry, created = DictionaryEntry.objects.select_for_update().get_or_create(
                        source="kaikki_zh", headword=headword, translation_zh=translation,
                        defaults={"part_of_speech": part_of_speech, "normalized_headword": normalized_headword},
                    )
                    existing = set(entry.forms.values_list("form", "morphology_tag"))
                    forms = [
                        DictionaryForm(entry=entry, form=form, normalized_form=normalized, morphology_tag=tag)
                        for (form, tag), normalized in form_data.items() if (form, tag) not in existing
                    ]
                    DictionaryForm.objects.bulk_create(forms)
                    added_entries += created
                    added_forms += len(forms)
        except (OSError, EOFError, KeyError, TypeError, ValueError) as error:
            raise CommandError(f"{path}, line {line_number}: {error}") from error
        if not line_number:
            raise CommandError(f"{path}: empty dictionary export")
        self.stdout.write(f"Kaikki Chinese dictionary: {added_entries} new entries, {added_forms} new forms.")


def checked_normalized_form(value, normalized):
    if not isinstance(value, str) or not value.strip() or len(value) > 255:
        raise ValueError("Invalid dictionary form")
    expected = normalize_dictionary_form(value)
    if normalized != expected or len(expected) > 255:
        raise ValueError("Invalid normalized dictionary form")
    return expected
