from django.db import migrations, models


def replace_null_word_limits(apps, schema_editor):
    writing_exercise = apps.get_model("exam_preparation", "WritingExercise")
    writing_exercise.objects.filter(words_limit__isnull=True).update(words_limit="")


class Migration(migrations.Migration):
    dependencies = [
        ("exam_preparation", "0037_exampreparationguide_exam_scopes"),
    ]

    operations = [
        migrations.AlterField(
            model_name="writingexercise",
            name="words_limit",
            field=models.CharField(blank=True, default="", max_length=128, null=True, verbose_name="word limit"),
        ),
        migrations.RunPython(replace_null_word_limits, migrations.RunPython.noop),
        migrations.AlterField(
            model_name="writingexercise",
            name="words_limit",
            field=models.CharField(blank=True, default="", max_length=128, verbose_name="word limit"),
        ),
    ]
