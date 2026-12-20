from __future__ import annotations

import hashlib
import json
import re
import uuid

from django_filters.rest_framework import DjangoFilterBackend
from django.db import transaction
from django.db.models import BooleanField, Case, Count, Exists, F, OuterRef, Q, Subquery, Value, When
from django.utils import timezone
from django.shortcuts import get_object_or_404
from rest_framework.filters import OrderingFilter, SearchFilter
from rest_framework.exceptions import NotFound, PermissionDenied, ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.pagination import PageNumberPagination
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework import status
from rest_framework.decorators import action
from rest_framework.viewsets import ModelViewSet, ReadOnlyModelViewSet, ViewSet

from apps.accounts.permissions import (
    HasValidEntitlement,
    IsAdminOrReadOnly,
)
from apps.exam_preparation.access import get_parent_exercise, user_can_access_exercise
from apps.exam_preparation.mock_exam.registry import (
    get_mock_exam_rules,
    is_mock_exam_family_supported,
)
from apps.exam_preparation.scope import ExamScope
from apps.exam_preparation.speaking_audio import get_speaking_turn_audio_url

from apps.exam_preparation.models import (
    ClozeChoiceBlank,
    ClozeChoiceExercise,
    ClozeChoiceOption,
    ClozeMatchingBlankAnswer,
    ClozeMatchingExercise,
    ClozeMatchingOption,
    ExerciseBase,
    ExamVocabularyCard,
    ExamPreparationGuide,
    ExamPreparationGuideLike,
    ListeningAnswerOption,
    ListeningExercise,
    ListeningQuestion,
    MockExamPaper,
    MockExamShare,
    ReadingAdMatchingAd,
    ReadingAdMatchingExercise,
    ReadingAdMatchingItem,
    ReadingTitleMatchingExercise,
    ReadingTitleMatchingItem,
    ReadingTitleMatchingOption,
    ReadingUnderstandingAnswerOption,
    ReadingUnderstandingExercise,
    ReadingUnderstandingQuestion,
    SavedMockExam,
    SpeakingTeilExercise,
    UserClozeChoiceBlankState,
    UserClozeMatchingBlankState,
    UserExerciseFavorite,
    UserExamVocabularyFavorite,
    UserListeningQuestionState,
    UserReadingAdMatchingItemState,
    UserReadingTitleMatchingItemState,
    UserReadingUnderstandingQuestionState,
    UserWritingExampleTextState,
    UserWritingExerciseState,
    UserSpeakingTurnState,
    WritingExampleText,
    WritingExercise,
)
from apps.exam_preparation.serializers import (
    ClozeChoiceBlankSerializer,
    ClozeChoiceExerciseDetailSerializer,
    ClozeChoiceExerciseSerializer,
    ClozeChoiceOptionSerializer,
    ClozeMatchingBlankAnswerSerializer,
    ClozeMatchingExerciseDetailSerializer,
    ClozeMatchingExerciseSerializer,
    ClozeMatchingOptionSerializer,
    ExerciseBaseSerializer,
    ExamVocabularyCardSerializer,
    ExamPreparationGuideSerializer,
    ListeningAnswerOptionSerializer,
    ListeningExerciseDetailSerializer,
    ListeningExerciseSerializer,
    ListeningQuestionSerializer,
    ReadingAdMatchingAdSerializer,
    ReadingAdMatchingExerciseDetailSerializer,
    ReadingAdMatchingExerciseSerializer,
    ReadingAdMatchingItemSerializer,
    ReadingTitleMatchingExerciseDetailSerializer,
    ReadingTitleMatchingExerciseSerializer,
    ReadingTitleMatchingItemSerializer,
    ReadingTitleMatchingOptionSerializer,
    ReadingUnderstandingExerciseDetailSerializer,
    ReadingUnderstandingAnswerOptionSerializer,
    ReadingUnderstandingExerciseSerializer,
    ReadingUnderstandingQuestionSerializer,
    SpeakingTeilExerciseSerializer,
    UserClozeChoiceBlankStateSerializer,
    UserClozeMatchingBlankStateSerializer,
    UserExerciseFavoriteSerializer,
    UserListeningQuestionStateSerializer,
    UserReadingAdMatchingItemStateSerializer,
    UserReadingTitleMatchingItemStateSerializer,
    UserReadingUnderstandingQuestionStateSerializer,
    UserWritingExampleTextStateSerializer,
    UserWritingExerciseStateSerializer,
    UserSpeakingTurnStateSerializer,
    WritingExampleTextSerializer,
    WritingExerciseDetailSerializer,
    WritingExerciseSerializer,
)


class ExamPreparationStatisticsAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        def blank_statistics():
            return {
                "exercise_count": 0,
                "module_count": 0,
                "guide_count": 0,
                "skills": {
                    skill: {"exercise_count": 0, "type_count": 0}
                    for skill, _ in ExerciseBase.Skill.choices
                },
                "types": {exercise_type: 0 for exercise_type, _ in ExerciseBase.ExerciseType.choices},
            }

        levels = {level: blank_statistics() for level in ("B1", "B2", "C1")}

        exercise_queryset = ExerciseBase.objects.filter(
            exam_type="TELC",
            level__in=levels,
        )
        skill_keys = {skill for skill, _ in ExerciseBase.Skill.choices}
        type_keys = {exercise_type for exercise_type, _ in ExerciseBase.ExerciseType.choices}
        skills_with_data = {level: set() for level in levels}
        rows = exercise_queryset.values("level", "skill", "exercise_type").annotate(count=Count("id"))
        for row in rows:
            level_stats = levels[row["level"]]
            skill = row["skill"]
            exercise_type = row["exercise_type"]
            count = row["count"]

            level_stats["exercise_count"] += count
            if skill in skill_keys:
                level_stats["skills"][skill]["exercise_count"] += count
                skills_with_data[row["level"]].add(skill)
                if exercise_type in type_keys:
                    level_stats["skills"][skill]["type_count"] += 1
            if exercise_type in type_keys:
                level_stats["types"][exercise_type] += count

        guide_scopes = ExamPreparationGuide.objects.filter(is_published=True).values_list(
            "exam_scopes",
            flat=True,
        )
        for scopes in guide_scopes:
            for level in levels:
                if isinstance(scopes, list) and f"TELC {level}" in scopes:
                    levels[level]["guide_count"] += 1

        for level, skills in skills_with_data.items():
            levels[level]["module_count"] = len(skills) + int(levels[level]["guide_count"] > 0)

        goethe_b1 = blank_statistics()
        goethe_queryset = ExerciseBase.objects.filter(
            exam_type="GOETHE",
            level="B1",
            skill__in=(
                ExerciseBase.Skill.READING,
                ExerciseBase.Skill.WRITING,
                ExerciseBase.Skill.SPEAKING,
            ),
        ).exclude(
            skill=ExerciseBase.Skill.SPEAKING,
            exercise_type=ExerciseBase.ExerciseType.SPEAKING_TEIL1,
        )
        goethe_rows = goethe_queryset.values("skill", "exercise_type").annotate(count=Count("id"))
        for row in goethe_rows:
            skill = row["skill"]
            exercise_type = row["exercise_type"]
            count = row["count"]
            goethe_b1["exercise_count"] += count
            goethe_b1["skills"][skill]["exercise_count"] += count
            if exercise_type in type_keys:
                goethe_b1["types"][exercise_type] += count

        for skill in (ExerciseBase.Skill.READING,):
            goethe_b1["skills"][skill]["type_count"] = goethe_queryset.filter(
                skill=skill,
            ).values("exercise_type").distinct().count()

        goethe_teil1_alias_count = ExerciseBase.objects.filter(
            exam_type="TELC",
            level="B1",
            skill=ExerciseBase.Skill.SPEAKING,
            exercise_type=ExerciseBase.ExerciseType.SPEAKING_TEIL3,
        ).count()
        goethe_b1["exercise_count"] += goethe_teil1_alias_count
        goethe_b1["skills"][ExerciseBase.Skill.SPEAKING]["exercise_count"] += goethe_teil1_alias_count
        goethe_b1["types"][ExerciseBase.ExerciseType.SPEAKING_TEIL1] = goethe_teil1_alias_count
        goethe_b1["skills"][ExerciseBase.Skill.SPEAKING]["type_count"] = sum(
            int(goethe_b1["types"][exercise_type] > 0)
            for exercise_type in (
                ExerciseBase.ExerciseType.SPEAKING_TEIL1,
                ExerciseBase.ExerciseType.SPEAKING_TEIL2,
            )
        )

        for teil in ("teil1-", "teil5-"):
            key = f"GOETHE_READING_{teil.rstrip('-').upper()}"
            count = goethe_queryset.filter(
                skill=ExerciseBase.Skill.READING,
                external_id__startswith=teil,
            ).count()
            goethe_b1["types"][key] = count
        goethe_b1["skills"][ExerciseBase.Skill.READING]["type_count"] = sum(
            int(goethe_b1["types"][key] > 0)
            for key in ("GOETHE_READING_TEIL1", "GOETHE_READING_TEIL5")
        )

        goethe_writing_part_count = WritingExercise.objects.filter(
            exercise_base__exam_type="GOETHE",
            exercise_base__level="B1",
        ).exclude(
            content__writing_part__isnull=True,
        ).values("content__writing_part").distinct().count()
        goethe_b1["skills"][ExerciseBase.Skill.WRITING]["type_count"] = goethe_writing_part_count

        for scopes in guide_scopes:
            if isinstance(scopes, list) and "GOETHE B1" in scopes:
                goethe_b1["guide_count"] += 1

        # Tips are editorial content and are not counted as an exercise module.
        # These three Goethe B1 exercise modules are product-open even before a
        # newly deployed database receives its first workbook batch.
        goethe_b1["module_count"] = 3

        return Response({
            "levels": levels,
            "exam_types": {"GOETHE": {"B1": goethe_b1}},
        })


class BaseExamPreparationViewSet(ModelViewSet):
    permission_classes = [
        IsAuthenticated,
        HasValidEntitlement,
        IsAdminOrReadOnly,
    ]
    required_module_key = "exam_preparation"
    filter_backends = [DjangoFilterBackend, OrderingFilter, SearchFilter]
    ordering = ["id"]
    trial_access_enabled = False

    completion_part_relations = {
        ListeningExercise: "questions",
        ReadingTitleMatchingExercise: "items",
        ReadingUnderstandingExercise: "questions",
        ReadingAdMatchingExercise: "items",
        ClozeChoiceExercise: "blanks",
        ClozeMatchingExercise: "blank_answers",
    }

    def get_queryset(self):
        queryset = super().get_queryset()
        if self.action == "list":
            user = self.request.user
            if queryset.model is WritingExercise:
                queryset = queryset.annotate(is_completed=Exists(
                    UserWritingExerciseState.objects.filter(
                        user=user,
                        exercise_id=OuterRef("pk"),
                        answer_payload__is_checked=True,
                    )
                ))
            elif queryset.model is SpeakingTeilExercise:
                queryset = queryset.annotate(is_completed=Exists(
                    UserSpeakingTurnState.objects.filter(
                        user=user,
                        exercise_id=OuterRef("pk"),
                        answer_payload__is_checked=True,
                    )
                ))
            elif part_relation := self.completion_part_relations.get(queryset.model):
                queryset = queryset.annotate(
                    completion_part_count=Count(part_relation, distinct=True),
                    completed_part_count=Count(
                        part_relation,
                        filter=Q(**{
                            f"{part_relation}__user_states__user": user,
                            f"{part_relation}__user_states__is_correct__isnull": False,
                        }),
                        distinct=True,
                    ),
                ).annotate(is_completed=Case(
                    When(
                        completion_part_count__gt=0,
                        completed_part_count=F("completion_part_count"),
                        then=Value(True),
                    ),
                    default=Value(False),
                    output_field=BooleanField(),
                ))
        if not self.trial_access_enabled or self.action not in {"list", "retrieve"}:
            return queryset
        if self.action == "retrieve" and not (
            {"exam_type", "level"} & set(self.request.query_params)
        ):
            return queryset
        try:
            scope = ExamScope.from_values(
                **(
                    {"exam_type": self.request.query_params["exam_type"]}
                    if "exam_type" in self.request.query_params else {}
                ),
                **(
                    {"level": self.request.query_params["level"]}
                    if "level" in self.request.query_params else {}
                ),
            )
        except ValueError as exc:
            raise ValidationError({"scope": str(exc)}) from exc
        if queryset.model is ExerciseBase:
            return queryset.filter(exam_type=scope.exam_type, level=scope.level)
        return queryset.filter(exercise_base__exam_type=scope.exam_type, exercise_base__level=scope.level)

    def get_permissions(self):
        if self.trial_access_enabled and self.action in {"list", "retrieve"}:
            return [
                IsAuthenticated(),
                IsAdminOrReadOnly(),
            ]
        return super().get_permissions()

    def retrieve(self, request, *args, **kwargs):
        instance = self.get_object()
        if self.trial_access_enabled and not user_can_access_exercise(request.user, instance):
            raise PermissionDenied(
                {
                    "message": "购买备考季后可解锁该题目。",
                    "code": "exam_preparation_purchase_required",
                }
            )
        serializer = self.get_serializer(instance)
        return Response(serializer.data)


class ExamPreparationGuideViewSet(ReadOnlyModelViewSet):
    permission_classes = [IsAuthenticated]
    queryset = ExamPreparationGuide.objects.filter(is_published=True)
    serializer_class = ExamPreparationGuideSerializer
    filterset_fields = ["is_published"]
    search_fields = ["title", "summary", "body_markdown"]
    ordering_fields = ["id", "published_at", "view_count", "like_count", "created_at"]
    ordering = ["-published_at", "-id"]

    def retrieve(self, request, *args, **kwargs):
        guide = self.get_object()
        ExamPreparationGuide.objects.filter(pk=guide.pk).update(view_count=F("view_count") + 1)
        guide.refresh_from_db()
        return Response(self.get_serializer(guide).data)

    @action(detail=True, methods=["post", "delete"], url_path="like")
    def like(self, request, pk=None):
        with transaction.atomic():
            guide = ExamPreparationGuide.objects.select_for_update().get(pk=pk, is_published=True)
            if request.method == "POST":
                _, created = ExamPreparationGuideLike.objects.get_or_create(guide=guide, user=request.user)
                if created:
                    guide.like_count += 1
                    guide.save(update_fields=["like_count", "updated_at"])
            else:
                deleted, _ = ExamPreparationGuideLike.objects.filter(guide=guide, user=request.user).delete()
                if deleted:
                    guide.like_count = max(0, guide.like_count - 1)
                    guide.save(update_fields=["like_count", "updated_at"])
        return Response(self.get_serializer(guide).data)


class BaseUserExerciseStateViewSet(BaseExamPreparationViewSet):
    permission_classes = [IsAuthenticated]
    state_lookup_field = ""
    state_lookup_fields = ()
    ordering = ["-updated_at", "id"]

    def get_queryset(self):
        return super().get_queryset().filter(user=self.request.user)

    def _apply_answer_timestamp(self, validated_data):
        answer_keys = {"answer_payload", "is_correct"}
        if "last_answered_at" in validated_data:
            return validated_data
        if any(key in validated_data for key in answer_keys):
            validated_data["last_answered_at"] = timezone.now()
        return validated_data

    def _ensure_target_access(self, target_object):
        exercise = get_parent_exercise(target_object)
        if exercise is None or not user_can_access_exercise(self.request.user, exercise):
            raise PermissionDenied(
                {
                    "message": "购买备考季后可解锁该题目。",
                    "code": "exam_preparation_purchase_required",
                }
            )

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        validated_data = self._apply_answer_timestamp(dict(serializer.validated_data))
        lookup_fields = self.state_lookup_fields or (self.state_lookup_field,)
        target_object = validated_data[lookup_fields[0]]
        self._ensure_target_access(target_object)
        defaults = {
            key: value
            for key, value in validated_data.items()
            if key not in lookup_fields
        }
        instance, created = self.get_queryset().update_or_create(
            user=request.user,
            **{field: validated_data[field] for field in lookup_fields},
            defaults=defaults,
        )
        output_serializer = self.get_serializer(instance)
        return Response(
            output_serializer.data,
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )

    def perform_update(self, serializer):
        validated_data = self._apply_answer_timestamp(dict(serializer.validated_data))
        lookup_field = self.state_lookup_field
        target_object = validated_data.get(
            lookup_field,
            getattr(serializer.instance, lookup_field),
        )
        self._ensure_target_access(target_object)
        serializer.save(**validated_data)


def _mock_exam_definitions(*, exam_type, level):
    rules = get_mock_exam_rules(exam_type, level)
    return rules.definitions(exam_type=exam_type, level=level) if rules else ()


def _mock_exam_payload(request, selection=None, *, exam_type, level, show_listening_scripts=False):
    rules = get_mock_exam_rules(exam_type, level)
    if rules is None:
        return None, None, []
    return rules.build_payload(
        request,
        selection,
        exam_type=exam_type,
        level=level,
        show_listening_scripts=show_listening_scripts,
    )


def _mock_exam_scope(data):
    try:
        scope = ExamScope.from_values(
            **({"exam_type": data["exam_type"]} if "exam_type" in data else {}),
            **({"level": data["level"]} if "level" in data else {}),
        )
    except ValueError:
        return None
    return scope.exam_type, scope.level


def _optional_scope_filters(query_params):
    values = {}
    if "exam_type" in query_params:
        try:
            values["exam_type"] = ExamScope.from_values(query_params.get("exam_type"), "B1").exam_type
        except ValueError as exc:
            raise ValidationError({"exam_type": str(exc)}) from exc
    if "level" in query_params:
        try:
            values["level"] = ExamScope.from_values("TELC", query_params.get("level")).level
        except ValueError as exc:
            raise ValidationError({"level": str(exc)}) from exc
    return values


def _new_mock_exam_progress(*, exam_type, level):
    rules = get_mock_exam_rules(exam_type, level)
    return rules.new_progress() if rules else {}


def _calculate_mock_exam_result(instance):
    rules = get_mock_exam_rules(instance.paper.exam_type, instance.paper.level)
    return rules.scoring.calculate_result(instance)


def _apply_mock_exam_result(instance):
    rules = get_mock_exam_rules(instance.paper.exam_type, instance.paper.level)
    return rules.scoring.apply_result(instance)


def _unsupported_mock_exam_response(exam_type):
    message = (
        "该考试类型或等级暂不支持模拟考试。"
        if is_mock_exam_family_supported(exam_type)
        else "该考试类型暂不支持模拟考试。"
    )
    return Response({"message": message}, status=status.HTTP_400_BAD_REQUEST)


def _create_mock_exam_paper(*, user, exam_type, level, selection, creation_method=MockExamPaper.CreationMethod.RANDOM):
    return MockExamPaper.objects.create(
        created_by=user,
        exam_type=exam_type,
        level=level,
        exercise_selection=selection,
        creation_method=creation_method,
    )


def _b2_writing_pair(selection, *, exam_type, level):
    writing = selection.get("writing") if isinstance(selection, dict) else None
    return (
        str(exam_type).upper() == "TELC"
        and str(level).upper() == ExerciseBase.Level.B2
        and isinstance(writing, list)
        and len(writing) == 2
        and all(isinstance(item, int) and not isinstance(item, bool) for item in writing)
        and writing[0] != writing[1]
    )


def _validate_b2_writing_choice(progress, selection, *, exam_type, level, require_choice=False):
    if not _b2_writing_pair(selection, exam_type=exam_type, level=level):
        return None
    choice = progress.get("writing_choice_id")
    if choice is None:
        if require_choice and progress.get("early_submitted") is not True:
            return "请选择一道写作题。"
        return None
    if not isinstance(choice, int) or isinstance(choice, bool) or choice not in selection["writing"]:
        return "写作题选择无效。"
    return None


class SavedMockExamPagination(PageNumberPagination):
    page_size = 10
    page_size_query_param = "page_size"
    max_page_size = 50


class MockExamViewSet(ViewSet):
    """Build one paid-access written mock exam from the current question bank."""

    permission_classes = [
        IsAuthenticated,
        HasValidEntitlement,
    ]
    required_module_key = "exam_preparation"

    def create(self, request):
        request_id = str(request.data.get("request_id", "")).strip()
        if request_id and (len(request_id) > 128 or not re.fullmatch(r"[A-Za-z0-9._:-]+", request_id)):
            return Response({"message": "组卷请求标识无效。"}, status=status.HTTP_400_BAD_REQUEST)
        scope = _mock_exam_scope(request.data)
        if scope is None:
            return Response({"message": "考试类型或等级无效。"}, status=status.HTTP_400_BAD_REQUEST)
        exam_type, level = scope
        if get_mock_exam_rules(exam_type, level) is None:
            return _unsupported_mock_exam_response(exam_type)
        payload, selection, missing_parts = _mock_exam_payload(request, exam_type=exam_type, level=level)
        if missing_parts:
            return Response(
                {
                    "message": "题库尚不足以生成完整的模拟考试。",
                    "missing_parts": missing_parts,
                },
                status=status.HTTP_409_CONFLICT,
            )

        progress = _new_mock_exam_progress(exam_type=exam_type, level=level)
        fingerprint = (
            hashlib.sha256(
                f"mock-create:{exam_type}:{level}:{request_id}".encode("utf-8")
            ).hexdigest()
            if request_id
            else uuid.uuid4().hex
        )
        attempt = SavedMockExam.objects.select_related("paper").filter(
            user=request.user,
            fingerprint=fingerprint,
        ).first()
        reused_attempt = attempt is not None
        if attempt is None:
            paper = _create_mock_exam_paper(
                user=request.user,
                exam_type=exam_type,
                level=level,
                selection=selection,
            )
            attempt, created = SavedMockExam.objects.get_or_create(
                user=request.user,
                fingerprint=fingerprint,
                defaults={
                    "paper": paper,
                    "exam_type": exam_type,
                    "level": level,
                    "exercise_selection": selection,
                    "progress": progress,
                },
            )
            if not created:
                paper.delete()
                attempt = SavedMockExam.objects.select_related("paper").get(pk=attempt.pk)
                reused_attempt = True
        if reused_attempt:
            payload, selection, missing_parts = _mock_exam_payload(
                request,
                attempt.paper.exercise_selection,
                exam_type=attempt.paper.exam_type,
                level=attempt.paper.level,
            )
            if missing_parts:
                return Response(
                    {"message": "考试记录中的部分题目已不存在。", "missing_parts": missing_parts},
                    status=status.HTTP_409_CONFLICT,
                )
            progress = attempt.progress
        payload["selection"] = selection
        payload["attempt_id"] = attempt.pk
        payload["paper_code"] = attempt.paper.code
        payload["progress"] = progress
        return Response(payload, status=status.HTTP_201_CREATED)


class SavedMockExamViewSet(ViewSet):
    permission_classes = [IsAuthenticated, HasValidEntitlement]
    required_module_key = "exam_preparation"

    @staticmethod
    def _summary(instance):
        rules = get_mock_exam_rules(instance.paper.exam_type, instance.paper.level)
        writing_assessment = instance.writing_assessment or (
            rules.scoring.legacy_writing_assessment(instance.writing_grade) if rules else {}
        )
        result = None
        if instance.is_completed:
            if instance.total_score is None and rules:
                result = _calculate_mock_exam_result(instance)
            elif instance.total_score is not None:
                result = {
                    "score_breakdown": instance.score_breakdown,
                    "total_score": instance.total_score,
                    "score_percentage": instance.score_percentage,
                    "is_passed": instance.is_passed,
                }
        return {
            "id": instance.pk,
            "paper_code": instance.paper.code,
            "exam_type": instance.paper.exam_type,
            "level": instance.paper.level,
            "exercise_selection": instance.paper.exercise_selection,
            "answers": instance.answers,
            "writing_text": instance.writing_text,
            "writing_grade": instance.writing_grade,
            "writing_assessment": writing_assessment,
            "writing_score": (
                rules.scoring.writing_assessment_score(writing_assessment)
                if rules else (instance.score_breakdown or {}).get("writing_score", 0)
            ),
            "score_breakdown": result["score_breakdown"] if result else None,
            "total_score": float(result["total_score"]) if result else None,
            "score_percentage": float(result["score_percentage"]) if result else None,
            "is_passed": result["is_passed"] if result else None,
            "is_completed": instance.is_completed,
            "is_favorite": instance.is_favorite,
            "progress": instance.progress,
            "created_at": instance.created_at,
            "updated_at": instance.updated_at,
        }

    def list(self, request):
        queryset = SavedMockExam.objects.select_related("paper").filter(user=request.user)
        scope = request.query_params.get("scope", "favorites")
        if scope == "favorites":
            queryset = queryset.filter(is_favorite=True)
        elif scope == "active":
            queryset = queryset.filter(is_completed=False)
        elif scope == "history":
            pass
        elif scope != "all":
            return Response({"message": "记录类型无效。"}, status=status.HTTP_400_BAD_REQUEST)
        filters = _optional_scope_filters(request.query_params)
        if "exam_type" in filters:
            queryset = queryset.filter(paper__exam_type=filters["exam_type"])
        if "level" in filters:
            queryset = queryset.filter(paper__level=filters["level"])
        paginator = SavedMockExamPagination()
        page = paginator.paginate_queryset(queryset, request, view=self)
        return paginator.get_paginated_response([self._summary(item) for item in page])

    def retrieve(self, request, pk=None):
        instance = get_object_or_404(SavedMockExam.objects.select_related("paper"), pk=pk, user=request.user)
        payload, _, missing_parts = _mock_exam_payload(
            request,
            instance.paper.exercise_selection,
            exam_type=instance.paper.exam_type,
            level=instance.paper.level,
            show_listening_scripts=instance.is_completed,
        )
        if missing_parts:
            return Response(
                {"message": "收藏卷中的部分题目已不存在。", "missing_parts": missing_parts},
                status=status.HTTP_409_CONFLICT,
            )
        payload["selection"] = instance.paper.exercise_selection
        payload["paper_code"] = instance.paper.code
        return Response({**self._summary(instance), "exam": payload})

    def create(self, request):
        selection = request.data.get("exercise_selection")
        scope = _mock_exam_scope(request.data)
        if scope is None:
            return Response({"message": "考试类型或等级无效。"}, status=status.HTTP_400_BAD_REQUEST)
        exam_type, level = scope
        rules = get_mock_exam_rules(exam_type, level)
        if rules is None:
            return _unsupported_mock_exam_response(exam_type)
        expected_keys = {item[0] for item in _mock_exam_definitions(exam_type=exam_type, level=level)}
        allow_reading_variant = str(exam_type).upper() == "TELC" and str(level).upper() == ExerciseBase.Level.C1
        allowed_keys = expected_keys | ({"reading_ad_matching_variant"} if allow_reading_variant else set())
        if not isinstance(selection, dict) or not expected_keys.issubset(selection) or set(selection) - allowed_keys:
            return Response({"message": "试卷题目 ID 不完整。"}, status=status.HTTP_400_BAD_REQUEST)
        if "reading_ad_matching_variant" in selection:
            variant = selection["reading_ad_matching_variant"]
            if not allow_reading_variant or not isinstance(variant, int) or isinstance(variant, bool) or not 0 <= variant <= 6:
                return Response({"message": "备用题方案无效。"}, status=status.HTTP_400_BAD_REQUEST)
        try:
            normalized_selection = {}
            for key in sorted(expected_keys):
                value = selection[key]
                if key == "writing" and str(level).upper() in {ExerciseBase.Level.B2, ExerciseBase.Level.C1}:
                    if (
                        not isinstance(value, list)
                        or len(value) != 2
                        or any(not isinstance(item, int) or isinstance(item, bool) for item in value)
                        or value[0] == value[1]
                    ):
                        return Response({"message": "写作题必须选择两个不同题目。"}, status=status.HTTP_400_BAD_REQUEST)
                    normalized_selection[key] = list(value)
                else:
                    normalized_selection[key] = int(value)
            if "reading_ad_matching_variant" in selection:
                normalized_selection["reading_ad_matching_variant"] = selection["reading_ad_matching_variant"]
            selection = normalized_selection
        except (TypeError, ValueError):
            return Response({"message": "试卷题目 ID 无效。"}, status=status.HTTP_400_BAD_REQUEST)
        _, _, missing_parts = _mock_exam_payload(
            request,
            selection,
            exam_type=exam_type,
            level=level,
        )
        if missing_parts:
            return Response(
                {"message": "试卷题目 ID 无效。", "missing_parts": missing_parts},
                status=status.HTTP_400_BAD_REQUEST,
            )
        answers = request.data.get("answers", {})
        if not isinstance(answers, dict):
            return Response({"message": "答案格式无效。"}, status=status.HTTP_400_BAD_REQUEST)
        writing_grade = str(request.data.get("writing_grade", ""))
        if writing_grade and writing_grade not in {"A", "B", "C", "D"}:
            return Response({"message": "写作等级无效。"}, status=status.HTTP_400_BAD_REQUEST)
        assessment_value = request.data.get("writing_assessment")
        if assessment_value is None:
            writing_assessment = rules.scoring.legacy_writing_assessment(writing_grade)
        else:
            writing_assessment = rules.scoring.normalize_writing_assessment(assessment_value)
            if writing_assessment is None:
                return Response({"message": "写作自评格式无效。"}, status=status.HTTP_400_BAD_REQUEST)
        fingerprint_source = {"exam_type": exam_type.lower(), "level": level, "selection": selection}
        fingerprint = hashlib.sha256(
            json.dumps(fingerprint_source, sort_keys=True, separators=(",", ":")).encode("utf-8")
        ).hexdigest()
        is_completed = bool(request.data.get("is_completed", False))
        if is_completed and not rules.scoring.writing_assessment_is_complete(writing_assessment):
            return Response({"message": "请完成写作自评。"}, status=status.HTTP_400_BAD_REQUEST)
        defaults = {
            "exercise_selection": selection,
            "exam_type": exam_type,
            "level": level,
            "answers": answers,
            "writing_text": str(request.data.get("writing_text", "")),
            "writing_grade": writing_grade,
            "writing_assessment": writing_assessment,
            "is_completed": is_completed,
            "is_favorite": is_completed and bool(request.data.get("is_favorite", True)),
            "progress": request.data.get("progress", {}),
        }
        if not isinstance(defaults["progress"], dict):
            return Response({"message": "考试进度格式无效。"}, status=status.HTTP_400_BAD_REQUEST)
        choice_error = _validate_b2_writing_choice(
            defaults["progress"],
            selection,
            exam_type=exam_type,
            level=level,
            require_choice=is_completed,
        )
        if choice_error:
            return Response({"message": choice_error}, status=status.HTTP_400_BAD_REQUEST)
        instance = SavedMockExam.objects.filter(user=request.user, fingerprint=fingerprint).first()
        created = instance is None
        if created:
            paper = _create_mock_exam_paper(
                user=request.user,
                exam_type=exam_type,
                level=level,
                selection=selection,
            )
            instance = SavedMockExam.objects.create(
                user=request.user,
                paper=paper,
                fingerprint=fingerprint,
                **defaults,
            )
        else:
            for field, value in defaults.items():
                setattr(instance, field, value)
        result_fields = []
        if instance.is_completed:
            result_fields = list(_apply_mock_exam_result(instance))
        instance.save(update_fields=[*defaults, *result_fields, "updated_at"])
        return Response(self._summary(instance), status=status.HTTP_201_CREATED if created else status.HTTP_200_OK)

    @transaction.atomic
    def partial_update(self, request, pk=None):
        instance = get_object_or_404(
            SavedMockExam.objects.select_for_update().select_related("paper"),
            pk=pk,
            user=request.user,
        )
        rules = get_mock_exam_rules(instance.paper.exam_type, instance.paper.level)
        completion_fields = {"answers", "writing_text", "writing_grade", "writing_assessment", "is_completed", "progress"}
        if instance.is_completed and completion_fields.intersection(request.data):
            return Response({"message": "已完成的考试不能再次修改。"}, status=status.HTTP_409_CONFLICT)
        if "is_completed" in request.data:
            return Response({"message": "请使用交卷接口完成考试。"}, status=status.HTTP_400_BAD_REQUEST)
        update_fields = []
        next_writing_assessment = instance.writing_assessment or rules.scoring.legacy_writing_assessment(
            instance.writing_grade
        )
        if "writing_assessment" in request.data:
            next_writing_assessment = rules.scoring.normalize_writing_assessment(
                request.data["writing_assessment"]
            )
            if next_writing_assessment is None:
                return Response({"message": "写作自评格式无效。"}, status=status.HTTP_400_BAD_REQUEST)
        elif "writing_grade" in request.data:
            next_writing_assessment = rules.scoring.legacy_writing_assessment(
                str(request.data["writing_grade"])
            )
        if "answers" in request.data:
            if not isinstance(request.data["answers"], dict):
                return Response({"message": "答案格式无效。"}, status=status.HTTP_400_BAD_REQUEST)
            instance.answers = request.data["answers"]
            update_fields.append("answers")
        if "writing_text" in request.data:
            instance.writing_text = str(request.data["writing_text"])
            update_fields.append("writing_text")
        if "writing_grade" in request.data:
            grade = str(request.data["writing_grade"])
            if grade and grade not in {"A", "B", "C", "D"}:
                return Response({"message": "写作等级无效。"}, status=status.HTTP_400_BAD_REQUEST)
            instance.writing_grade = grade
            update_fields.append("writing_grade")
        if "writing_assessment" in request.data:
            instance.writing_assessment = next_writing_assessment
            update_fields.append("writing_assessment")
        if "is_favorite" in request.data:
            next_favorite = bool(request.data["is_favorite"])
            if next_favorite and not instance.is_completed:
                return Response({"message": "完成考试后才能收藏试卷。"}, status=status.HTTP_400_BAD_REQUEST)
            instance.is_favorite = next_favorite
            update_fields.append("is_favorite")
        if "progress" in request.data:
            if not isinstance(request.data["progress"], dict):
                return Response({"message": "考试进度格式无效。"}, status=status.HTTP_400_BAD_REQUEST)
            choice_error = _validate_b2_writing_choice(
                request.data["progress"],
                instance.paper.exercise_selection,
                exam_type=instance.paper.exam_type,
                level=instance.paper.level,
            )
            if choice_error:
                return Response({"message": choice_error}, status=status.HTTP_400_BAD_REQUEST)
            instance.progress = request.data["progress"]
            update_fields.append("progress")
        if update_fields:
            instance.save(update_fields=[*dict.fromkeys(update_fields), "updated_at"])
        return Response(self._summary(instance))

    @action(detail=True, methods=["post"])
    def submit(self, request, pk=None):
        with transaction.atomic():
            instance = get_object_or_404(
                SavedMockExam.objects.select_for_update().select_related("paper"),
                pk=pk,
                user=request.user,
            )
            if instance.is_completed:
                return Response({"message": "该考试已经交卷。"}, status=status.HTTP_409_CONFLICT)

            rules = get_mock_exam_rules(instance.paper.exam_type, instance.paper.level)

            answers = request.data.get("answers", instance.answers)
            if not isinstance(answers, dict):
                return Response({"message": "答案格式无效。"}, status=status.HTTP_400_BAD_REQUEST)
            assessment_value = request.data.get("writing_assessment", instance.writing_assessment)
            writing_assessment = rules.scoring.normalize_writing_assessment(assessment_value)
            if writing_assessment is None:
                return Response({"message": "写作自评格式无效。"}, status=status.HTTP_400_BAD_REQUEST)
            if not rules.scoring.writing_assessment_is_complete(writing_assessment):
                return Response({"message": "请完成写作自评。"}, status=status.HTTP_400_BAD_REQUEST)
            progress = request.data.get("progress", instance.progress)
            if not isinstance(progress, dict):
                return Response({"message": "考试进度格式无效。"}, status=status.HTTP_400_BAD_REQUEST)
            choice_error = _validate_b2_writing_choice(
                progress,
                instance.paper.exercise_selection,
                exam_type=instance.paper.exam_type,
                level=instance.paper.level,
                require_choice=True,
            )
            if choice_error:
                return Response({"message": choice_error}, status=status.HTTP_400_BAD_REQUEST)

            instance.answers = answers
            instance.writing_text = str(request.data.get("writing_text", instance.writing_text))
            instance.writing_assessment = writing_assessment
            instance.progress = progress
            instance.is_completed = True
            if "is_favorite" in request.data:
                instance.is_favorite = bool(request.data["is_favorite"])
            result_fields = list(_apply_mock_exam_result(instance))
            instance.save(update_fields=[
                "answers",
                "writing_text",
                "writing_assessment",
                "progress",
                "is_completed",
                "is_favorite",
                *result_fields,
                "updated_at",
            ])
        return Response(self._summary(instance))

    def destroy(self, request, pk=None):
        instance = get_object_or_404(SavedMockExam, pk=pk, user=request.user)
        instance.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)

    @action(detail=True, methods=["post"])
    def share(self, request, pk=None):
        instance = get_object_or_404(
            SavedMockExam.objects.select_related("paper"),
            pk=pk,
            user=request.user,
        )
        share_mode = request.data.get("share_mode", MockExamShare.ShareMode.PAPER)
        if share_mode not in MockExamShare.ShareMode.values:
            return Response({"message": "分享类型无效。"}, status=status.HTTP_400_BAD_REQUEST)
        if share_mode == MockExamShare.ShareMode.PAPER_WITH_ANSWERS and not instance.is_completed:
            return Response({"message": "完成考试后才能分享答案。"}, status=status.HTTP_400_BAD_REQUEST)
        shared, _ = MockExamShare.objects.get_or_create(
            attempt=instance,
            share_mode=share_mode,
            defaults={
                "owner": request.user,
                "paper": instance.paper,
            },
        )
        if not shared.is_active:
            shared.is_active = True
            shared.save(update_fields=["is_active", "updated_at"])
        return Response(MockExamShareViewSet.summary(shared), status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["post"])
    def retake(self, request, pk=None):
        source = get_object_or_404(SavedMockExam.objects.select_related("paper"), pk=pk, user=request.user)
        _, _, missing_parts = _mock_exam_payload(
            request,
            source.paper.exercise_selection,
            exam_type=source.paper.exam_type,
            level=source.paper.level,
        )
        if missing_parts:
            return Response(
                {"message": "原试卷中的部分题目已不存在。", "missing_parts": missing_parts},
                status=status.HTTP_409_CONFLICT,
            )
        attempt = SavedMockExam.objects.create(
            user=request.user,
            paper=source.paper,
            fingerprint=uuid.uuid4().hex,
            exam_type=source.paper.exam_type,
            level=source.paper.level,
            exercise_selection=source.paper.exercise_selection,
            progress=_new_mock_exam_progress(
                exam_type=source.paper.exam_type,
                level=source.paper.level,
            ),
        )
        return Response(self._summary(attempt), status=status.HTTP_201_CREATED)


class MockExamShareViewSet(ViewSet):
    """Expose explicitly shared mock papers without exposing owner identity."""

    permission_classes = [IsAuthenticated, HasValidEntitlement]
    required_module_key = "exam_preparation"
    lookup_field = "share_code"
    lookup_value_regex = r"MS-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{12}"

    @staticmethod
    def summary(instance):
        return {
            "share_code": instance.share_code,
            "share_mode": instance.share_mode,
            "paper_code": instance.paper.code,
            "exam_type": instance.paper.exam_type,
            "level": instance.paper.level,
            "is_active": instance.is_active,
            "created_at": instance.created_at,
            "updated_at": instance.updated_at,
        }

    def list(self, request):
        queryset = MockExamShare.objects.select_related("paper").filter(owner=request.user)
        return Response({"count": queryset.count(), "results": [self.summary(item) for item in queryset]})

    def retrieve(self, request, share_code=None):
        shared = get_object_or_404(
            MockExamShare.objects.select_related("paper", "attempt"),
            share_code=share_code,
            is_active=True,
            paper__is_active=True,
        )
        payload, _, missing_parts = _mock_exam_payload(
            request,
            shared.paper.exercise_selection,
            exam_type=shared.paper.exam_type,
            level=shared.paper.level,
            show_listening_scripts=(
                shared.share_mode == MockExamShare.ShareMode.PAPER_WITH_ANSWERS
                and shared.attempt.is_completed
            ),
        )
        if missing_parts:
            return Response(
                {"message": "分享试卷中的部分题目已不存在。", "missing_parts": missing_parts},
                status=status.HTTP_409_CONFLICT,
            )
        payload["selection"] = shared.paper.exercise_selection
        payload["paper_code"] = shared.paper.code
        response_data = {**self.summary(shared), "exam": payload}
        if shared.share_mode == MockExamShare.ShareMode.PAPER_WITH_ANSWERS:
            response_data["shared_attempt"] = SavedMockExamViewSet._summary(shared.attempt)
        return Response(response_data)

    def destroy(self, request, share_code=None):
        shared = get_object_or_404(MockExamShare, share_code=share_code, owner=request.user)
        shared.is_active = False
        shared.save(update_fields=["is_active", "updated_at"])
        return Response(status=status.HTTP_204_NO_CONTENT)

    @action(detail=True, methods=["post"])
    def start(self, request, share_code=None):
        shared = get_object_or_404(
            MockExamShare.objects.select_related("paper"),
            share_code=share_code,
            is_active=True,
            paper__is_active=True,
        )
        payload, selection, missing_parts = _mock_exam_payload(
            request,
            shared.paper.exercise_selection,
            exam_type=shared.paper.exam_type,
            level=shared.paper.level,
        )
        if missing_parts:
            return Response(
                {"message": "分享试卷中的部分题目已不存在。", "missing_parts": missing_parts},
                status=status.HTTP_409_CONFLICT,
            )
        progress = _new_mock_exam_progress(
            exam_type=shared.paper.exam_type,
            level=shared.paper.level,
        )
        attempt = SavedMockExam.objects.create(
            user=request.user,
            paper=shared.paper,
            fingerprint=uuid.uuid4().hex,
            exam_type=shared.paper.exam_type,
            level=shared.paper.level,
            exercise_selection=selection,
            progress=progress,
        )
        payload["selection"] = selection
        payload["attempt_id"] = attempt.pk
        payload["paper_code"] = shared.paper.code
        payload["progress"] = progress
        return Response(payload, status=status.HTTP_201_CREATED)


class ExerciseBaseViewSet(BaseExamPreparationViewSet):
    queryset = ExerciseBase.objects.all().order_by("level", "exercise_type", "external_id", "id")
    serializer_class = ExerciseBaseSerializer
    filterset_fields = ["exam_type", "level", "skill", "exercise_type", "difficulty", "is_real_exam", "creation_method"]
    search_fields = ["exam_type", "external_id", "title", "source_name", "source_reference", "imported_from_file"]
    ordering_fields = ["id", "exam_type", "level", "exercise_type", "external_id", "created_at", "updated_at"]


class ListeningExerciseViewSet(BaseExamPreparationViewSet):
    trial_access_enabled = True
    queryset = ListeningExercise.objects.select_related("exercise_base").prefetch_related(
        "questions__answer_options",
    ).all()
    serializer_class = ListeningExerciseSerializer
    filterset_fields = ["exercise_base", "listening_type"]
    search_fields = ["audio_file_identifier", "audio_file_url", "script", "exercise_base__external_id", "exercise_base__title"]
    ordering_fields = ["id", "created_at", "updated_at"]

    def get_serializer_class(self):
        if self.action == "retrieve":
            return ListeningExerciseDetailSerializer
        return super().get_serializer_class()


class ListeningQuestionViewSet(BaseExamPreparationViewSet):
    queryset = ListeningQuestion.objects.select_related("listening_exercise", "listening_exercise__exercise_base").all()
    serializer_class = ListeningQuestionSerializer
    filterset_fields = ["listening_exercise", "question_type", "question_number"]
    search_fields = ["question_text", "listening_exercise__exercise_base__external_id", "listening_exercise__exercise_base__title"]
    ordering_fields = ["id", "question_number", "created_at", "updated_at"]


class ListeningAnswerOptionViewSet(BaseExamPreparationViewSet):
    queryset = ListeningAnswerOption.objects.select_related(
        "question",
        "question__listening_exercise",
        "question__listening_exercise__exercise_base",
    ).all()
    serializer_class = ListeningAnswerOptionSerializer
    filterset_fields = ["question", "is_correct", "option_key"]
    search_fields = ["option_text", "explanation", "question__question_text"]
    ordering_fields = ["id", "sort_order", "created_at", "updated_at"]


class ReadingTitleMatchingExerciseViewSet(BaseExamPreparationViewSet):
    trial_access_enabled = True
    queryset = ReadingTitleMatchingExercise.objects.select_related("exercise_base").prefetch_related(
        "options",
        "items__correct_option",
    ).all()
    serializer_class = ReadingTitleMatchingExerciseSerializer
    filterset_fields = ["exercise_base"]
    search_fields = ["instruction", "exercise_base__external_id", "exercise_base__title"]
    ordering_fields = ["id", "created_at", "updated_at"]

    def get_serializer_class(self):
        if self.action == "retrieve":
            return ReadingTitleMatchingExerciseDetailSerializer
        return super().get_serializer_class()


class ReadingTitleMatchingItemViewSet(BaseExamPreparationViewSet):
    queryset = ReadingTitleMatchingItem.objects.select_related(
        "exercise",
        "exercise__exercise_base",
        "correct_option",
    ).all()
    serializer_class = ReadingTitleMatchingItemSerializer
    filterset_fields = ["exercise", "correct_option", "item_number"]
    search_fields = ["text", "explanation", "exercise__exercise_base__external_id", "exercise__exercise_base__title"]
    ordering_fields = ["id", "item_number", "created_at", "updated_at"]


class ReadingTitleMatchingOptionViewSet(BaseExamPreparationViewSet):
    queryset = ReadingTitleMatchingOption.objects.select_related("exercise", "exercise__exercise_base").all()
    serializer_class = ReadingTitleMatchingOptionSerializer
    filterset_fields = ["exercise", "option_key"]
    search_fields = ["option_text", "exercise__exercise_base__external_id", "exercise__exercise_base__title"]
    ordering_fields = ["id", "option_order", "created_at", "updated_at"]


class ReadingUnderstandingExerciseViewSet(BaseExamPreparationViewSet):
    trial_access_enabled = True
    queryset = ReadingUnderstandingExercise.objects.select_related("exercise_base").prefetch_related(
        "questions__answer_options",
    ).all()
    serializer_class = ReadingUnderstandingExerciseSerializer
    filterset_fields = ["exercise_base"]
    search_fields = ["text_markdown", "exercise_base__external_id", "exercise_base__title"]
    ordering_fields = ["id", "created_at", "updated_at"]

    def get_queryset(self):
        queryset = super().get_queryset()
        external_id_prefix = self.request.query_params.get("external_id_prefix", "").strip()
        if external_id_prefix:
            queryset = queryset.filter(exercise_base__external_id__startswith=external_id_prefix)
        return queryset

    def get_serializer_class(self):
        if self.action == "retrieve":
            return ReadingUnderstandingExerciseDetailSerializer
        return super().get_serializer_class()


class ReadingUnderstandingQuestionViewSet(BaseExamPreparationViewSet):
    queryset = ReadingUnderstandingQuestion.objects.select_related("exercise", "exercise__exercise_base").all()
    serializer_class = ReadingUnderstandingQuestionSerializer
    filterset_fields = ["exercise", "question_number"]
    search_fields = ["question_text", "exercise__exercise_base__external_id", "exercise__exercise_base__title"]
    ordering_fields = ["id", "question_number", "created_at", "updated_at"]


class ReadingUnderstandingAnswerOptionViewSet(BaseExamPreparationViewSet):
    queryset = ReadingUnderstandingAnswerOption.objects.select_related(
        "question",
        "question__exercise",
        "question__exercise__exercise_base",
    ).all()
    serializer_class = ReadingUnderstandingAnswerOptionSerializer
    filterset_fields = ["question", "is_correct", "option_key"]
    search_fields = ["option_text", "explanation", "question__question_text"]
    ordering_fields = ["id", "sort_order", "created_at", "updated_at"]


class ReadingAdMatchingExerciseViewSet(BaseExamPreparationViewSet):
    trial_access_enabled = True
    queryset = ReadingAdMatchingExercise.objects.select_related("exercise_base").prefetch_related(
        "ads",
        "items__correct_ad",
    ).all()
    serializer_class = ReadingAdMatchingExerciseSerializer
    filterset_fields = ["exercise_base"]
    search_fields = ["instruction", "exercise_base__external_id", "exercise_base__title"]
    ordering_fields = ["id", "created_at", "updated_at"]

    def get_serializer_class(self):
        if self.action == "retrieve":
            return ReadingAdMatchingExerciseDetailSerializer
        return super().get_serializer_class()


class ReadingAdMatchingItemViewSet(BaseExamPreparationViewSet):
    queryset = ReadingAdMatchingItem.objects.select_related(
        "exercise",
        "exercise__exercise_base",
        "correct_ad",
    ).all()
    serializer_class = ReadingAdMatchingItemSerializer
    filterset_fields = ["exercise", "correct_ad", "item_number"]
    search_fields = ["item_text", "explanation", "exercise__exercise_base__external_id", "exercise__exercise_base__title"]
    ordering_fields = ["id", "item_number", "created_at", "updated_at"]


class ReadingAdMatchingAdViewSet(BaseExamPreparationViewSet):
    queryset = ReadingAdMatchingAd.objects.select_related("exercise", "exercise__exercise_base").all()
    serializer_class = ReadingAdMatchingAdSerializer
    filterset_fields = ["exercise", "ad_key", "is_no_match_option"]
    search_fields = ["ad_text_markdown", "exercise__exercise_base__external_id", "exercise__exercise_base__title"]
    ordering_fields = ["id", "ad_order", "created_at", "updated_at"]


class ClozeChoiceExerciseViewSet(BaseExamPreparationViewSet):
    trial_access_enabled = True
    queryset = ClozeChoiceExercise.objects.select_related("exercise_base").prefetch_related(
        "blanks__options",
    ).all()
    serializer_class = ClozeChoiceExerciseSerializer
    filterset_fields = ["exercise_base"]
    search_fields = ["content_with_placeholders", "original_source_text", "exercise_base__external_id", "exercise_base__title"]
    ordering_fields = ["id", "created_at", "updated_at"]

    def get_serializer_class(self):
        if self.action == "retrieve":
            return ClozeChoiceExerciseDetailSerializer
        return super().get_serializer_class()


class ClozeChoiceBlankViewSet(BaseExamPreparationViewSet):
    queryset = ClozeChoiceBlank.objects.select_related("exercise", "exercise__exercise_base").all()
    serializer_class = ClozeChoiceBlankSerializer
    filterset_fields = ["exercise", "blank_key", "blank_number"]
    search_fields = ["blank_key", "exercise__exercise_base__external_id", "exercise__exercise_base__title"]
    ordering_fields = ["id", "blank_number", "created_at", "updated_at"]


class ClozeChoiceOptionViewSet(BaseExamPreparationViewSet):
    queryset = ClozeChoiceOption.objects.select_related("blank", "blank__exercise", "blank__exercise__exercise_base").all()
    serializer_class = ClozeChoiceOptionSerializer
    filterset_fields = ["blank", "option_key", "is_correct"]
    search_fields = ["option_text", "explanation", "blank__blank_key", "blank__exercise__exercise_base__external_id"]
    ordering_fields = ["id", "sort_order", "created_at", "updated_at"]


class ClozeMatchingExerciseViewSet(BaseExamPreparationViewSet):
    trial_access_enabled = True
    queryset = ClozeMatchingExercise.objects.select_related("exercise_base").prefetch_related(
        "options",
        "blank_answers__correct_option",
    ).all()
    serializer_class = ClozeMatchingExerciseSerializer
    filterset_fields = ["exercise_base"]
    search_fields = ["content_with_placeholders", "original_source_text", "exercise_base__external_id", "exercise_base__title"]
    ordering_fields = ["id", "created_at", "updated_at"]

    def get_serializer_class(self):
        if self.action == "retrieve":
            return ClozeMatchingExerciseDetailSerializer
        return super().get_serializer_class()


class ClozeMatchingOptionViewSet(BaseExamPreparationViewSet):
    queryset = ClozeMatchingOption.objects.select_related("exercise", "exercise__exercise_base").all()
    serializer_class = ClozeMatchingOptionSerializer
    filterset_fields = ["exercise", "option_key", "is_extra"]
    search_fields = ["option_text", "exercise__exercise_base__external_id", "exercise__exercise_base__title"]
    ordering_fields = ["id", "option_order", "created_at", "updated_at"]


class ClozeMatchingBlankAnswerViewSet(BaseExamPreparationViewSet):
    queryset = ClozeMatchingBlankAnswer.objects.select_related(
        "exercise",
        "exercise__exercise_base",
        "correct_option",
    ).all()
    serializer_class = ClozeMatchingBlankAnswerSerializer
    filterset_fields = ["exercise", "blank_key", "blank_number", "correct_option"]
    search_fields = ["blank_key", "explanation", "exercise__exercise_base__external_id", "exercise__exercise_base__title"]
    ordering_fields = ["id", "blank_number", "created_at", "updated_at"]


class WritingExerciseViewSet(BaseExamPreparationViewSet):
    trial_access_enabled = True
    queryset = WritingExercise.objects.select_related("exercise_base").prefetch_related("example_texts").all()
    serializer_class = WritingExerciseSerializer
    filterset_fields = ["exercise_base", "time_limit_minutes", "words_limit"]
    search_fields = ["request_text", "task_text", "exercise_base__external_id", "exercise_base__title"]
    ordering_fields = ["id", "time_limit_minutes", "words_limit", "created_at", "updated_at"]

    def get_serializer_class(self):
        if self.action == "retrieve":
            return WritingExerciseDetailSerializer
        return super().get_serializer_class()


class ExamVocabularyCardPagination(PageNumberPagination):
    page_size = 20


class ExamVocabularyCardViewSet(ReadOnlyModelViewSet):
    serializer_class = ExamVocabularyCardSerializer
    permission_classes = [IsAuthenticated, HasValidEntitlement]
    required_module_key = "exam_preparation"
    pagination_class = ExamVocabularyCardPagination

    def get_permissions(self):
        if self.action == "knowledge" or (self.action == "favorite" and self.request.method == "DELETE") or (
            self.action == "list" and self.request.query_params.get("favorites") == "true"
        ):
            return [IsAuthenticated()]
        return super().get_permissions()

    def get_queryset(self):
        user = self.request.user
        favorite = UserExamVocabularyFavorite.objects.filter(user=user, card_id=OuterRef("pk"))
        queryset = ExamVocabularyCard.objects.annotate(
            is_favorite=Exists(favorite),
            favorite_knowledge=Subquery(favorite.values("knowledge")[:1]),
        )
        collection_key = self.request.query_params.get("collection_key")
        if collection_key:
            queryset = queryset.filter(collection_key=collection_key)
        for field in ("exam_type", "level"):
            value = self.request.query_params.get(field)
            if value:
                queryset = queryset.filter(**{field: value})
        favorites = self.request.query_params.get("favorites")
        if favorites in {"true", "false"}:
            queryset = queryset.filter(is_favorite=(favorites == "true"))
        search = self.request.query_params.get("search")
        if search:
            queryset = queryset.filter(Q(term__icontains=search) | Q(translation_zh__icontains=search))
        return queryset

    @action(detail=True, methods=["post", "delete"])
    def favorite(self, request, pk=None):
        card = self.get_object()
        if request.method == "POST":
            UserExamVocabularyFavorite.objects.get_or_create(user=request.user, card=card)
            is_favorite = True
        else:
            UserExamVocabularyFavorite.objects.filter(user=request.user, card=card).delete()
            is_favorite = False
        return Response({"is_favorite": is_favorite})

    @action(detail=True, methods=["patch"])
    def knowledge(self, request, pk=None):
        value = request.data.get("knowledge")
        if value not in UserExamVocabularyFavorite.Knowledge.values:
            raise ValidationError({"knowledge": "Must be UNMARKED, KNOWN, or UNKNOWN."})
        card = self.get_object()
        favorite = UserExamVocabularyFavorite.objects.filter(user=request.user, card=card).first()
        if favorite is None:
            raise NotFound()
        favorite.knowledge = value
        favorite.save(update_fields=["knowledge"])
        return Response({"knowledge": favorite.knowledge})


class WritingExampleTextViewSet(BaseExamPreparationViewSet):
    queryset = WritingExampleText.objects.select_related("writing_exercise", "writing_exercise__exercise_base").all()
    serializer_class = WritingExampleTextSerializer
    filterset_fields = ["writing_exercise", "label", "sort_order"]
    search_fields = ["label", "note", "example_text", "writing_exercise__exercise_base__external_id"]
    ordering_fields = ["id", "sort_order", "created_at", "updated_at"]


class SpeakingTeilExerciseViewSet(BaseExamPreparationViewSet):
    trial_access_enabled = True
    queryset = SpeakingTeilExercise.objects.select_related("exercise_base").all()
    serializer_class = SpeakingTeilExerciseSerializer
    filterset_fields = ["exercise_base", "exercise_base__exercise_type"]
    search_fields = ["instruction", "exercise_base__external_id", "exercise_base__title"]
    ordering_fields = ["id", "created_at", "updated_at"]

    def get_permissions(self):
        if self.action == "turn_audio":
            return [IsAuthenticated(), IsAdminOrReadOnly()]
        return super().get_permissions()

    @action(detail=True, methods=["get"], url_path=r"turn-audio/(?P<sequence>[0-9]+)")
    def turn_audio(self, request, pk=None, sequence=None):
        exercise = self.get_object()
        if not user_can_access_exercise(request.user, exercise):
            raise PermissionDenied({
                "message": "购买备考季后可解锁该题目。",
                "code": "exam_preparation_purchase_required",
            })
        turn = next(
            (turn for turn in (exercise.content or {}).get("dialogue", [])
             if str(turn.get("sequence")) == sequence),
            None,
        )
        if turn is None:
            raise NotFound("Dialogue turn not found")
        audio_url = get_speaking_turn_audio_url(exercise, turn)
        if not audio_url:
            raise NotFound("Dialogue audio not available")
        return Response({"exercise_id": exercise.pk, "turn_id": int(sequence), "audio_url": audio_url})


class UserExerciseFavoriteViewSet(BaseExamPreparationViewSet):
    queryset = UserExerciseFavorite.objects.select_related("user", "exercise").all()
    serializer_class = UserExerciseFavoriteSerializer
    permission_classes = [
        IsAuthenticated,
        HasValidEntitlement,
    ]
    filterset_fields = ["exercise"]
    search_fields = ["exercise__exam_type", "exercise__external_id", "exercise__title"]
    ordering_fields = ["id", "created_at"]
    ordering = ["-created_at", "id"]

    def get_queryset(self):
        return super().get_queryset().filter(user=self.request.user)

    def perform_create(self, serializer):
        serializer.save(user=self.request.user)


class FavoriteQuestionViewSet(ViewSet):
    """Return every favorited exam-preparation item in one normalized list."""

    permission_classes = [
        IsAuthenticated,
        HasValidEntitlement,
    ]
    required_module_key = "exam_preparation"

    @staticmethod
    def _preview_text(value, limit=700):
        text = str(value or "")
        return text if len(text) <= limit else f"{text[:limit].rstrip()}…"

    @staticmethod
    def _option_summary(options, limit=6):
        texts = [str(option.option_text or "").strip() for option in options]
        texts = [text for text in texts if text]
        if not texts:
            return ""
        visible = texts[:limit]
        suffix = " …" if len(texts) > limit else ""
        return f"可选项：{' · '.join(visible)}{suffix}"

    @staticmethod
    def _blank_excerpt(content, blank_key, blank_number, limit=420):
        marker = f"【第 {blank_number} 空】"
        normalized_target = str(blank_key or "").strip().lower()

        def replace_placeholder(match):
            placeholder_key = match.group(1).strip().lower()
            return marker if placeholder_key == normalized_target else "____"

        rendered = re.sub(r"\{\{\s*([^{}]+?)\s*\}\}", replace_placeholder, str(content or ""))
        rendered = re.sub(r"\s+", " ", rendered).strip()
        if not rendered:
            return marker
        if marker not in rendered:
            return f"{marker} · {FavoriteQuestionViewSet._preview_text(rendered, limit)}"
        if len(rendered) <= limit:
            return rendered

        marker_index = rendered.index(marker)
        half_window = max(80, (limit - len(marker)) // 2)
        start = max(0, marker_index - half_window)
        end = min(len(rendered), marker_index + len(marker) + half_window)
        excerpt = rendered[start:end].strip()
        if start > 0:
            excerpt = f"…{excerpt}"
        if end < len(rendered):
            excerpt = f"{excerpt}…"
        return excerpt

    @staticmethod
    def _base_payload(state, exercise_base, *, state_type, target_field, target_id, exercise_id, href):
        try:
            exam_type = ExamScope.from_values(exercise_base.exam_type, exercise_base.level).exam_type
        except ValueError:
            exam_type = str(exercise_base.exam_type).strip().upper()
        return {
            "id": f"{state_type}:{state.pk}",
            "state_type": state_type,
            "state_id": state.pk,
            "target_field": target_field,
            "target_id": target_id,
            "exercise_id": exercise_id,
            "exercise_base_id": exercise_base.pk,
            "exercise_type": exercise_base.exercise_type,
            "skill": exercise_base.skill,
            "level": exercise_base.level,
            "exam_type": exam_type,
            "external_id": exercise_base.external_id,
            "title": exercise_base.title,
            "is_real_exam": exercise_base.is_real_exam,
            "difficulty": exercise_base.difficulty,
            "href": href,
            "updated_at": state.updated_at,
        }

    def list(self, request):
        user = request.user
        items = []
        scope_filters = _optional_scope_filters(request.query_params)

        listening_states = UserListeningQuestionState.objects.filter(
            user=user,
            is_favorited=True,
        ).select_related(
            "question__listening_exercise__exercise_base",
        ).prefetch_related("question__answer_options")
        listening_routes = {
            "short_text_true_false_with_prep": "short-text-prep",
            "short_text_true_false_once": "short-text-once",
            "dialog_true_false_twice": "dialog-twice",
        }
        for state in listening_states:
            question = state.question
            exercise = question.listening_exercise
            exercise_base = exercise.exercise_base
            route = listening_routes.get(exercise.listening_type, "short-text-prep")
            payload = self._base_payload(
                state,
                exercise_base,
                state_type="listening_question",
                target_field="question",
                target_id=question.pk,
                exercise_id=exercise.pk,
                href=f"/modules/exam-preparation/{exercise_base.level.lower()}/hoeren/{route}/{exercise.pk}",
            )
            payload.update(
                question_label=f"听力选择 · 第 {question.question_number} 题",
                question_text=question.question_text,
                context_text=self._option_summary(question.answer_options.all()),
            )
            items.append(payload)

        reading_understanding_states = UserReadingUnderstandingQuestionState.objects.filter(
            user=user,
            is_favorited=True,
        ).select_related(
            "question__exercise__exercise_base",
        ).prefetch_related("question__answer_options")
        for state in reading_understanding_states:
            question = state.question
            exercise = question.exercise
            payload = self._base_payload(
                state,
                exercise.exercise_base,
                state_type="reading_understanding_question",
                target_field="question",
                target_id=question.pk,
                exercise_id=exercise.pk,
                href=f"/modules/exam-preparation/{exercise.exercise_base.level.lower()}/lesen/understanding/{exercise.pk}",
            )
            payload.update(
                question_label=f"阅读理解 · 第 {question.question_number} 题",
                question_text=question.question_text,
                context_text=self._option_summary(question.answer_options.all()),
            )
            items.append(payload)

        reading_title_states = UserReadingTitleMatchingItemState.objects.filter(
            user=user,
            is_favorited=True,
        ).select_related("item__exercise__exercise_base")
        for state in reading_title_states:
            item = state.item
            exercise = item.exercise
            payload = self._base_payload(
                state,
                exercise.exercise_base,
                state_type="reading_title_matching_item",
                target_field="item",
                target_id=item.pk,
                exercise_id=exercise.pk,
                href=f"/modules/exam-preparation/{exercise.exercise_base.level.lower()}/lesen/title-matching/{exercise.pk}",
            )
            payload.update(
                question_label=f"标题匹配 · 第 {item.item_number} 段",
                question_text=item.text,
                context_text="为这段文字选择最合适的标题。",
            )
            items.append(payload)

        reading_ad_states = UserReadingAdMatchingItemState.objects.filter(
            user=user,
            is_favorited=True,
        ).select_related("item__exercise__exercise_base")
        for state in reading_ad_states:
            item = state.item
            exercise = item.exercise
            payload = self._base_payload(
                state,
                exercise.exercise_base,
                state_type="reading_ad_matching_item",
                target_field="item",
                target_id=item.pk,
                exercise_id=exercise.pk,
                href=f"/modules/exam-preparation/{exercise.exercise_base.level.lower()}/lesen/ad-matching/{exercise.pk}",
            )
            payload.update(
                question_label=f"广告匹配 · 情境 {item.item_number}",
                question_text=item.item_text,
                context_text="为这个人物情境寻找最合适的广告。",
            )
            items.append(payload)

        cloze_choice_states = UserClozeChoiceBlankState.objects.filter(
            user=user,
            is_favorited=True,
        ).select_related(
            "blank__exercise__exercise_base",
        ).prefetch_related("blank__options")
        for state in cloze_choice_states:
            blank = state.blank
            exercise = blank.exercise
            payload = self._base_payload(
                state,
                exercise.exercise_base,
                state_type="cloze_choice_blank",
                target_field="blank",
                target_id=blank.pk,
                exercise_id=exercise.pk,
                href=f"/modules/exam-preparation/{exercise.exercise_base.level.lower()}/sprachbausteine/cloze-choice/{exercise.pk}",
            )
            payload.update(
                question_label=f"单选完形 · 第 {blank.blank_number} 空",
                question_text=self._blank_excerpt(
                    exercise.content_with_placeholders,
                    blank.blank_key,
                    blank.blank_number,
                ),
                context_text=self._option_summary(blank.options.all()),
            )
            items.append(payload)

        cloze_matching_states = UserClozeMatchingBlankState.objects.filter(
            user=user,
            is_favorited=True,
        ).select_related(
            "blank__exercise__exercise_base",
        ).prefetch_related("blank__exercise__options")
        for state in cloze_matching_states:
            blank = state.blank
            exercise = blank.exercise
            payload = self._base_payload(
                state,
                exercise.exercise_base,
                state_type="cloze_matching_blank",
                target_field="blank",
                target_id=blank.pk,
                exercise_id=exercise.pk,
                href=f"/modules/exam-preparation/{exercise.exercise_base.level.lower()}/sprachbausteine/cloze-matching/{exercise.pk}",
            )
            payload.update(
                question_label=f"选项池完形 · 第 {blank.blank_number} 空",
                question_text=self._blank_excerpt(
                    exercise.content_with_placeholders,
                    blank.blank_key,
                    blank.blank_number,
                ),
                context_text=self._option_summary(exercise.options.all()),
            )
            items.append(payload)

        writing_states = UserWritingExerciseState.objects.filter(
            user=user,
            is_favorited=True,
        ).select_related("exercise__exercise_base")
        for state in writing_states:
            exercise = state.exercise
            payload = self._base_payload(
                state,
                exercise.exercise_base,
                state_type="writing_exercise",
                target_field="exercise",
                target_id=exercise.pk,
                exercise_id=exercise.pk,
                href=f"/modules/exam-preparation/{exercise.exercise_base.level.lower()}/schreiben/{exercise.pk}",
            )
            payload.update(
                question_label="写作题",
                question_text=exercise.request_text or exercise.task_text,
                context_text=self._preview_text(exercise.task_text),
            )
            items.append(payload)

        writing_example_states = UserWritingExampleTextState.objects.filter(
            user=user,
            is_favorited=True,
        ).select_related(
            "example_text__writing_exercise__exercise_base",
        )
        for state in writing_example_states:
            example = state.example_text
            exercise = example.writing_exercise
            payload = self._base_payload(
                state,
                exercise.exercise_base,
                state_type="writing_example_text",
                target_field="example_text",
                target_id=example.pk,
                exercise_id=exercise.pk,
                href=f"/modules/exam-preparation/{exercise.exercise_base.level.lower()}/schreiben/{exercise.pk}",
            )
            payload.update(
                question_label=example.label or f"Beispieltext {example.sort_order + 1}",
                question_text=self._preview_text(example.example_text),
                context_text=self._preview_text(example.note),
            )
            items.append(payload)

        speaking_turn_states = UserSpeakingTurnState.objects.filter(
            user=user,
            is_favorited=True,
        ).select_related("exercise__exercise_base")
        for state in speaking_turn_states:
            exercise = state.exercise
            exercise_base = exercise.exercise_base
            content = exercise.content or {}
            companion_key = re.fullmatch(r"turn:source:([1-9]\d*):([1-9]\d*)", state.turn_key or "")
            if state.turn_key.startswith("turn:source:"):
                turn = {}
                if (
                    companion_key
                    and exercise_base.exam_type == "TELC"
                    and exercise_base.level == ExerciseBase.Level.C1
                    and exercise_base.exercise_type == ExerciseBase.ExerciseType.SPEAKING_TEIL2
                ):
                    source = SpeakingTeilExercise.objects.select_related("exercise_base").filter(
                        pk=int(companion_key.group(1)),
                        exercise_base__exam_type=exercise_base.exam_type,
                        exercise_base__level=exercise_base.level,
                        exercise_base__external_id=exercise_base.external_id,
                        exercise_base__exercise_type=ExerciseBase.ExerciseType.SPEAKING_TEIL1,
                    ).first()
                    if source:
                        turn = next(
                            (item for item in (source.content or {}).get("dialogue", [])
                             if str(item.get("sequence")) == companion_key.group(2)),
                            {},
                        )
            else:
                all_turns = content.get("dialogue") or []
                turn = next(
                    (
                        item for item in all_turns
                        if str(item.get("sequence")) == str(state.turn_key).split(":")[-1]
                    ),
                    {},
                )
            teil = str(content.get("teil") or "1")
            payload = self._base_payload(
                state,
                exercise_base,
                state_type="speaking_turn",
                target_field="exercise",
                target_id=exercise.pk,
                exercise_id=exercise.pk,
                href=f"/modules/exam-preparation/{exercise_base.level.lower()}/sprechen/teil-{teil}/{exercise.pk}",
            )
            payload["turn_key"] = state.turn_key
            payload.update(
                question_label=f"口语对话 · {turn.get('role') or 'TN'}",
                question_text=self._preview_text(turn.get("text")),
                context_text="跟读并练习这句对话。",
            )
            items.append(payload)

        if "exam_type" in scope_filters:
            items = [item for item in items if item["exam_type"] == scope_filters["exam_type"]]
        if "level" in scope_filters:
            items = [item for item in items if item["level"] == scope_filters["level"]]
        items.sort(key=lambda item: item["updated_at"], reverse=True)
        return Response({"count": len(items), "results": items})


class UserListeningQuestionStateViewSet(BaseUserExerciseStateViewSet):
    queryset = UserListeningQuestionState.objects.select_related(
        "user",
        "question",
        "question__listening_exercise",
        "question__listening_exercise__exercise_base",
    ).all()
    serializer_class = UserListeningQuestionStateSerializer
    state_lookup_field = "question"
    filterset_fields = ["question", "question__listening_exercise", "is_favorited", "is_correct"]
    search_fields = [
        "question__question_text",
        "question__listening_exercise__exercise_base__external_id",
        "question__listening_exercise__exercise_base__title",
    ]
    ordering_fields = ["id", "last_answered_at", "created_at", "updated_at"]


class UserReadingUnderstandingQuestionStateViewSet(BaseUserExerciseStateViewSet):
    queryset = UserReadingUnderstandingQuestionState.objects.select_related(
        "user",
        "question",
        "question__exercise",
        "question__exercise__exercise_base",
    ).all()
    serializer_class = UserReadingUnderstandingQuestionStateSerializer
    state_lookup_field = "question"
    filterset_fields = ["question", "question__exercise", "is_favorited", "is_correct"]
    search_fields = [
        "question__question_text",
        "question__exercise__exercise_base__external_id",
        "question__exercise__exercise_base__title",
    ]
    ordering_fields = ["id", "last_answered_at", "created_at", "updated_at"]


class UserReadingTitleMatchingItemStateViewSet(BaseUserExerciseStateViewSet):
    queryset = UserReadingTitleMatchingItemState.objects.select_related(
        "user",
        "item",
        "item__exercise",
        "item__exercise__exercise_base",
        "item__correct_option",
    ).all()
    serializer_class = UserReadingTitleMatchingItemStateSerializer
    state_lookup_field = "item"
    filterset_fields = ["item", "item__exercise", "is_favorited", "is_correct"]
    search_fields = [
        "item__text",
        "item__exercise__exercise_base__external_id",
        "item__exercise__exercise_base__title",
    ]
    ordering_fields = ["id", "last_answered_at", "created_at", "updated_at"]


class UserReadingAdMatchingItemStateViewSet(BaseUserExerciseStateViewSet):
    queryset = UserReadingAdMatchingItemState.objects.select_related(
        "user",
        "item",
        "item__exercise",
        "item__exercise__exercise_base",
        "item__correct_ad",
    ).all()
    serializer_class = UserReadingAdMatchingItemStateSerializer
    state_lookup_field = "item"
    filterset_fields = ["item", "item__exercise", "is_favorited", "is_correct"]
    search_fields = [
        "item__item_text",
        "item__exercise__exercise_base__external_id",
        "item__exercise__exercise_base__title",
    ]
    ordering_fields = ["id", "last_answered_at", "created_at", "updated_at"]


class UserClozeChoiceBlankStateViewSet(BaseUserExerciseStateViewSet):
    queryset = UserClozeChoiceBlankState.objects.select_related(
        "user",
        "blank",
        "blank__exercise",
        "blank__exercise__exercise_base",
    ).all()
    serializer_class = UserClozeChoiceBlankStateSerializer
    state_lookup_field = "blank"
    filterset_fields = ["blank", "blank__exercise", "is_favorited", "is_correct"]
    search_fields = [
        "blank__blank_key",
        "blank__exercise__exercise_base__external_id",
        "blank__exercise__exercise_base__title",
    ]
    ordering_fields = ["id", "last_answered_at", "created_at", "updated_at"]


class UserClozeMatchingBlankStateViewSet(BaseUserExerciseStateViewSet):
    queryset = UserClozeMatchingBlankState.objects.select_related(
        "user",
        "blank",
        "blank__exercise",
        "blank__exercise__exercise_base",
        "blank__correct_option",
    ).all()
    serializer_class = UserClozeMatchingBlankStateSerializer
    state_lookup_field = "blank"
    filterset_fields = ["blank", "blank__exercise", "is_favorited", "is_correct"]
    search_fields = [
        "blank__blank_key",
        "blank__exercise__exercise_base__external_id",
        "blank__exercise__exercise_base__title",
    ]
    ordering_fields = ["id", "last_answered_at", "created_at", "updated_at"]


class UserWritingExerciseStateViewSet(BaseUserExerciseStateViewSet):
    queryset = UserWritingExerciseState.objects.select_related(
        "user",
        "exercise",
        "exercise__exercise_base",
    ).all()
    serializer_class = UserWritingExerciseStateSerializer
    state_lookup_field = "exercise"
    filterset_fields = ["exercise", "is_favorited", "is_correct"]
    search_fields = [
        "exercise__exercise_base__external_id",
        "exercise__exercise_base__title",
        "exercise__request_text",
        "exercise__task_text",
    ]
    ordering_fields = ["id", "last_answered_at", "created_at", "updated_at"]


class UserWritingExampleTextStateViewSet(BaseUserExerciseStateViewSet):
    queryset = UserWritingExampleTextState.objects.select_related(
        "user",
        "example_text",
        "example_text__writing_exercise",
        "example_text__writing_exercise__exercise_base",
    ).all()
    serializer_class = UserWritingExampleTextStateSerializer
    state_lookup_field = "example_text"
    filterset_fields = ["example_text", "example_text__writing_exercise", "is_favorited"]
    search_fields = [
        "example_text__label",
        "example_text__example_text",
        "example_text__writing_exercise__exercise_base__external_id",
        "example_text__writing_exercise__exercise_base__title",
    ]
    ordering_fields = ["id", "created_at", "updated_at"]


class UserSpeakingTurnStateViewSet(BaseUserExerciseStateViewSet):
    queryset = UserSpeakingTurnState.objects.select_related(
        "user", "exercise", "exercise__exercise_base"
    ).all()
    serializer_class = UserSpeakingTurnStateSerializer
    state_lookup_fields = ("exercise", "turn_key")
    filterset_fields = ["exercise", "turn_key", "is_favorited", "is_correct"]
    search_fields = ["turn_key", "exercise__exercise_base__external_id", "exercise__exercise_base__title"]
    ordering_fields = ["id", "last_answered_at", "created_at", "updated_at"]
