#!/usr/bin/env python3
from __future__ import annotations

import argparse
from functools import partial

import exam_preparation_importer as shared
from exam_preparation_importer_goethe_b1 import (
    import_goethe_b1_speaking_teil2,
    parse_goethe_b1_speaking_teil2,
)


KIND = "speaking_teil2"
EXAM_TYPE = "GOETHE"
LEVEL = "B1"


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Preflight and import Goethe B1 Sprechen Teil 2 xlsx/xlsm files.",
    )
    parser.add_argument("--file", default="", help="Optional single workbook filename or path.")
    parser.add_argument("--no-move", action="store_true", help="Do not archive imported files.")
    parser.add_argument(
        "--retry-failed",
        action="store_true",
        help="Preflight and import files from failed/ instead of raw/.",
    )
    parser.add_argument(
        "--generate-speaking-audio",
        action="store_true",
        help="Generate missing Azure speech files while importing. Existing generated audio does not require this flag.",
    )
    return parser


def main() -> int:
    args = build_parser().parse_args()
    root = shared.IMPORTS_ROOT / "goethe" / "b1" / KIND
    source_dir = root / ("failed" if args.retry_failed else "raw")
    for directory in (root / "raw", root / "processed", root / "failed"):
        directory.mkdir(parents=True, exist_ok=True)
    files = shared.collect_files(source_dir, args.file, recursive=args.retry_failed)
    if not files:
        shared.log(f"No xlsx/xlsm files found for kind={KIND} in {source_dir.name}/.")
        return 0

    errors = []
    for path in files:
        try:
            parsed = parse_goethe_b1_speaking_teil2(path)
            shared.log(
                f"PREFLIGHT OK: {path.name} external_id={parsed['external_id']} slides=5 turns=10"
            )
        except Exception as exc:  # noqa: BLE001
            errors.append((path, exc))
            shared.log(f"PREFLIGHT FAILED: {path.name} error={exc}")
    if errors:
        shared.log(
            f"Preflight summary: ok={len(files) - len(errors)} failed={len(errors)} total={len(files)}; "
            "database import not started and no files were moved."
        )
        return 1

    shared.log(f"Preflight summary: ok={len(files)} failed=0 total={len(files)}")
    importer = partial(
        import_goethe_b1_speaking_teil2,
        generate_speaking_audio=args.generate_speaking_audio,
    )
    return shared.import_kind(
        KIND,
        file_arg=args.file,
        no_move=args.no_move,
        retry_failed=args.retry_failed,
        generate_speaking_audio=args.generate_speaking_audio,
        exam_type=EXAM_TYPE,
        level=LEVEL,
        importer_override=importer,
    )


if __name__ == "__main__":
    raise SystemExit(main())
