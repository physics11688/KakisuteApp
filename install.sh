#!/bin/sh
set -eu
dir="${XDG_BIN_HOME:-$HOME/.local/bin}"
case "${1:-}" in
  --uninstall) rm -f "$dir/kakisute-rust"; echo 'Removed Rust version; settings preserved.'; exit 0;;
  '') ;;
  *) echo 'Usage: ./install.sh [--uninstall]' >&2; exit 2;;
esac
root=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
(cd "$root" && cargo build --release)
mkdir -p "$dir"
tmp=$(mktemp "$dir/.kakisute-rust.XXXXXXXX")
trap 'rm -f "$tmp"' EXIT
cp "$root/target/release/KakisuteRust" "$tmp"
chmod 755 "$tmp"
mv -f "$tmp" "$dir/kakisute-rust"
printf 'Installed: %s\n' "$dir/kakisute-rust"
