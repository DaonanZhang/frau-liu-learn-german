# Goethe B1 Writing Templates Design

## Intent

Import the 48 Goethe B1 writing workbooks without collisions and expose them through the existing writing page. Preserve every existing TELC B1, B2, and C1 frontend behavior.

## Goals

- Keep one `WRITING_PROMPT` exercise type and one writing page.
- Select presentation through a registry keyed by exam family, level, and optional writing part.
- Reuse the current email, announcement, quotes, and shared workspace behaviors.
- Add informal email, guestbook, and formal email variants for Goethe B1 Teil 1, 2, and 3.
- Import Goethe workbooks from their sole `meta` sheet, including multiple examples per exercise.
- Preserve raw Goethe word-limit strings.
- Normalize the Drive source files in place.

## Non-goals

- Do not add three writing exercise types.
- Do not duplicate the writing page or create three parallel page components.
- Do not enable other Goethe B1 skills or Goethe mock exams.
- Do not redesign existing TELC writing UI or behavior.

## Approach

Use configuration composition rather than React class inheritance. A template registry maps TELC B1/B2/C1 and Goethe B1 Teil 1/2/3 to presentation configurations. Email variants extend one base email configuration and may add CSS modifier classes without duplicating workspace behavior.

All records remain `WRITING_PROMPT`. Goethe internal external IDs are namespaced as `teil1-001`, `teil2-001`, and `teil3-001`; the original numeric ID remains available for display. `WritingExercise.content.writing_part` stores the part number used by the registry.

`WritingExercise.words_limit` becomes a string field. Existing TELC values remain semantically unchanged as numeric strings; the Goethe values preserve source text such as `c.a. 80 Wörter`.

## Template Registry

- `TELC:B1` -> existing email presentation
- `TELC:B2` -> existing announcement presentation
- `TELC:C1` -> existing quotes presentation
- `GOETHE:B1:1` -> informal email presentation
- `GOETHE:B1:2` -> guestbook presentation
- `GOETHE:B1:3` -> formal email presentation

Unknown mappings must be explicit during development/import work rather than silently selecting a new presentation.

## Import Contract

For `GOETHE B1` writing only:

- Read the sole `meta` sheet.
- Read `考试类型=Goethe` and `等级=B1`.
- Infer Teil from `_Schreiben_Teil1_`, `_Schreiben_Teil2_`, or `_Schreiben_Teil3_` in the filename.
- Keep `words_limit` as source text.
- Accept `task_translate` as an alias of the existing task-translation columns.
- Accept `Example_translate` as an alias of the existing example-translation columns.
- Group repeated rows with the same exercise ID into one exercise with multiple examples.
- Keep existing TELC `exercise`-sheet imports and aliases working.

## Drive Source Changes

Within the existing Goethe B1 Schreiben Teil 1/2/3 folders:

- Prefix every filename with `B1_` exactly once.
- Keep the worksheet named `meta`.
- Replace the combined `考试类型=Goethe B1` value with `考试类型=Goethe` and a separate `等级=B1` column.
- Preserve all other values and formatting.
- Verify 17 Teil 1 files, 20 Teil 2 files, and 11 Teil 3 files after the update.

## Verification

- Characterization tests pin existing TELC B1/B2/C1 writing behavior before the template refactor.
- Importer tests prove Goethe meta-sheet parsing, part namespacing, string word limits, aliases, and multiple examples.
- Migration tests or Django checks prove existing numeric word limits remain readable as strings.
- Drive readback proves all 48 names and normalized columns.

