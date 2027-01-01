# Building and releasing

## Layout

| Path | Contents |
| --- | --- |
| `src/ResolutionSelector.slnx` | .NET solution file |
| `src/Jellyfin.Plugin.ResolutionSelector/` | Jellyfin plugin (`net10.0`), with the embedded browser client in `Web/` |
| `src/tests/` | Server tests (`xUnit`) and browser client tests (`node:test`) |
| `src/scripts/` | Packaging (`package.sh`) and manifest updater (`update_manifest.py`), used locally and by GitHub Actions |
| `docs/` | Documentation and player screenshot |
| `build.yaml` | Version, target ABI, and changelog |
| `manifest.json` | Repository manifest read by Jellyfin |

## Test

```bash
dotnet test src/ResolutionSelector.slnx
node --test src/tests/client.test.mjs
```

Without a local .NET 10 SDK (using Docker):

```bash
docker run --rm -v "$PWD:/src" -w /src mcr.microsoft.com/dotnet/sdk:10.0 dotnet test src/ResolutionSelector.slnx
```

## Package

```bash
src/scripts/package.sh
```

This builds a Release publish, verifies that the output contains only `Jellyfin.Plugin.ResolutionSelector.dll`, writes `dist/Jellyfin.Plugin.ResolutionSelector_<version>.zip`, and prints its MD5 checksum. It automatically falls back to Docker when `dotnet` is not installed locally.

To install a build manually, extract the DLL into its own folder inside Jellyfin's `plugins` directory and restart Jellyfin.

## Release

1. Update `version` and `changelog` in `build.yaml`, then commit and push to `main`.
2. Push the matching tag:

   ```bash
   git tag v1.0.0.0
   git push origin v1.0.0.0
   ```

   Or trigger the **Release** workflow manually via GitHub Actions (`workflow_dispatch`).

The workflow runs both test suites, builds the ZIP, creates the GitHub release with the ZIP asset, and commits the updated checksum to `manifest.json` on `main`.
