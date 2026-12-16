# Goethe B1 Writing Templates Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Import and display Goethe B1 writing through reusable writing templates without changing existing TELC behavior.

**Architecture:** Keep `WRITING_PROMPT` and the existing page. Namespace Goethe external IDs by Teil, store `writing_part` in content, and resolve a composed frontend presentation template from exam type, level, and part. Normalize the connected Drive workbooks in place.

**Tech Stack:** Django, pandas/openpyxl import scripts, React, Vitest/Testing Library, Google Drive/Sheets.

**Spec:** `docs/superpowers/specs/2026-12-16-goethe-b1-writing-templates-design.md`

## Global Constraints

- Preserve all existing TELC B1/B2/C1 writing frontend behavior.
- Keep one writing page and one `WRITING_PROMPT` type.
- Do not enable other Goethe modules or Goethe mock exams.
- Do not commit or push changes.
- Use test-first development for behavior changes.
- Touch only the requested writing/import/Drive scope.

## Review Focus

- A Goethe part with numeric ID `001` must not replace another part's `001`.
- Existing TELC B2 announcement-specific behavior must not leak into Goethe guestbook mode.
- Existing TELC C1 quotes behavior must remain unchanged.
- Multirow Goethe files must create multiple examples without duplicating exercises.
- Existing TELC numeric word limits must continue to display and convert numerically where required.

---

### Task 1: Code, schema, importer, and frontend templates

**Files:**
- Modify: `apps/exam_preparation/models/writing.py`
- Create: next Django migration under `apps/exam_preparation/migrations/`
- Modify: `scripts/exam_preparation_importer.py`
- Modify: relevant importer tests under `scripts/tests/`
- Create or modify: frontend writing-template registry and writing tests under `frontend/src/pages/` or `frontend/src/components/examPreparation/`
- Modify: `frontend/src/pages/ExamPreparationWritingDetailPage.jsx`
- Modify: `frontend/src/components/examPreparation/WritingExerciseWorkspace.jsx`
- Modify only directly related CSS/docs/tests as required

**Interfaces:**
- Consumes: `ExerciseBase.exam_type`, `ExerciseBase.level`, `WritingExercise.content.writing_part`.
- Produces: a template resolver/config consumed by the existing writing page; Goethe importer records with `WRITING_PROMPT`, namespaced external IDs, raw string `words_limit`, translations, and multiple examples.

- [ ] Write failing backend importer/model tests for Goethe meta sheet, split scope columns, namespaced IDs, string word limits, alias columns, and multiple examples.
- [ ] Run the targeted backend tests and record the expected failures.
- [ ] Write or extend failing frontend characterization tests for all existing TELC writing presentations plus Goethe informal-email, guestbook, and formal-email resolution.
- [ ] Run the targeted frontend tests and record the expected failures.
- [ ] Implement the minimal schema migration and importer changes.
- [ ] Implement the composed template registry and wire it into the existing writing page/workspace without duplicating pages.
- [ ] Run targeted backend and frontend tests until green.
- [ ] Run broader relevant Django/script and frontend test suites; report every failure.
- [ ] Self-review the diff against the spec and report changed files and verification evidence.

### Task 2: Normalize the connected Google Drive workbooks

**Files:**
- Modify in place: the 48 files in the three existing Goethe B1 Schreiben Drive folders.

**Interfaces:**
- Consumes: existing Drive inventory and the approved `meta` contract.
- Produces: 48 `B1_`-prefixed files whose `meta` rows contain `考试类型=Goethe` and `等级=B1`, with all other workbook content preserved.

- [ ] Re-list and ground all 17/20/11 source files and capture revision identifiers required for atomic XLSX updates.
- [ ] For each native Sheet, rename the file and update the bounded `meta` header/data cells in place.
- [ ] For each stored XLSX, download the grounded revision, edit only filename and the two scope columns, then atomically replace the same Drive file.
- [ ] Re-list all folders and verify every filename begins with `B1_` exactly once.
- [ ] Re-read each workbook and verify `meta`, `考试类型=Goethe`, `等级=B1`, original IDs, row counts, translations, and example counts.
- [ ] Report any file that could not be atomically updated without replacing or duplicating the original.

