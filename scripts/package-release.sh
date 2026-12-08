#!/usr/bin/env bash
set -euo pipefail

root="$(CDPATH='' cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
out="${1:-"$root/target/dist"}"
mkdir -p "$out"
out="$(CDPATH='' cd "$out" && pwd)"
cd "$root"

case "$(uname -s)-$(uname -m)" in
  Darwin-arm64) platform=macos-arm64 ;;
  Darwin-x86_64) platform=macos-x64 ;;
  Linux-aarch64) platform=linux-arm64 ;;
  Linux-x86_64) platform=linux-x64 ;;
  *) echo "Unsupported release platform" >&2; exit 1 ;;
esac

staging="$(mktemp -d)"
trap 'rm -rf "$staging"' EXIT
package="$staging/checkmatty"
mkdir "$package"

cargo build --locked --release --bin chess-tui --target-dir "$root/target"
install -m 755 target/release/chess-tui "$package/checkmatty-backend"
install -m 755 scripts/checkmatty "$package/checkmatty"
install -m 644 node_modules/tui/LICENSE "$package/TUI-LICENSE"
./node_modules/.bin/esbuild tui/main.ts --bundle --platform=node --target=node24 \
  --format=esm --outfile="$package/checkmatty.mjs"

tar -C "$staging" -czf "$out/checkmatty-$platform.tar.gz" checkmatty
