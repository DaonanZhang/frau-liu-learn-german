from django.db import connection
from django.db.migrations.executor import MigrationExecutor
from django.test import TransactionTestCase


class GuideExamScopesMigrationTests(TransactionTestCase):
    migrate_from = ("exam_preparation", "0036_merge_20261118_1654")
    migrate_to = ("exam_preparation", "0037_exampreparationguide_exam_scopes")

    def setUp(self) -> None:
        super().setUp()
        executor = MigrationExecutor(connection)
        executor.migrate([self.migrate_from])
        old_apps = executor.loader.project_state([self.migrate_from]).apps
        Guide = old_apps.get_model("exam_preparation", "ExamPreparationGuide")
        Guide.objects.create(title="TELC B1 Lesen", body_markdown="Guide")
        Guide.objects.create(
            title="Prüfungstipps",
            body_markdown="Guide",
            badges=["TELC B2", "TELC C1 HS"],
        )
        Guide.objects.create(title="Goethe B1 Schreiben", body_markdown="Guide")
        Guide.objects.create(title="Allgemeine Lesetipps", body_markdown="Guide", badges=["Lesen"])

        executor = MigrationExecutor(connection)
        executor.migrate([self.migrate_to])
        self.apps = executor.loader.project_state([self.migrate_to]).apps

    def tearDown(self) -> None:
        MigrationExecutor(connection).migrate([self.migrate_to])
        super().tearDown()

    def test_existing_guide_visibility_is_backfilled_from_the_legacy_matching_rules(self) -> None:
        Guide = self.apps.get_model("exam_preparation", "ExamPreparationGuide")
        scopes_by_title = dict(Guide.objects.values_list("title", "exam_scopes"))

        self.assertEqual(scopes_by_title["TELC B1 Lesen"], ["TELC B1"])
        self.assertEqual(scopes_by_title["Prüfungstipps"], ["TELC B2", "TELC C1"])
        self.assertEqual(scopes_by_title["Goethe B1 Schreiben"], ["GOETHE B1"])
        self.assertEqual(scopes_by_title["Allgemeine Lesetipps"], [])
