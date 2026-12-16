import re

from django.db import migrations, models


LEGACY_SCOPE_PATTERNS = (
    ("TELC B1", r"\bTELC\s+B1\b"),
    ("TELC B2", r"\bTELC\s+B2\b"),
    ("TELC C1", r"\bTELC\s+C1\b"),
    ("GOETHE B1", r"\bGOETHE\s+B1\b"),
)


def backfill_exam_scopes(apps, schema_editor):
    Guide = apps.get_model("exam_preparation", "ExamPreparationGuide")
    for guide in Guide.objects.all().iterator():
        searchable_parts = [str(guide.title)]
        if isinstance(guide.badges, list):
            searchable_parts.extend(str(badge) for badge in guide.badges)
        searchable_text = " ".join(searchable_parts)
        guide.exam_scopes = [
            scope
            for scope, pattern in LEGACY_SCOPE_PATTERNS
            if re.search(pattern, searchable_text, re.IGNORECASE)
        ]
        guide.save(update_fields=["exam_scopes"])


class Migration(migrations.Migration):
    dependencies = [
        ("exam_preparation", "0036_merge_20261118_1654"),
    ]

    operations = [
        migrations.AddField(
            model_name="exampreparationguide",
            name="exam_scopes",
            field=models.JSONField(
                blank=True,
                default=list,
                help_text="List of exam scopes where this guide is visible.",
                verbose_name="exam scopes",
            ),
        ),
        migrations.RunPython(backfill_exam_scopes, migrations.RunPython.noop),
    ]
