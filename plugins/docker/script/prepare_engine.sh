#!/bin/bash
# Run inside the newly unpacked plugin only. The firmware keeps the original
# IPK separately. Release each compressed member before expanding the next.
set -eu
root=$1
[ -d "$root" ] && [ ! -L "$root" ] && [ "${root##*/}" = docker ] || exit 1
cd "$root"
[ -d bin ] && [ ! -L bin ] && [ ! -L script/engine.sizes ] || exit 1
temp=
cleanup() {
    if [ -n "$temp" ]; then rm -f "$temp"; fi
}
trap cleanup EXIT
umask 022
count=0
while read -r bytes dest; do
    case "$dest" in
        bin/docker|bin/docker-compose|bin/docker-init|bin/docker-proxy|bin/dockerd|bin/containerd|bin/containerd-shim-runc-v2|bin/runc) ;;
        *) exit 1 ;;
    esac
    [[ "$bytes" =~ ^[1-9][0-9]{0,8}$ ]] || exit 1
    count=$((count+1))
    packed="$dest.xz"
    [ ! -L "$dest" ] && [ ! -L "$packed" ] || exit 1
    # ARM64 packages and repeated calls after a completed extraction have
    # regular binaries. The caller checks all eight installed SHA-256 hashes.
    if [ ! -f "$packed" ]; then
        [ -f "$dest" ] && [ "$(wc -c < "$dest")" -eq "$bytes" ] || exit 1
        continue
    fi
    [ ! -e "$dest" ] || [ -f "$dest" ] || exit 1
    free=$(df -Pk bin | awk 'END {print $(NF-2)}')
    if [[ "$free" =~ ^[0-9]+$ ]] && ((free < (bytes+1023)/1024+1024)); then
        exit 10
    fi
    temp=$(mktemp "bin/.unpack.XXXXXX")
    # The size manifest also caps how much a malformed stream can write.
    if ! (ulimit -f "$(((bytes+1023)/1024))" && xzcat "$packed" > "$temp"); then
        exit 1
    fi
    [ "$(wc -c < "$temp")" -eq "$bytes" ] || exit 1
    chmod 755 "$temp"
    mv -f "$temp" "$dest"
    temp=
    rm -f "$packed"
done < script/engine.sizes
[ "$count" -eq 8 ]
