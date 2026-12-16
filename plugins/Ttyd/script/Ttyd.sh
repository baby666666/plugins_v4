#!/bin/bash /etc/ikcommon
tt_dir=$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")
tt_bin=$(readlink -f "$tt_dir/../data/ttyd")
tt_pid="$tt_dir/../ttyd.pid"

tt_alive() {
    [ -r "$tt_pid" ] || return 1
    read -r tt_id <"$tt_pid" || return 1
    case "$tt_id" in ''|*[!0-9]*) return 1;; esac
    [ -n "$tt_bin" ] && [ "$(readlink "/proc/$tt_id/exe")" = "$tt_bin" ]
}
Ttyd_start() {
    tt_alive && return 0
    [ -x "$tt_bin" ] || return 1
    # Only the local loopback interface. No default credentials or direct shell.
    if [ -x /bin/login ]; then
        "$tt_bin" -i lo -p 2222 -O -W /bin/login </dev/null >/dev/null 2>&1 &
    else
        "$tt_bin" -i lo -p 2222 -O uptime </dev/null >/dev/null 2>&1 &
    fi
    echo "$!" >"$tt_pid"
    sleep 1
    tt_alive
}
Ttyd_stop() {
    if tt_alive; then kill "$tt_id" || return 1; fi
    rm -f "$tt_pid"
}
show() { Show __json_result__; }
__show_status() {
    local status=0 interactive=0
    tt_alive && status=1
    [ -x /bin/login ] && interactive=1
    json_append __json_result__ status:int
    json_append __json_result__ interactive:int
}
