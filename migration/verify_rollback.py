"""Record or verify selected child files without modifying the package."""

import argparse
import hashlib
import json
from pathlib import Path
import re
import sys

from .compare_overrides import (
    excluded_entry,
    read_snapshot,
    selected_source,
    snapshot_path,
    unique_keys,
)


def checksum(data):
    return hashlib.sha256(data).hexdigest()


def read_baseline():
    files = json.load(sys.stdin.buffer, object_pairs_hook=unique_keys)
    if not isinstance(files, dict) or not files:
        raise ValueError("Expected a non-empty baseline")
    for name, digest in files.items():
        path = Path(name)
        if (
            path.is_absolute()
            or path.as_posix() != name
            or not path.parts
            or any(excluded_entry(part) for part in path.parts)
            or not selected_source(path)
            or "\0" in name
            or not isinstance(digest, str)
            or not re.fullmatch("[0-9a-f]{64}", digest)
        ):
            raise ValueError("Invalid baseline entry")
    return files


def compare(before, after):
    differences = []
    for name in sorted(before.keys() | after.keys()):
        original = before.get(name)
        restored = after.get(name)
        if original == restored:
            continue
        if original is None:
            status = "added"
        elif restored is None:
            status = "missing"
        else:
            status = "changed"
        differences.append({
            "path": name,
            "status": status,
            "before": original,
            "after": restored,
        })
    return differences


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=("record", "verify"))
    parser.add_argument("child", type=snapshot_path)
    args = parser.parse_args()
    try:
        if args.mode == "record":
            files = read_snapshot(args.child, checksum)
            if not files:
                raise ValueError("No selected files for baseline")
            print(json.dumps(files, sort_keys=True))
            return 0

        before = read_baseline()
        after = read_snapshot(args.child, checksum)
        differences = compare(before, after)
        print(json.dumps({"matches": not differences, "differences": differences}))
        return int(bool(differences))
    except (OSError, ValueError, RecursionError) as error:
        parser.error(str(error))


if __name__ == "__main__":
    sys.exit(main())
