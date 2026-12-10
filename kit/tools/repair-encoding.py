#!/usr/bin/env python3
"""Repair UTF-8 text that was decoded as Windows-1251 (classic mojibake).

Only non-ASCII runs that round-trip through cp1251 -> utf-8 are replaced.
Already-correct Cyrillic does not round-trip and is left untouched.
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

RUN = re.compile(r"[^\x00-\x7F]+")
CYRILLIC = re.compile(r"[\u0400-\u04FF]")


def repair(text: str) -> tuple[str, int]:
    changed = 0

    def decode_piece(piece: str) -> str:
        nonlocal changed
        try:
            decoded = piece.encode("cp1251").decode("utf-8")
        except (UnicodeEncodeError, UnicodeDecodeError):
            return piece
        if decoded and CYRILLIC.search(decoded):
            changed += 1
            return decoded
        return piece

    def replace(match: re.Match[str]) -> str:
        run = match.group(0)
        pieces: list[str] = []
        current: list[str] = []
        for char in run:
            try:
                char.encode("cp1251")
            except UnicodeEncodeError:
                if current:
                    pieces.append(decode_piece("".join(current)))
                    current = []
                pieces.append(char)
            else:
                current.append(char)
        if current:
            pieces.append(decode_piece("".join(current)))
        return "".join(pieces)

    return RUN.sub(replace, text), changed


def main() -> int:
    total = 0
    for pattern in sys.argv[1:]:
        for path in Path(".").glob(pattern):
            if not path.is_file():
                continue
            source = path.read_text(encoding="utf-8")
            fixed, changed = repair(source)
            if changed:
                path.write_text(fixed, encoding="utf-8")
                total += changed
                print(f"{path}: {changed} runs")
    print(f"repaired runs: {total}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
