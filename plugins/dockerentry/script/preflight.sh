#!/bin/bash /etc/ikcommon
# The normal administrator action endpoint takes no download parameters.
# The worker lives outside the web directory and accepts only fixed commands.
start()
{
    local script
    script=$(readlink -f "${BASH_SOURCE[0]}") || return 1
    bash "${script%/*}/online.sh" start
}

stop()
{
    local script
    script=$(readlink -f "${BASH_SOURCE[0]}") || return 1
    bash "${script%/*}/online.sh" stop
}

show()
{
    Show __json_result__
}

__entry_free()
{
    local dest=$1
    while [ ! -d "$dest" ]; do
        [ -n "$dest" ] && [ "$dest" != / ] || { echo -1; return; }
        dest=${dest%/*}
    done
    df -Pk "$dest" 2>/dev/null | awk 'END {if(NF>=5 && $(NF-2) ~ /^[0-9]+$/) print $(NF-2);else print -1}'
}

__entry_used()
{
    [ ! -L "$1" ] && [ -e "$1" ] || { echo 0; return; }
    du -sk "$1" 2>/dev/null | awk 'END {if($1 ~ /^[0-9]+$/) print $1;else print 0}'
}

__show_preflight()
{
    local script entry_root state_file ts now age bytes raw packed full old cache_dir old_cache
    local tmp_free_kb tmp_required_kb ipk_free_kb ipk_required_kb engine_state status_code=none
    . /etc/mnt/plugins/configs/config.sh || return 1
    script="$(readlink -f "${BASH_SOURCE[0]}")" || return 1
    entry_root=${script%/*}
    . "$entry_root/paths.sh" || return 1
    read -r bytes raw < "$entry_root/requirements" || return 1
    [[ "$bytes" =~ ^[1-9][0-9]{0,8}$ && "$raw" =~ ^[1-9][0-9]{0,8}$ ]] || return 1
    packed=$(( (bytes+1023)/1024 ))
    full=$(( (raw+1023)/1024 ))
    engine_state=$(docker_engine_state "$EXT_PLUGIN_INSTALL_DIR/docker") || return 1
    tmp_free_kb=$(__entry_free /tmp/iktmp/import)
    old=0
    case "$EXT_PLUGIN_INSTALL_DIR" in
        /tmp/*) old=$(__entry_used "$EXT_PLUGIN_INSTALL_DIR/docker") ;;
        *) full=0 ;;
    esac
    # The web server may retain a copy while the plugin manager streams the
    # uploaded file. The previous install is replaced only after upload.
    tmp_required_kb=$((full+packed-old))
    if ((tmp_required_kb < 3*packed-old)); then tmp_required_kb=$((3*packed-old)); fi
    if ((tmp_required_kb < 2*packed)); then tmp_required_kb=$((2*packed)); fi
    tmp_required_kb=$((tmp_required_kb+8192))
    cache_dir=$EXT_PLUGIN_IPK_DIR
    ipk_free_kb=$(__entry_free "$cache_dir")
    ipk_required_kb=0
    if [ "$EXT_PLUGIN_RUN_INMEM" = yes ]; then
        old_cache=$(__entry_used "$cache_dir/docker.ipk")
        ipk_required_kb=$((packed-old_cache+1024))
        if ((ipk_required_kb<0)); then ipk_required_kb=0; fi
    fi
    state_file=/tmp/iktmp/plugins/logs/docker-install.state
    if [ -f "$state_file" ] && [ ! -L "$state_file" ]; then
        read -r status_code < "$state_file" || status_code=none
        case "$status_code" in
            installing)
                now=$(date +%s)
                ts=$(stat -c %Y "$state_file" 2>/dev/null)
                if [[ "$now" =~ ^[0-9]+$ && "$ts" =~ ^[0-9]+$ ]]; then
                    age=$((now-ts))
                    if ((age>300)); then status_code=components; fi
                fi ;;
            ready|components|space|conflict|active|cache|compose|runtime) ;;
            *) status_code=none ;;
        esac
    fi
    # Online installation keeps the previous package and plugin until the
    # replacement succeeds. No HTTP upload file is needed in this mode.
    local online_free_kb online_required_kb online_cache_free_kb online_cache_required_kb
    online_free_kb=$(__entry_free "$EXT_PLUGIN_INSTALL_DIR")
    online_required_kb=$(( (raw+1023)/1024 + packed + 8192 ))
    online_cache_free_kb=$ipk_free_kb
    online_cache_required_kb=0
    local retry="$entry_root/.dockerentry-ready"
    if [ "$EXT_PLUGIN_RUN_INMEM" = yes ]; then retry="$cache_dir/.dockerentry-ready"; fi
    # Only size is needed for space accounting. The worker verifies the
    # complete digest inside a private staging directory before using it.
    if [ -f "$retry" ] && [ ! -L "$retry" ] && [ "$(stat -c %s "$retry")" = "$bytes" ]; then
        if [ "$EXT_PLUGIN_RUN_INMEM" = yes ]; then online_cache_required_kb=1024; fi
    elif [ "$EXT_PLUGIN_RUN_INMEM" != yes ]; then
        online_required_kb=$((online_required_kb+packed))
    elif [ "$(stat -c %d "$EXT_PLUGIN_INSTALL_DIR")" = "$(stat -c %d "$cache_dir")" ]; then
        online_required_kb=$((online_required_kb+packed+1024))
    else
        online_cache_required_kb=$((packed+1024))
    fi
    local job=/tmp/ikplugin-dockerentry-job online_status=idle online_bytes=0 online_error=none
    if [ -d "$job" ] && [ -O "$job" ] && [ ! -L "$job" ] && [ -f "$job/state" ]; then
        # Snapshot status while holding the job lock if the worker has left.
        # Active workers always publish via rename, so readers never block.
        local snapshot
        snapshot=$(
            exec 9>"$job/lock" || exit 1
            if flock -x -n 9; then
                read -r online_status online_bytes online_error < "$job/state" || exit 1
                case "$online_status" in
                    (checking|rechecking|downloading|verifying|installing)
                        online_status=error; online_error=interrupted ;;
                esac
                printf '%s %s %s\n' "$online_status" "$online_bytes" "$online_error"
            else
                cat "$job/state"
            fi
        ) || return 1
        read -r online_status online_bytes online_error <<< "$snapshot"
        [[ "$online_status" =~ ^[a-z]+$ && "$online_bytes" =~ ^[0-9]{1,9}$ && "$online_error" =~ ^[a-z]+$ ]] || return 1
    fi
    json_append __json_result__ tmp_free_kb:int tmp_required_kb:int ipk_free_kb:int ipk_required_kb:int \
        engine_state:str status_code:str online_status:str online_bytes:int online_error:str \
        online_free_kb:int online_required_kb:int online_cache_free_kb:int online_cache_required_kb:int
}
