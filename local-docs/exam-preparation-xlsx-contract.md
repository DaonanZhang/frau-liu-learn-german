# Exam Preparation XLSX Import Spec

This document is the current import contract for the `exam_preparation` module.

It records:

- where incoming XLSX files should be placed
- the required filename patterns
- the required tabs and columns for each exercise type
- how each XLSX shape maps into the current Django database structure

## Directory Layout

Place future exam-preparation XLSX files under:

- `apps/exam_preparation/data/imports/listening/raw`
- `apps/exam_preparation/data/imports/reading_title_matching/raw`
- `apps/exam_preparation/data/imports/reading_understanding/raw`
- `apps/exam_preparation/data/imports/reading_ad_matching/raw`
- `apps/exam_preparation/data/imports/cloze_choice/raw`
- `apps/exam_preparation/data/imports/cloze_matching/raw`
- `apps/exam_preparation/data/imports/writing/raw`
- `apps/exam_preparation/data/imports/speaking_einander_kennenlernen/raw`
- `apps/exam_preparation/data/imports/speaking_ueber_ein_thema_sprechen/raw`
- `apps/exam_preparation/data/imports/speaking_gemeinsam_etwas_planen/raw`

Directory meaning:

- `raw`: new XLSX files waiting to be imported
- `processed`: XLSX files already imported successfully
- `failed`: XLSX files that failed import and need manual inspection

This follows the existing project style of keeping app-specific import data inside the app directory, similar to `apps/learning_by_video/data/...`.

TELC B2 uses isolated directories under
`apps/exam_preparation/data/imports/telc/b2/<kind>/{raw,processed,failed}` and
the dedicated `scripts/exam_preparation_importer_telc_b2.py` entry point.

Goethe B1 uses the following isolated import trees:

- `apps/exam_preparation/data/imports/goethe/b1/reading_teil1/{raw,processed,failed}`
- `apps/exam_preparation/data/imports/goethe/b1/reading_teil5/{raw,processed,failed}`
- `apps/exam_preparation/data/imports/goethe/b1/speaking_teil1/{raw,processed,failed}`
- `apps/exam_preparation/data/imports/goethe/b1/speaking_teil2/{raw,processed,failed}`

Run the matching `scripts/import_exam_preparation_goethe_b1_<kind>.py` entry
point from the repository root. Each command preflights the complete batch
before the first database write; if any workbook is invalid, it imports and
moves nothing.

## Shared Database Meta

All exercise types map their shared metadata into `ExerciseBase`.

Current shared fields:

- `level`
- `skill`
- `exercise_type`
- `external_id`
- `exam_type`
- `title`
- `difficulty`
- `is_real_exam`
- `source_name`
- `source_reference`
- `imported_from_file`
- `imported_at`
- `creation_method`

Important notes:

- `title_zh` no longer exists and must not appear in new import assumptions.
- Every exercise must have a non-empty `exam_type`, because each concrete exercise card displays it as an exam-format badge.
- `exam_type` stores uppercase family values such as `TELC` or `DAF`; an import with a blank `考试类型` value must fail instead of creating an unlabelled exercise. Legacy column-less Speaking Teil 1 files default to `TELC`.
- `exam_type` is the exam family and must not contain the CEFR level; store `TELC` and `B1` in `exam_type` and `level` respectively, rather than storing `TELC B1` in one field.
- Import identity is `(exam_type, level, exercise_type, numerically normalized external_id)`. Different families and levels may reuse the same external ID.
- Written mock-exam generation uses `(exam_type, level)` as its question-bank scope. Its current default is `(TELC, B1)`.
- `external_id` is the editor-facing ID inside one exercise type.
- source file naming is separate from the exercise's own `external_id`.

## Shared Naming Rules

Use half-width ASCII characters in filenames.

Recommended naming intent:

- `[level]_[skill]_[update_id]`
- `[level]_[reading]_[subtype]_[update_id]`

Examples:

- `b1_listening_001.xlsx`
- `b1_reading_title_matching_001.xlsx`
- `b1_reading_understanding_001.xlsx`
- `b1_reading_ad_matching_001.xlsx`
- `b1_cloze_question_001.xlsx`
- `b1_cloze_matching_001.xlsx`
- `b1_writing_001.xlsx`
- `b2_listening_teil1_001.xlsx` and matching `b2_...` prefixes for other exercise types

The filename identifies the import batch/update file.
It is not the same thing as the per-exercise `ID` inside the sheet.

Both `.xlsx` and `.xlsm` are supported. Only worksheet data is read; VBA
macros are not executed. Every workbook must contain exactly one exercise and
its filename must end in that exercise's numeric ID. The normalized filename
suffix is the canonical database `external_id`. Internal numeric relationship
IDs still link by numeric equivalence, so `012`, `12`, and `12.0` match. If an
internal ID differs from the filename suffix, the importer uses the internal ID
to read child sheets but stores the filename suffix and logs `ID OVERRIDE`.

For TELC B2, a non-empty workbook ID is the database `external_id` and must
numerically equal the filename suffix. If the only exercise row has no ID, the
numeric filename suffix becomes its ID. Conflicting non-empty values fail.

## TELC C1 Hochschule Schreiben and Sprechen

C1 Hochschule source workbooks are staged under
`apps/exam_preparation/data/imports/telc/c1_hs/<kind>/{raw,processed,failed}`.
The reading workbooks use their exam part directly instead of the database
exercise-type name:

- `reading_teil1/{raw,processed,failed}`
- `reading_teil2/{raw,processed,failed}`
- `reading_teil3/{raw,processed,failed}`

The importer does not scan the former reading directories `cloze_matching`,
`reading_ad_matching`, or `reading_understanding` under `c1_hs`.
The importer accepts the existing normalized `<kind>__..._<ID>.xlsx` names and
the source suffixes `_Schreiben_<ID>`, `_Vortrag_<ID>`, and `_Zitat_<ID>`.
Workbook, text/example, and vocabulary IDs must numerically match the filename
suffix; an explicit mismatch fails preflight. `stage` searches nested source
folders as well as their root.

- **Lesen Teil 2 `(Version2)`:** On `exercise`, a question counts as a Version2
  marker only when `(Version2)` appears at the beginning of `Fragen`, ignoring
  case and whitespace inside or after the parentheses. When the marker is
  present, the workbook must contain exactly seven non-empty questions and
  exactly one marked question. Import retains all seven questions in source
  order, including the `(Version2)` prefix, answer paragraph, and explanation.
  An ordinary workbook without a leading marker keeps the existing validation
  rules (including six-question files). Exercise practice imports all seven
  Version2 questions; a separate mock-exam selection may choose the six regular
  questions without changing this source import.

- **Schreiben:** `meta` contains `ID`, `Title`, `task`, `Zitat A`,
  `Zitat A_translate`, `Zitat B` (some exports have a trailing space in this
  heading), `Zitat B_translate`, `考试类型`, `是否真题`, `time_limit`, and
  `words_limit_min`. The only accepted limits are 70 minutes and 350 words.
  `text` contains `ID`, `Example_Text`, and `Chinese_translation`; multiple
  rows are joined in workbook order with a blank line into one bilingual
  `WritingExampleText`. `word` contains `ID`, `word`, and `meaning`; empty
  entries fail, and entries are stored in stable pages of 12.
- **Sprechen Vortrag:** `meta` contains `ID`, `标题`, `task`, `题目`, `提纲`,
  `考试类型`, and `是否真题`. `example` contains `exercise_id`, `Role`, `内容`,
  and optional `translate`. At least two turns are required. The first turn
  creates `SPEAKING_TEIL1` (Teil 1A, 3 minutes, with the topic and outline);
  remaining turns create `SPEAKING_TEIL2` (Teil 1B, 2 minutes). Turn sequence
  numbers restart at 1 for each exercise. For compatibility with the source
  `Kostenloses Studium_Vortrag_002.xlsx`, the importer ignores only the exact
  translation-header sentinel row with `exercise_id=角色`, `Role=环节`,
  `内容=德语文本`, and `translate=中文翻译` (allowing surrounding whitespace).
  Other rows with content and a blank `exercise_id` still fail validation.
- **Sprechen Zitat:** `meta` contains `ID`, `标题`, `Task`, `Zitat`,
  `Zitat_translate`, `考试类型`, and `是否真题`. The `example` columns match
  Vortrag. The complete dialogue becomes `SPEAKING_TEIL3` (Teil 2, 6 minutes)
  with the quotation and Chinese translation.

All C1 workbooks require `考试类型=TELC`. The normal importer generates the
speaking model audio through the existing helper; `--skip-speaking-audio`
supports offline imports and validation without audio generation.

## Goethe B1 Lesen Teil 1

Accepted filenames are `reading_teil1_<ID>.xlsx` and
`reading_teil1_<ID>.xlsm`. The filename, `meta.ID`, and every
`exercise.exercise_id` must be numerically equal. The combined legacy value
`考试类型=Goethe B1` is accepted for this source batch and is stored as
`exam_type=GOETHE`, `level=B1`.

The workbook must contain exactly `meta` and `exercise` sheets. `meta` requires
`ID`, `Description`, `标题`, `文本`, `考试类型`, `Time`, and `是否真题`.
`Description`, `标题`, `文本`, and `Time` must be non-empty, and the time must
be 10 minutes. An optional `等级` column must contain `B1`.

`exercise` requires `exercise_id`, `question_id`, `question`, `answer`,
`is_correct`, and `explanation`. A workbook may omit the non-scored `Beispiel`
row or leave its question and answer empty; an absent or empty example is not
imported or displayed. A populated `Beispiel` must contain a question, one of
the answers `Richtig` or `Falsch`, and be marked correct. Questions 1–6 must
each have exactly the two options `Richtig` and `Falsch`, exactly one of which
is correct. The database external ID is stored as `teil1-<zero-padded ID>` so
future Goethe reading parts can reuse their numeric source IDs without
overwriting Teil 1.

## Goethe B1 Lesen Teil 5

Accepted filenames are `reading_teil5_<ID>.xlsx` and `.xlsm`. The workbook
must contain exactly `meta` and `exercise`. `meta` requires `ID`, `task`,
`description`, `标题`, `文本`, `考试类型`, `Time`, and `是否真题`. `description`
may be empty; `task`, `标题`, `文本`, and `Time` must be non-empty, and `Time`
must be 10 minutes.

Questions 1–4 must each contain exactly three non-empty options and exactly one
correct option. The importer stores these in the existing reading-understanding
models and uses external ID `teil5-<zero-padded ID>` to keep this bank separate
from Goethe Lesen Teil 1.

Run `scripts/import_exam_preparation_goethe_b1_reading_teil5.py` after placing
the complete batch in `reading_teil5/raw`.

## Goethe B1 Sprechen Teil 2

The workbook contains exactly `meta`, `Folien`, and `example`. `meta` requires
`ID`, `标题`, `题目`, `tag`, `考试类型`, `Dauer`, and `是否真题`. `Dauer` is stored
as display text and is not used by audio generation.

`Folien` must contain the ordered IDs `Folie_01` through `Folie_05`, each with
non-empty `Folie_Description` and `Folie_content`. `example` must contain ten
ordered rows: one for each Folie followed by five `Antwort/Frage` rows. Every
row requires `Rolle`, `task`, and `example_text`.

The importer reuses `SpeakingTeilExercise` with
`content.format=goethe_b1_presentation`; it stores deterministic audio URLs for
the existing Goethe B1 speaking audio directory. Run
`scripts/import_exam_preparation_goethe_b1_speaking_teil2.py`. Add
`--generate-speaking-audio` only when Azure should generate missing files
during the import.

## Goethe B1 Sprechen Teil 1

Accepted filenames end with `Sprechen_Teil1_<ID>.xlsx` or `.xlsm`. The
workbook contains exactly `meta` and `example`. `meta` requires `ID`, `标题`,
`题目`, `Tasks`, `考试类型`, `Dauer`, and `是否真题`. `example` requires
`exercise_id`, `Rolle`, `example_text`, and `example_translate`.

Every example row must match `meta.ID`, use role `TN1` or `TN2`, and contain a
non-empty German example. The importer stores this Goethe task as
`SPEAKING_TEIL1` while reusing the existing B1 planning content structure and
UI. Run `scripts/import_exam_preparation_goethe_b1_speaking_teil1.py`; add
`--generate-speaking-audio` when the deterministic Teil 1 MP3 files are not
already present.

The current Goethe B1 Teil 1 product route displays the existing TELC B1
`SPEAKING_TEIL3` bank through a frontend scope alias. Imported Goethe
`SPEAKING_TEIL1` rows remain stored and are not deleted or overwritten, but
they are not the current route's visible data source. Statistics use the same
alias so the Goethe Teil 1 card count matches the displayed TELC Teil 3 list.

## TELC B2-specific formats

- Lesen Teil 1 and Teil 2 use the existing reading sheet shapes.
- Lesen Teil 3 ignores the source `task` value and stores the reviewed fixed
  instruction in `ReadingAdMatchingExercise.instruction`.
- Sprachbausteine Teil 1 maps `是否真题` to `is_real_exam`; Teil 2 maps
  `是否原题` to the same field. `richtig` and `falsch` are accepted for B2
  answer correctness. Placeholders such as `{{blank 1}}`, `{{blank1}}`, and
  `{{blank_1}}` are stored in the canonical `{{blank_1}}` form so they match
  the `blank_key` values used by the exercise and answer sheets.
- Schreiben maps `Anzeige` to `request_text` and `words_limit_min` to
  `words_limit`.
- Sprechen uses the existing `SPEAKING_TEIL1/2/3` database types with the B2
  names `Präsentation`, `Diskussion`, and `Problemlösung`. The three B2 parsers
  normalize their `meta` and row-based `example` sheets into the existing
  `SpeakingTeilExercise.content` JSON. Präsentation uses fixed metadata
  `exam_type=TELC` and `is_real_exam=true` for this source batch.

## 1. Listening

Suggested filename:

- `b1_listening_teil1_001.xlsx`

Tabs:

- `meta`
- `exercise`

### 1.1 `meta` tab

Columns:

- `音频文件_ID`
- `音频文件网盘地址`
- `原标题` optional
- `script` optional
- `考试类型`
- `是否真题` or legacy `什么真题`

Mapping:

- `音频文件_ID` -> `ExerciseBase.external_id`
- `原标题` -> `ExerciseBase.title`
- `考试类型` -> `ExerciseBase.exam_type`
- `是否真题` or legacy `什么真题` -> `ExerciseBase.is_real_exam`
- `音频文件网盘地址` is retained as a required source column for workbook
  compatibility; the importer replaces it with the verified local audio URL
- local audio URL is backfilled from
  `frontend/public/resources/ExamPreparation/exam_preparation_audio/`
  after the workbook data is read
- listening type determines the local subfolder:
  - `short_text_true_false_with_prep` -> `{exam_type}_{level}_teil1`, e.g. `telc_b1_teil1` or `telc_b2_teil1`
  - `short_text_true_false_once` -> `{exam_type}_{level}_teil2`
  - `dialog_true_false_twice` -> `{exam_type}_{level}_teil3`
- the local audio file must have the exact stem
  `TeilX_<音频文件_ID>`; for example, `Teil1_001.mp3`
- `ListeningExercise.audio_file_identifier` -> the matched local audio file stem
- `script` -> `ListeningExercise.script`
- Audio URLs stay nginx-proxied under `/resources/ExamPreparation/...`; corresponding dual-COS keys keep the same path below `resources/`.
- listening-level constants:
  - `ExerciseBase.skill = LISTENING`
  - `ExerciseBase.exercise_type` is determined by the filename:
    - `teil1` -> `LISTENING_TEIL1`
    - `teil2` -> `LISTENING_TEIL2`
    - `teil3` -> `LISTENING_TEIL3`

Notes:

- The current database already supports multiple listening subtypes through `ListeningExercise.listening_type`.
- The filename must contain `teil1`, `teil2`, or `teil3`; this determines the
  listening subtype and is the source of truth. `meta.listening_type` is
  optional, but if present it must agree with the filename.
- For compatibility, the importer accepts either `是否真题` or the legacy
  `什么真题` column name for the real-exam flag. If both are present,
  `是否真题` takes precedence.
- The importer creates the scoped `{exam_type}_{level}_teilX` directory, but a
  missing matching audio file is an import error. The workbook transaction is
  rolled back and the workbook is moved to `failed/`.

TELC listening pause-marker notes:

- Write all new numeric pause markers as `<N''>`. `N` is the exact silence
  duration in seconds at that position. Body text may contain multiple pause
  markers, including markers inside a speaker turn; generated audio preserves
  their order.
- B2 and C1 listening workbooks require one or more valid preparation markers
  after the preparation instructions and before the first recognized
  participant label (the preparation boundary). Their durations sum to create
  one silence between the introduction and body timeline. Malformed or missing
  preparation markers and malformed body numeric markers are errors. Later
  body pauses do not change the preparation duration.
- C1 may still read the legacy `<N"">` spelling. The single-double-quote
  spelling `<N">` is not supported.

TELC B2 Hören Teil 2 audio-preparation notes:

- `Einleitung` contains the shared narrator text. Generate it once with the
  fixed narrator voice `de-DE-KlarissaNeural` and reuse it for all Teil 2
  exercises; this voice must not be assigned to a dialogue participant.
- The preparation marker uses canonical `<N''>`; for example, `<30''>` means
  exactly 30 seconds between the introduction and the interview. Later body
  markers use the same canonical form and each creates a pause at its location.
- `出场人物` defines the dialogue participants and their genders. Speaker
  labels in `copy` select voices and are not spoken aloud. Every participant
  needs a distinct voice, including participants of the same gender.
- A combined label is intentional. In exercise `011`,
  `Herr Gasser / Frau Janke:` followed by `Vielen Dank!` means both voices say
  the sentence simultaneously. Do not split the label into two consecutive
  turns; synthesize both voices and mix them on the same timeline.

### 1.2 `exercise` tab

Columns:

- `exercise_id`
- `question_type`
- `question_id`
- `question`
- `answer`
- `is_correct`
- `Explanation`

Mapping:

- `exercise_id` -> link to `ListeningExercise`
- one `(exercise_id, question_id)` group -> one `ListeningQuestion`
- `question_type` -> `ListeningQuestion.question_type`
- `question` -> `ListeningQuestion.question_text`
- each answer row -> one `ListeningAnswerOption`
- `answer` -> `ListeningAnswerOption.option_text`
- `is_correct` -> `ListeningAnswerOption.is_correct`
- one populated `Explanation` in a question group -> `ListeningQuestion.explanation`
- two or more populated `Explanation` cells in a question group -> the
  corresponding `ListeningAnswerOption.explanation` fields

Importer behavior:

- `option_key` is not provided in the XLSX; importer should generate it from row order, for example `A`, `B`, `C`, `D`.
- A group with zero or one populated explanation uses question scope. A group
  with explanations on two or more option rows uses option scope and preserves
  every populated option explanation.

## 2. Reading

### 2.1 Reading Title Matching

Suggested filename:

- `b1_reading_title_matching_001.xlsx`

Tabs:

- `meta`
- `exercise`
- `question_bank`

#### 2.1.1 `meta` tab

Columns:

- `ID`
- `原标题` optional
- `考试类型`
- `是否真题`

Mapping:

- `ID` -> `ExerciseBase.external_id`
- `原标题` -> `ExerciseBase.title`
- `考试类型` -> `ExerciseBase.exam_type`
- `是否真题` -> `ExerciseBase.is_real_exam`
- constants:
  - `ExerciseBase.skill = READING`
  - `ExerciseBase.exercise_type = READING_TITLE_MATCHING`

#### 2.1.2 `exercise` tab

Columns:

- `exercise_id`
- `Text`
- `Title`
- `Explanation`

Mapping:

- one row -> one `ReadingTitleMatchingItem`
- `exercise_id` -> parent exercise
- `Text` -> `ReadingTitleMatchingItem.text`
- `Title` -> correct title text for the item
- `Explanation` -> `ReadingTitleMatchingItem.explanation`

Importer behavior:

- `item_number` is not explicitly provided; importer should assign it by row order within the same `exercise_id`.
- `Title` should be resolved against `question_bank.option_text`.

#### 2.1.3 `question_bank` tab

Columns:

- `exercise_id`
- `question_bank`

Mapping:

- each row -> one `ReadingTitleMatchingOption`
- `question_bank` -> `ReadingTitleMatchingOption.option_text`

Importer behavior:

- `option_key` is not provided; importer should generate `A`, `B`, `C`, ...
- `option_order` should follow row order.

### 2.2 Reading Understanding

Suggested filename:

- `b1_reading_understanding_001.xlsx`

Tabs:

- `meta`
- `exercise`

#### 2.2.1 `meta` tab

Columns:

- `ID`
- `标题`
- `文本`
- `考试类型`
- `是否真题`

Mapping:

- `ID` -> `ExerciseBase.external_id`
- `标题` -> `ExerciseBase.title`
- `文本` -> `ReadingUnderstandingExercise.text_markdown`
- `考试类型` -> `ExerciseBase.exam_type`
- `是否真题` -> `ExerciseBase.is_real_exam`
- constants:
  - `ExerciseBase.skill = READING`
  - `ExerciseBase.exercise_type = READING_UNDERSTANDING`

#### 2.2.2 `exercise` tab

Columns currently proposed:

- `exercise_id`
- `question_id`
- `question`
- `answer`
- `explanation`

Current database fit:

- The current database expects one question with multiple answer options.
- Therefore, the sheet also needs a way to identify which answer is correct.

Required importer conclusion:

- This current XLSX shape is not fully sufficient yet for the current database.
- At minimum, add:
  - `is_correct`

Recommended final columns:

- `exercise_id`
- `question_id`
- `question`
- `answer`
- `is_correct`
- `explanation`

Mapping after that adjustment:

- one `(exercise_id, question_id)` group -> one `ReadingUnderstandingQuestion`
- `question` -> `ReadingUnderstandingQuestion.question_text`
- each answer row -> one `ReadingUnderstandingAnswerOption`
- `answer` -> `ReadingUnderstandingAnswerOption.option_text`
- `is_correct` -> `ReadingUnderstandingAnswerOption.is_correct`
- one populated `explanation` in a question group ->
  `ReadingUnderstandingQuestion.explanation`
- two or more populated `explanation` cells in a question group -> the
  corresponding `ReadingUnderstandingAnswerOption.explanation` fields

Importer behavior:

- `option_key` should be generated as `a`, `b`, `c` or `A`, `B`, `C`.
- A group with zero or one populated explanation uses question scope. After
  checking, the same question explanation is shown regardless of the selected
  answer. A group with explanations on two or more option rows uses option
  scope; every populated option explanation is retained and shown after
  checking.

### 2.3 Reading Ad Matching

Suggested filename:

- `b1_reading_ad_matching_001.xlsx`

Tabs:

- `meta`
- `exercise`

#### 2.3.1 `meta` tab

Columns:

- `ID`
- `原标题` optional
- `考试类型`
- `是否真题`

Mapping:

- `ID` -> `ExerciseBase.external_id`
- `原标题` -> `ExerciseBase.title`
- `考试类型` -> `ExerciseBase.exam_type`
- `是否真题` -> `ExerciseBase.is_real_exam`
- constants:
  - `ExerciseBase.skill = READING`
  - `ExerciseBase.exercise_type = READING_AD_MATCHING`

#### 2.3.2 `exercise` tab

Columns:

- `exercise_id`
- `situation`
- `Ad`

Current database fit:

- The database models ads separately from items, which is correct for the actual business structure.
- The proposed XLSX merges the correct ad text directly into each item row.

Conclusion:

- The current database structure is still reasonable.
- The importer should normalize this flat sheet into:
  - distinct `ReadingAdMatchingAd` rows deduplicated by ad text per exercise
  - `ReadingAdMatchingItem` rows pointing to the correct deduplicated ad

Row behavior:

- every non-empty `Ad` contributes to the shared ad option pool
- only rows with a non-empty `situation` create a `ReadingAdMatchingItem`
- a row with an empty `situation` and a non-empty `Ad` is an extra/distractor ad
- a row with a non-empty `situation` and an empty `Ad` must fail the workbook import
- fully empty data rows are ignored
- `X` is not empty: it is the valid special “no advertisement matches” option
- when a non-empty `situation` has `Ad = X`, that item's correct answer is `X`

Special handling:

- if `Ad = X`, importer should map it to one special `ReadingAdMatchingAd` with:
  - `ad_key = X`
  - `is_no_match_option = True`

Recommended improvement:

- The current XLSX can work, but a future `ads` tab would be cleaner if you want explicit ad order and explicit extra ads.

## 3. Sprachbaustein

### 3.1 Cloze Choice

Suggested filename:

- `b1_cloze_question_001.xlsx`

Tabs:

- `meta`
- `exercise`

#### 3.1.1 `meta` tab

Columns:

- `ID`
- `标题`
- `内容`
- `考试类型`
- `原题`

Mapping:

- `ID` -> `ExerciseBase.external_id`
- `标题` -> `ExerciseBase.title`
- `内容` -> `ClozeChoiceExercise.content_with_placeholders`
- `考试类型` -> `ExerciseBase.exam_type`
- `原题` -> prefer `ExerciseBase.source_reference` or `original_source_text` depending on actual meaning
- constants:
  - `ExerciseBase.skill = SPRACHBAUSTEIN`
  - `ExerciseBase.exercise_type = CLOZE_CHOICE`

#### 3.1.2 `exercise` tab

Columns:

- `exercise_id`
- `blank_key`
- `blank_number`
- `Option`
- `is_correct`
- `explanation`

Mapping:

- one `(exercise_id, blank_key)` group -> one `ClozeChoiceBlank`
- each option row -> one `ClozeChoiceOption`
- `Option` -> `ClozeChoiceOption.option_text`
- `is_correct` -> `ClozeChoiceOption.is_correct`
- one populated `explanation` in a blank group -> `ClozeChoiceBlank.explanation`
- two or more populated `explanation` cells in a blank group -> the
  corresponding `ClozeChoiceOption.explanation` fields

Importer behavior:

- `option_key` is not supplied; generate `A`, `B`, `C`, ...
- A blank group with zero or one populated explanation uses question scope. A
  group with explanations on two or more option rows uses option scope and
  preserves every populated option explanation.

### 3.2 Cloze Matching

Suggested filename:

- `b1_cloze_matching_001.xlsx`

Tabs:

- `meta`
- `options`
- `answer`

#### 3.2.1 `meta` tab

Columns:

- `ID`
- `标题`
- `内容`
- `考试类型`
- `原题`

Mapping:

- `ID` -> `ExerciseBase.external_id`
- `标题` -> `ExerciseBase.title`
- `内容` -> `ClozeMatchingExercise.content_with_placeholders`
- `考试类型` -> `ExerciseBase.exam_type`
- `原题` -> prefer `ExerciseBase.source_reference` or `original_source_text`
- constants:
  - `ExerciseBase.skill = SPRACHBAUSTEIN`
  - `ExerciseBase.exercise_type = CLOZE_MATCHING`

#### 3.2.2 `options` tab

Columns:

- `exercise_id`
- `option_key`
- `option_text`

Mapping:

- each row -> one `ClozeMatchingOption`
- `option_key` -> `ClozeMatchingOption.option_key`
- `option_text` -> `ClozeMatchingOption.option_text`

Recommended improvement:

- add optional `option_order`
- add optional `is_extra`

Reason:

- the current database supports both
- if omitted, importer must infer order from row order and infer extras from whether an option is referenced by any blank

#### 3.2.3 `answer` tab

Columns:

- `exercise_id`
- `blank_key`
- `blank_number`
- `correct_option_text`
- `explanation`

Mapping:

- each row -> one `ClozeMatchingBlankAnswer`
- `correct_option_text` resolves to the matching `ClozeMatchingOption.option_text`
- `explanation` -> `ClozeMatchingBlankAnswer.explanation`

## 4. Writing

Suggested filename:

- `b1_writing_001.xlsx`

Current sheet can be one tab or split later if needed.

Columns:

- `ID`
- `Title`
- `request`
- `考试类型`
- `是否真题`
- `time_limit`
- `words_limit`
- `task`
- `Example_Text`

Mapping:

- `ID` -> `ExerciseBase.external_id`
- `Title` -> `ExerciseBase.title`
- `request` -> `WritingExercise.request_text`
- `考试类型` -> `ExerciseBase.exam_type`
- `是否真题` -> `ExerciseBase.is_real_exam`
- `time_limit` -> `WritingExercise.time_limit_minutes`
- `words_limit` -> `WritingExercise.words_limit`
- `task` -> `WritingExercise.task_text`
- `Example_Text` -> one `WritingExampleText.example_text`
- constants:
  - `ExerciseBase.skill = WRITING`
  - `ExerciseBase.exercise_type = WRITING_PROMPT`

Conclusion:

- The current database is more flexible than the sheet because it supports multiple example texts.
- The current XLSX shape is still valid; importer can create one `WritingExampleText`.

## 5. Speaking

Speaking uses the three telc speaking tasks directly:

- `SPEAKING_TEIL1` — Einander kennenlernen
- `SPEAKING_TEIL2` — Über ein Thema sprechen
- `SPEAKING_TEIL3` — Gemeinsam etwas planen

Each Teil has its own import directory because its workbook structure is independent from the other two Teil formats.

### 5.1 Shared rules

The three Teil formats are independent. Do not convert them into a generic
`meta + exercise` workbook.

Shared mapping:

- the numeric filename suffix is `ExerciseBase.external_id`
- `ExerciseBase.skill = SPEAKING`
- each folder selects its fixed `SPEAKING_TEIL1`, `SPEAKING_TEIL2`, or
  `SPEAKING_TEIL3` exercise type
- every workbook contains exactly one exercise
- the normalized payload is stored in `SpeakingTeilExercise.content`
- each imported dialogue turn receives an `audio_url` under
  `frontend/public/resources/ExamPreparation/exam_preparation_audio/{exam_type}_{level}_speaking/teilX/`
- Teil 3 stores the same turn URL in both `content.dialogue[]` and the matching
  `content.sections[].turns[]` entry

### 5.2 Teil 1 — Einander kennenlernen

Example filename: `b1_speaking_einander_kennenlernen_002.xlsx` (or the `b2_...` equivalent).

The workbook has one worksheet; its name is not significant. Required columns:

- `ID`
- `Role`
- `内容`

Each non-empty row is one dialogue turn. `Role` is preserved exactly, including
`TN1`, `TN2`, `Prüfer (an TN1)`, and `Prüfer (an TN2)`.

This source format omits shared metadata. The Teil 1 contract therefore uses
the legacy default `exam_type=TELC`. Existing column-less `Kennenlernen_...`
filenames are retained as TELC/B1; new B2 files must use an explicit `b2_...`
filename prefix. Other files must use an explicit supported level prefix.
New format files may include `考试类型` and must provide a non-empty family
value. The importer uses title `Einander kennenlernen`
and `is_real_exam=false`. It also adds the
standard conversation topics used by the frontend before the example dialogue
is revealed.

Normalized `content` fields:

- `teil`
- `topics`
- `participants`
- `has_examiner_prompts`
- `dialogue[]` with `sequence`, `role`, and `text`

### 5.3 Teil 2 — Über ein Thema sprechen

Example filename: `b1_speaking_segmented_017.xlsm`.

The `meta` worksheet contains exactly one row with:

- `ID`, `标题`, `题目`
- `Card1_Titel`, `Card1_content`
- `Card2_Titel`, `Card2_content`
- `考试类型`, `是否真题`, `分段符号`

The `example` worksheet contains exactly one row with `exercise_id` and
`example_text`. The example must use paired `<TN1>...</TN1>` and
`<TN2>...</TN2>` tags. Text outside those tags is rejected.

Normalized `content` fields:

- `teil`, `task`, and `delimiter`
- `cards[]` with `participant`, `title`, and `content`
- `dialogue[]` with `sequence`, `role`, and `text`

### 5.4 Teil 3 — Gemeinsam etwas planen

Example filename: `b1_speaking_planen_008.xlsm`.

Legacy workbooks store `ID`, `标题`, `内容`, `句子类型`, `考试类型`, and
`是否真题` together on `meta`; repeated metadata must be consistent across
non-empty dialogue rows. New workbooks store exactly one meaningful `meta` row
with `ID` and `task`, and store dialogue rows on `example` with `ID`, `标题`,
`内容`, `句子类型`, `考试类型`, and `是否真题`. The task is imported from
`meta.task`, while the exercise title comes from the single unique
`example.标题`; every dialogue row ID must match `meta.ID`.

Each non-empty dialogue row is one turn. Because these workbooks have no role
column, turns are assigned alternately to `TN1` and `TN2`, starting with `TN1`.
Consecutive rows with the same `句子类型` form one ordered planning stage.
Legacy workbooks leave the separate `task` field empty.

Normalized `content` fields:

- `teil`
- `sections[]` with `type` and ordered `turns`
- `dialogue[]` with `sequence`, `role`, `text`, and `sentence_type`

## Overall Database Assessment

The current database structure is still broadly reasonable for the new XLSX specification.

What already fits well:

- listening
- reading title matching
- cloze choice
- cloze matching
- speaking Teil 1
- speaking Teil 2
- speaking Teil 3
- writing

What is still structurally correct in DB but needs importer normalization:

- reading ad matching
  - XLSX is flat
  - DB is normalized
  - importer should deduplicate ad texts into a shared ad pool

What needs a small XLSX adjustment to fully match the current DB:

- reading understanding
  - add `is_correct`

What should be standardized for all importers:

- `exam_type` always maps to `ExerciseBase.exam_type` and is required for every exercise
- `原标题` or `标题` always maps to `ExerciseBase.title`
- `是否真题` always maps to `ExerciseBase.is_real_exam`
- `ID` always maps to `ExerciseBase.external_id`
- file name always maps to `ExerciseBase.imported_from_file`
- importer should set `ExerciseBase.creation_method = xlsx_import`

## Recommended Importer Rules

- infer `level` from the filename prefix such as `b1`
- keep `external_id` exactly as provided in the sheet
- compare numeric cross-sheet IDs by numeric value, so values such as `012`, `12`, and `12.0` link to each other
- generate missing option keys when the sheet does not provide them
- generate item order or blank order from row order when the sheet omits explicit numbering
- store original file name in `imported_from_file`
- move imported files from `raw` to `processed` only after the entire workbook is imported successfully
- move failed files into `failed` and log the exact row-level validation error
