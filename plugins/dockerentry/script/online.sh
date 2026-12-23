#!/bin/bash
# One fixed Docker IPK, chosen by the build, never by request parameters.
# The router owns the job. Its only web interface is the plugin action handler.
set -u
umask 077
here=$(cd -P "$(dirname "$0")" && pwd) || exit 1
job=/tmp/ikplugin-dockerentry-job
config=/etc/mnt/plugins/configs/config.sh
engine_log=/tmp/iktmp/plugins/logs/docker-install.state
database=/etc/mnt/ikuai/docker.db
manifest=$here/download
loaded=0
reason=interrupted
stage='' stash='' child='' committed=no
old_dir=no new_dir=no old_cache=no new_cache=no ran_install=no
verified=no use_installed=no retry='' part=''
state() {
    printf '%s %s %s\n' "$1" "$loaded" "${2:-none}" > "$job/next" &&
        mv -f "$job/next" "$job/state"
}
fail() { reason=$1; exit 1; }
finish() {
    trap - EXIT TERM INT
    if [ -n "$child" ]; then
        kill "$child" 2>/dev/null || :
        wait "$child" 2>/dev/null || :
    fi
    # Roll back only the paths moved by this job, never an unrelated install.
    local keep_dir=no keep_cache=no
    if [ "$committed" = no ]; then
        if [ "$new_dir" = yes ]; then mv "$target" "$stage/failed" || keep_dir=yes; fi
        if [ "$old_dir" = yes ] && [ "$keep_dir" = no ]; then
            mv "$stage/previous" "$target" || keep_dir=yes
        fi
        if [ "$new_cache" = yes ]; then
            # Keep the verified file for a retry without disturbing rollback.
            mv "$cache" "$part" || keep_cache=yes
            if [ "$old_cache" = yes ]; then
                mv -f "$stash/previous" "$cache" || keep_cache=yes
            fi
        fi
        if [ "$ran_install" = yes ] && [ "$keep_dir$keep_cache" = nono ]; then
            if [ -f "$stage/old-state" ]; then
                cp "$stage/old-state" "$engine_log" || keep_dir=yes
            else
                rm -f "$engine_log"
            fi
        fi
    fi
    # Only retain a completed, verified download after a recoverable failure.
    # The hidden retry file is not an IPK discovered by the plugin loader.
    if [ "$committed" = no ] && [ "$verified" = yes ] && [ "$use_installed" = no ] &&
       [ "$keep_cache" = no ] && [ -f "$part" ] && [ ! -L "$part" ] &&
       [ -n "$retry" ] && [ ! -L "$retry" ] && [ ! -e "$retry" ]; then
        case "$reason" in
            install|space|cache|active|busy|interrupted)
                chmod 600 "$part" && mv "$part" "$retry" || : ;;
        esac
    fi
    if [ -n "$stage" ] && [ "$keep_dir" = no ]; then rm -rf -- "$stage"; fi
    if [ -n "$stash" ] && [ "$keep_cache" = no ]; then rm -rf -- "$stash"; fi
    case "$reason" in
        done|cancelled) state "$reason" ;;
        *) state error "$reason" ;;
    esac
}

# Recheck both the service and installation ownership immediately before
# activation. A preflight made by a browser can be out of date by then.
check_target() {
    local engine running version meta=$target/html/metadata.json
    [ -d "$root" ] && [ "$root/dockerentry/script" -ef "$here" ] || fail changed
    engine=$(docker_engine_state "$target") || fail conflict
    case "$engine" in
        running) fail active ;;
        free|empty|owned) ;;
        *) fail conflict ;;
    esac
    if [ -s "$engine_log" ] && [ "$(cat "$engine_log")" = installing ]; then
        local since
        since=$(stat -c %Y "$engine_log") || fail busy
        (( $(date +%s)-since > 300 )) || fail busy
    fi
    if [ -e "$target" ]; then
        [ "$engine" = owned ] && [ -f "$meta" ] && [ ! -L "$meta" ] || fail conflict
        version=$(jq -r 'select(.name=="docker" and .type=="external" and .manufacturer=="plugins_v4") | .version' "$meta") || fail conflict
        case "$version" in 1.1.23|1.1.24|1.1.25|1.1.26|"$want") ;; *) fail conflict ;; esac
    else
        [ "$engine" != owned ] || fail conflict
    fi
    if [ -s "$database" ]; then
        running=$(sqlite3 "$database" 'SELECT enabled FROM global WHERE id=1;') || fail conflict
        [ "$running" = no ] || fail active
    fi
    if [ "$inmem" = yes ]; then
        [ ! -L "$cache" ] && { [ ! -e "$cache" ] || [ -f "$cache" ]; } || fail conflict
    fi
}
identity() {
    local f
    # Initialisation can rewrite identical configuration files. Compare
    # content and storage/ownership, independent of inode or timestamp churn.
    # A same-size edit in the same second must also stop activation.
    for f in "$config" "$manifest" "$here/online.sh"; do
        [ -f "$f" ] && [ ! -L "$f" ] || return 1
        stat -c '%d:%a:%u:%g' "$f" || return 1
        sha256sum "$f" || return 1
    done
    # Keep the stricter replacement check for the live installation.
    for f in "$target/html/metadata.json" "$cache"; do
        if [ -f "$f" ]; then stat -c '%d:%i:%s:%Y' "$f" || return 1; else echo none; fi
    done
}
capacity() {
    local available
    available=$(df -Pk "$1" | awk 'END{print $(NF-2)}') || fail space
    [[ "$available" =~ ^[0-9]+$ ]] && ((available >= $2)) || fail space
}
download_file() {
    local url="https://baby666666.github.io/plugins_v4/ipk/$filename"
    # Never follow redirects or use a URL from the browser. Also enforce a
    # file limit for older curl versions and servers without Content-Length.
    ulimit -f "$(((bytes+1023)/1024))" || return 1
    exec "$client" -q -fsS --proto '=https' --tlsv1.2 --max-redirs 0 \
        --connect-timeout 12 --max-time 1800 --speed-limit 1024 --speed-time 90 \
        --max-filesize "$bytes" -o "$part" "$url"
}
download() {
    local rc=0 n
    [ -x "$client" ] || client=$(command -v curl) || fail unsupported
    state downloading || fail space
    download_file 9>&- &
    child=$!
    while kill -0 "$child" 2>/dev/null; do
        [ ! -e "$job/cancel" ] || fail cancelled
        if [ -f "$part" ]; then
            n=$(stat -c %s "$part") || fail network
            [[ "$n" =~ ^[0-9]+$ ]] && ((n<=bytes)) || fail size
            if [ "$n" != "$loaded" ]; then loaded=$n; state downloading || fail space; fi
        fi
        sleep 1
    done
    wait "$child" || rc=$?
    child=''
    [ ! -e "$job/cancel" ] || fail cancelled
    case "$rc" in
        0) ;;
        5|6) fail dns ;;
        22) fail source ;;
        23) fail space ;;
        28) fail timeout ;;
        35) fail tls ;;
        60|77) fail certificate ;;
        63|153) fail size ;;
        *) fail network ;;
    esac
    loaded=$(stat -c %s "$part") || fail network
    [ "$loaded" = "$bytes" ] || fail size
    state verifying || fail space
    [ ! -e "$job/cancel" ] || fail cancelled
    valid_package || fail hash
    verified=yes
}
valid_package() {
    local actual
    [ -f "$part" ] && [ ! -L "$part" ] && [ "$(stat -c %s "$part")" = "$bytes" ] || return 1
    actual=$(sha256sum "$part") || return 1
    [ "${actual%% *}" = "$expected" ]
}

obtain_package() {
    # A retry file is private to the helper. Move it into the private staging
    # area before reading. Never accept paths or hashes supplied by a browser.
    if [ -f "$retry" ] && [ ! -L "$retry" ]; then
        state rechecking || fail space
        mv "$retry" "$part" || fail cache
        if valid_package; then
            verified=yes
            loaded=$bytes
            return
        fi
        rm -f "$part" || fail cache
    fi
    # On in-memory installations a verified persistent IPK is sufficient for
    # repair. Preserve the original at its boot location throughout the job.
    if [ "$inmem" = yes ]; then
        capacity "$store" "$((packed+1024))"
        if [ -f "$cache" ] && [ ! -L "$cache" ] && [ "$(stat -c %s "$cache")" = "$bytes" ]; then
            state rechecking || fail space
            cp "$cache" "$part" || fail space
            if valid_package; then
                use_installed=yes
                verified=yes
                loaded=$bytes
                return
            fi
            rm -f "$part" || fail cache
        fi
    fi
    capacity "$root" "$full_need"
    download
}

activate() {
    local rc=0
    state installing || fail space
    (umask 022; tar -xzf "$part" -C "$stage/docker") || fail install
    [ "$(jq -r 'select(.name=="docker" and .type=="external" and .manufacturer=="plugins_v4") | .version' \
        "$stage/docker/html/metadata.json")" = "$want" ] || fail install
    # Prepare in a sibling directory. The live files stay usable even when
    # decompression runs out of memory or there is an interrupted transfer.
    bash "$stage/docker/script/prepare_engine.sh" "$stage/docker" || rc=$?
    [ "$rc" != 10 ] || fail space
    [ "$rc" = 0 ] || fail install
    local current
    current=$(identity) || fail changed
    [ "$current" = "$before" ] || fail changed
    check_target
    if [ -f "$engine_log" ]; then cp "$engine_log" "$stage/old-state" || fail space; fi
    # Cancellation is restricted to the transfer. Preserve a valid boot package
    # until publication even on a volume without hard-link support.
    trap '' INT TERM
    if [ "$inmem" = yes ] && [ "$use_installed" = no ]; then
        if [ -f "$cache" ]; then
            ln "$cache" "$stash/previous" 2>/dev/null ||
                cp "$cache" "$stash/previous" || fail cache
            old_cache=yes
        fi
        chmod 644 "$part" || fail cache
        mv -f "$part" "$cache" || fail cache
        new_cache=yes
    fi
    if [ -d "$target" ]; then mv "$target" "$stage/previous" || fail install; old_dir=yes; fi
    mv "$stage/docker" "$target" || fail install
    new_dir=yes
    # Normal plugin lifecycle entry. Never let the engine inherit our lock.
    ran_install=yes
    (trap - INT TERM HUP; umask 022; bash "$target/install.sh" new) 9>&- || fail install
    [ "$(cat "$engine_log")" = ready ] || fail install
    committed=yes
    reason=done
}
run() {
    trap finish EXIT
    trap 'fail interrupted' INT TERM
    . "$config" && . "$here/paths.sh" || fail unsupported
    root=${EXT_PLUGIN_INSTALL_DIR:-}
    inmem=${EXT_PLUGIN_RUN_INMEM:-}
    store=${EXT_PLUGIN_IPK_DIR:-}
    case "$root" in /*/?*) ;; *) fail unsupported ;; esac
    case "$inmem" in yes|no) ;; *) fail unsupported ;; esac
    if [ "$inmem" = yes ]; then
        [[ "$store" = /*/?* && -d "$store" ]] || fail cache
    fi
    target=$root/docker
    cache=$store/docker.ipk
    client=/usr/sbin/native-curl
    read -r bytes raw < "$here/requirements" || fail unsupported
    [[ "$bytes" =~ ^[1-9][0-9]{0,8}$ && "$raw" =~ ^[1-9][0-9]{0,8}$ ]] || fail unsupported
    local recorded
    read -r filename want recorded expected < "$manifest" || fail unsupported
    [[ "$recorded" = "$bytes" && "$filename" =~ ^plugin-docker-x86_64-v[0-9]+\.[0-9]+\.[0-9]+-Build[0-9]{12}\.ipk$ &&
       "$filename" = plugin-docker-x86_64-v"$want"-Build* && "$expected" =~ ^[0-9a-f]{64}$ ]] || fail unsupported
    check_target
    before=$(identity) || fail changed
    local packed=$(((bytes+1023)/1024)) full=$(((raw+1023)/1024))
    local need=$((full+packed+8192))
    if [ "$inmem" != yes ]; then
        need=$((need+packed))
    elif [ "$(stat -c %d "$root")" = "$(stat -c %d "$store")" ]; then
        need=$((need+packed+1024))
    fi
    local full_need=$need
    if [ "$inmem" = yes ]; then retry=$store/.dockerentry-ready; else retry=$here/.dockerentry-ready; fi
    if [ -f "$retry" ] && [ ! -L "$retry" ] && [ "$(stat -c %s "$retry")" = "$bytes" ]; then
        need=$((full+packed+8192))
    fi
    capacity "$root" "$need"
    stage=$(mktemp -d "$root/.docker-stage.XXXXXX") || fail space
    (umask 022; mkdir "$stage/docker") || fail space
    if [ "$inmem" = yes ]; then
        stash=$(mktemp -d "$store/.docker-download.XXXXXX") || fail cache
        part=$stash/package.part
    else
        part=$stage/package.part
    fi
    obtain_package
    check_target
    activate
}
# This script is executed by start/stop, never sourced by the action dispatcher.
if [ ! -d "$job" ]; then mkdir -m 700 "$job" || [ -d "$job" ] || exit 1; fi
[ -O "$job" ] && [ ! -L "$job" ] && [ "$(stat -c %a "$job")" = 700 ] || exit 1
case "${1:-}" in
    start)
        # Calls racing the same button attach to the single running job.
        exec 9>"$job/lock" || exit 1
        flock -x -n 9 || exit 0
        rm -f "$job/cancel"
        state checking || exit 1
        (trap '' HUP; run) </dev/null >/dev/null 2>&1 &
        ;;
    stop)
        read -r current _ < "$job/state" || exit 1
        if [ "$current" = downloading ]; then : > "$job/cancel"; fi
        ;;
    *) exit 1 ;;
esac
