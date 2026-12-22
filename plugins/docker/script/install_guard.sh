#!/bin/bash
# The firmware stages the upload and extracts it before running install.sh.
# Check both the boot copy (when enabled) and the actual running binaries.
docker_cache_valid()
{
    local ipk expected actual
    [ "$EXT_PLUGIN_RUN_INMEM" = yes ] || return 0
    [ -n "$EXT_PLUGIN_IPK_DIR" ] || return 1
    ipk="$EXT_PLUGIN_IPK_DIR/docker.ipk"
    [ -f "$ipk" ] && [ -s "$ipk" ] && [ ! -L "$ipk" ] || return 1
    [ -s "$INSTALL_DIR/script/engine.sha256" ] && [ ! -L "$INSTALL_DIR/script/engine.sha256" ] || return 1
    expected=$(cat "$INSTALL_DIR/script/engine.sha256") || return 1
    # Some tar implementations stop at the first end block. Drain padding
    # so gzip checks its trailer and CRC, using a single streaming read.
    actual=$(
        set -o pipefail
        gzip -dc "$ipk" 2>/dev/null | {
            tar -xOf - ./script/engine.sha256 2>/dev/null
            result=$?
            cat >/dev/null || exit 1
            exit "$result"
        }
    ) || return 1
    [ -n "$actual" ] && [ "$actual" = "$expected" ]
}

docker_files_valid()
{
    local list="$INSTALL_DIR/script/engine.sha256" files line hash name seen=' ' path computed
    [ -s "$list" ] && [ ! -L "$list" ] && [ -d "$INSTALL_DIR/bin" ] && [ ! -L "$INSTALL_DIR/bin" ] || return 1
    files=$(docker_component_names)
    while IFS= read -r line || [ -n "$line" ]; do
        hash=${line%% *}
        name=${line##*/}
        [[ "$hash" =~ ^[0-9a-f]{64}$ ]] && [ "$line" = "$hash  bin/$name" ] || return 1
        [[ "$name" =~ ^[a-z0-9-]+$ ]] || return 1
        case " $files " in *" $name "*) ;; *) return 1 ;; esac
        case "$seen" in *" $name "*) return 1 ;; esac
        seen="$seen$name "
        path="$INSTALL_DIR/bin/$name"
        [ -f "$path" ] && [ -s "$path" ] && [ ! -L "$path" ] || return 1
        computed=$(sha256sum "$path") || return 1
        [ "${computed%% *}" = "$hash" ] || return 1
    done < "$list"
    for name in $files; do
        case "$seen" in *" $name "*) ;; *) return 1 ;; esac
    done
    return 0
}
