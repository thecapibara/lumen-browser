#!/usr/bin/env python3
"""Download and combine EasyList + EasyPrivacy filter lists for Lumen Shield."""

import argparse
import sys
import urllib.request
from pathlib import Path

LISTS = {
    "easylist.txt": "https://easylist.to/easylist/easylist.txt",
    "easyprivacy.txt": "https://easylist.to/easylist/easyprivacy.txt",
}


def main() -> int:
    parser = argparse.ArgumentParser(description="Update Lumen Shield filter lists")
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Print filter URLs and target paths without downloading",
    )
    args = parser.parse_args()

    root = Path(__file__).resolve().parent.parent
    filters_dir = root / ".lumen-filters"
    combined_path = filters_dir / "lumen-combined.txt"

    if args.dry_run:
        print(f"[dry-run] Target dir: {filters_dir}")
        for name, url in LISTS.items():
            print(f"[dry-run] {name} <- {url}")
        print(f"[dry-run] Combined output: {combined_path}")
        return 0

    filters_dir.mkdir(parents=True, exist_ok=True)
    parts = ["! Lumen Shield Combined Filter List\n"]

    for name, url in LISTS.items():
        dst = filters_dir / name
        print(f"Downloading {url} -> {dst}")
        urllib.request.urlretrieve(url, dst)
        parts.append(dst.read_text(encoding="utf-8", errors="ignore"))
        parts.append("\n")

    combined_path.write_text("".join(parts), encoding="utf-8")
    print(f"Wrote combined filter list: {combined_path}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
