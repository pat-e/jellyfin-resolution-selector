#!/usr/bin/env python3
"""Add or replace the release described by build.yaml in manifest.json.

Usage: scripts/update_manifest.py <zip>
"""
import hashlib
import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
REPOSITORY = "https://github.com/pat-e/jellyfin-resolution-selector"


def main() -> None:
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    archive = Path(sys.argv[1])

    build = (ROOT / "build.yaml").read_text(encoding="utf-8")

    def field(name: str) -> str:
        match = re.search(rf'^{name}: "(.+)"$', build, re.M)
        if not match:
            sys.exit(f"build.yaml has no {name}")
        return match.group(1)

    # The changelog is the last key, written as a folded block.
    changelog = re.search(r"^changelog: >\n((?:[ ]+.*\n?|\n)+)", build, re.M)
    version = field("version")
    if f"_{version}.zip" not in archive.name:
        sys.exit(f"{archive.name} is not version {version}")

    entry = {
        "version": version,
        "changelog": " ".join(changelog.group(1).split()) if changelog else "",
        "targetAbi": field("targetAbi"),
        "sourceUrl": f"{REPOSITORY}/releases/download/v{version}/{archive.name}",
        "checksum": hashlib.md5(archive.read_bytes()).hexdigest(),
        "timestamp": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
    }

    path = ROOT / "manifest.json"
    manifest = json.loads(path.read_text(encoding="utf-8"))
    image_match = re.search(r'^imageUrl: "(.+)"$', build, re.M)
    if image_match:
        manifest[0]["imageUrl"] = image_match.group(1)
    versions = [entry] + [v for v in manifest[0]["versions"] if v["version"] != version]
    versions.sort(key=lambda v: tuple(map(int, v["version"].split("."))), reverse=True)
    manifest[0]["versions"] = versions
    path.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
