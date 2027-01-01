#!/usr/bin/env bash
# Builds the release ZIP into dist/. Runs the .NET SDK in Docker when dotnet is not installed.
# The version comes from build.yaml.
set -euo pipefail

cd "$(dirname "$0")/../.."

name=Jellyfin.Plugin.ResolutionSelector
version="$(sed -n 's/^version: "\(.*\)"$/\1/p' build.yaml)"
if [[ ! "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
    echo "Version must look like 1.0.0.0, got '$version'" >&2
    exit 1
fi

publish=(dotnet publish "src/$name/$name.csproj" -c Release -o dist/publish "-p:Version=$version")
rm -rf dist
mkdir -p dist

if command -v dotnet >/dev/null; then
    "${publish[@]}"
else
    cache="${NUGET_CACHE:-$HOME/.nuget/packages}"
    mkdir -p "$cache" # Docker would create it as root
    docker run --rm -v "$PWD:/src" -w /src --user "$(id -u):$(id -g)" \
        -e HOME=/tmp -e DOTNET_NOLOGO=1 -e DOTNET_CLI_TELEMETRY_OPTOUT=1 \
        -e NUGET_PACKAGES=/nuget -v "$cache:/nuget" \
        mcr.microsoft.com/dotnet/sdk:10.0 "${publish[@]}"
fi

python3 - "dist/publish" "dist/${name}_${version}.zip" "$name.dll" <<'PY'
import os
import sys
import zipfile

publish, target, dll = sys.argv[1:]
found = sorted(os.listdir(publish))
# XML documentation is a by-product of the build. Anything else would be an unwanted dependency.
unexpected = [f for f in found if f not in (dll, dll[:-4] + ".xml")]
if dll not in found or unexpected:
    sys.exit(f"Unexpected publish output: {found}")

# A fixed timestamp keeps the ZIP identical for identical input.
info = zipfile.ZipInfo(dll, (1980, 1, 1, 0, 0, 0))
info.compress_type = zipfile.ZIP_DEFLATED
info.external_attr = 0o644 << 16
with open(os.path.join(publish, dll), "rb") as source, zipfile.ZipFile(target, "w") as archive:
    archive.writestr(info, source.read())
PY

md5sum "dist/${name}_${version}.zip"
