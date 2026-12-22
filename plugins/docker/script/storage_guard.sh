#!/bin/bash
# Validate the host's ordinary-storage links without changing Docker's files.
# Return failure if the source no longer resolves under the selected disk.
__docker_disk()
{
    local disk="$1" target
    case "$disk" in ''|.|..|*/*) return 1 ;; esac
    [ -L "/etc/disk_user/$disk" ] || return 1
    target=$(readlink -f "/etc/disk_user/$disk") || return 1
    case "$target" in /etc/disk/*|/etc/disk[0-9]*|/etc/disk_mount/*) ;; *) return 1 ;; esac
    [ -d "$target" ] || return 1
    printf '%s\n' "$target"
}

__docker_source()
{
    local path="$1" base disk actual
    case "$path" in /etc/disk_user/*) ;; *) return 1 ;; esac
    case "$path" in *..*|*$'\n'*|*$'\r'*) return 1 ;; esac
    disk=${path#/etc/disk_user/}
    base=$(__docker_disk "${disk%%/*}") || return 1
    [ -e "$path" ] || return 1
    actual=$(readlink -f "$path") || return 1
    case "$actual" in "$base"|"$base"/*) return 0 ;; *) return 1 ;; esac
}

__docker_validate_config()
{
    local dir="$1" allowed sources src
    [ -d "$dir" ] && [ ! -L "$dir" ] || return 1
    [ -f "$dir/hostconfig.json" ] && [ ! -L "$dir/hostconfig.json" ] || return 1
    [ -f "$dir/config.v2.json" ] && [ ! -L "$dir/config.v2.json" ] || return 1
    allowed=$(jq -r '(.Privileged == false and .CapAdd == null)' "$dir/hostconfig.json") || return 1
    [ "$allowed" = true ] || return 1
    sources=$(jq -r '(.MountPoints // {}) | .[] | .Source' "$dir/config.v2.json") || return 1
    if [ -n "$sources" ]; then
        while IFS= read -r src; do
            __docker_source "$src" || return 1
        done <<< "$sources"
    fi
    return 0
}
