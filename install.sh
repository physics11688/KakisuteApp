#!/usr/bin/env sh
# Install/update Kakisute from this checked-out source tree (no sudo needed).
set -eu

usage() {
    printf '%s\n' 'Usage: ./install.sh [--uninstall] [--bin-dir DIR]' \
        'Default: $HOME/.local/bin (or $XDG_BIN_HOME when set).' \
        'Re-run to update. Settings and drafts are never deleted.'
}
die() { printf 'Kakisute: %s\n' "$*" >&2; exit 1; }

bin_dir="$HOME/.local/bin"
if [ -n "${XDG_BIN_HOME:-}" ]; then bin_dir="$XDG_BIN_HOME"; fi
uninstall=0
while [ "$#" -gt 0 ]; do
    case "$1" in
        --uninstall) uninstall=1; shift ;;
        --bin-dir) [ "$#" -ge 2 ] || die "Missing directory"; bin_dir="$2"; shift 2 ;;
        --help|-h) usage; exit 0 ;;
        *) die "Unknown argument: $1" ;;
    esac
done
case "$bin_dir" in /*) ;; *) die "--bin-dir must be an absolute path";; esac
dest="$bin_dir/kakisute"
if [ "$uninstall" -eq 1 ]; then
    if [ -f "$dest" ] || [ -L "$dest" ]; then rm -f -- "$dest"; fi
    printf '%s\n' "Removed: $dest" "Settings and drafts preserved."
    exit 0
fi
case "$(uname -s)" in Darwin|Linux) ;; *) die "Supported OS: Linux/macOS";; esac
command -v go >/dev/null 2>&1 || die "Install Go 1.23 or later: https://go.dev/dl/"
root=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
[ -f "$root/go.mod" ] || die "go.mod not found; use the complete source checkout"
export GOTOOLCHAIN=local GOWORK=off GOFLAGS= CGO_ENABLED=0
unset GOOS GOARCH
version=$(go env GOVERSION)
case "$version" in go1.*) ;; *) die "Unsupported Go version: $version";; esac
minor=${version#go1.}; minor=${minor%%[!0-9]*}
[ -n "$minor" ] && [ "$minor" -ge 23 ] || die "Go 1.23 or later required (found $version)"
mkdir -p -- "$bin_dir"
tmp=$(mktemp "$bin_dir/.kakisute.XXXXXXXX")
trap 'rm -f -- "$tmp"' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
printf '%s\n' "Building Kakisute with $version..."
(cd "$root" && go build -trimpath -buildvcs=false -ldflags="-s -w" -o "$tmp" .)
chmod 755 "$tmp"
mv -f -- "$tmp" "$dest"
printf '%s\n' "Installed: $dest"
case ":$PATH:" in
    *":$bin_dir:"*) printf '%s\n' 'Start: kakisute' ;;
    *) printf '%s\n' "Start: \"$dest\"" "Add $bin_dir to your shell PATH to use the kakisute command." ;;
esac
printf '%s\n' 'Re-run this installer after git pull to update.'
