#!/bin/bash /etc/ikcommon
# Management calls are dispatched by iKuai, no additional HTTP port.
tt_dir=$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")
tt_bin=$(readlink -f "$tt_dir/../data/ttyd")
tt_run=/tmp/ikplugin-ttyd
tt_pid=$tt_run/ttyd.pid
tt_sock=$tt_run/backend.sock

tt_alive() {
    [ -r "$tt_pid" ] && [ -S "$tt_sock" ] || return 1
    read -r tt_id < "$tt_pid" || return 1
    case "$tt_id" in ''|0|1|*[!0-9]*) return 1;; esac
    [ "$(readlink "/proc/$tt_id/exe")" = "$tt_bin" ] &&
    tr '\000' '\n' < "/proc/$tt_id/cmdline" | grep -Fxq "$tt_sock"
}
tt_local_ready() {
    [ -x "$tt_dir/login.sh" ] && [ -x "$tt_dir/../data/terminal" ] &&
        { [ -x /bin/login ] || [ -x "$tt_dir/../data/busybox.static" ]; }
}
tt_native_port() {
    local port
    [ -x /usr/bin/dbclient ] && [ -f /etc/mnt/ikuai/config.db ] || return 1
    port=$(sqlite3 /etc/mnt/ikuai/config.db 'SELECT sshd_port FROM remote_control WHERE open_sshd=1 LIMIT 1;' 2>/dev/null) || return 1
    case "$port" in ''|*[!0-9]*) return 1;; esac
    [ "$port" -gt 0 ] && [ "$port" -le 65535 ] || return 1
    printf '%s' "$port"
}
Ttyd_start() {
    tt_alive && return 0
    [ -x "$tt_bin" ] && [ -x "$tt_dir/login.sh" ] || return 1
    umask 077
    if ! mkdir -m 700 "$tt_run" 2>/dev/null; then
        [ -d "$tt_run" ] && [ ! -L "$tt_run" ] && [ -O "$tt_run" ] || return 1
        chmod 700 "$tt_run" || return 1
    fi
    [ ! -S "$tt_sock" ] || rm -f "$tt_sock"
    env -i PATH=/usr/sbin:/usr/bin:/sbin:/bin HOME="$tt_run" TERM=xterm-256color \
       "$tt_bin" -i "$tt_sock" -W -m 3 "$tt_dir/login.sh" </dev/null >/dev/null 2>&1 &
    echo "$!" > "$tt_pid"
    sleep 1
    tt_alive
}
Ttyd_stop() {
    if tt_alive; then
        kill "$tt_id" || return 1
        sleep 1
        if tt_alive; then return 1; fi
    fi
    if [ -d "$tt_run" ] && [ ! -L "$tt_run" ] && [ -O "$tt_run" ]; then
        rm -f "$tt_pid" "$tt_sock"
        rmdir "$tt_run" 2>/dev/null || :
    fi
    return 0
}
show() { Show __json_result__; }
__show_status() {
    local status=0 interactive=0 port=0
    tt_alive && status=1
    tt_local_ready && interactive=1
    port=$(tt_native_port) || port=0
    json_append __json_result__ status:int
    json_append __json_result__ interactive:int
    json_append __json_result__ port:int
}
# The status panel uses only fixed, read-only system commands.
tt_read() {
    case "$1" in
        overview)
            uname -srmo
            date '+%F %T %Z'
            uptime
            printf '\n内存 (MiB)\n'
            free -m
            printf '\n磁盘\n'
            df -h | head -24
            ;;
        uptime) uptime ;;
        date) date '+%F %T %Z' ;;
        uname) uname -a ;;
        free) free -m ;;
        df) df -h ;;
        cpu) awk -F: '/^processor[ \t]+:/ {n++} /^model name[ \t]+:/ && !m {print $2;m=1} END {print "CPU threads: " n+0}' /proc/cpuinfo ;;
        ip) ip -o addr show | awk '$3=="inet" || $3=="inet6" {print $2, $3, $4}' ;;
        route) ip route show ;;
        net) cat /proc/net/dev ;;
        load) cat /proc/loadavg ;;
        ps)
            printf '%7s  %-6s  %s\n' PID STATE NAME
            awk '/^Name:/ {n=$2} /^State:/ {s=$2} /^Pid:/ {printf "%7d  %-6s  %s\n",$2,s,n}' /proc/[0-9]*/status 2>/dev/null | sort -n
            ;;
        *) return 1 ;;
    esac
}
__show_inspect() {
    local output='' ok=0
    if tt_alive; then
        case "$view" in
            overview|uptime|date|uname|free|df|cpu|ip|route|net|ps|load)
                output=$(tt_read "$view" 2>/dev/null | head -c 12288 | base64 | tr -d '\r\n')
                [ -n "$output" ] && ok=1
                ;;
        esac
    fi
    json_append __json_result__ ok:int
    json_append __json_result__ output:str
}


# RPC frames are binary records encoded as hex. Only the fixed local backend
# is reachable. The terminal authenticates independently using console login.
__show_terminal() {
    local frame='' ok=0
    case "$packet" in
        ''|*[!0-9a-f]*) ;;
        *)
            if [ "${#packet}" -le 3200 ] && tt_alive && tt_local_ready; then
                frame=$(printf '%s' "$packet" | "$tt_dir/../data/terminal" 2>/dev/null)
                if [ -n "$frame" ]; then ok=1; fi
            fi
            ;;
    esac
    json_append __json_result__ ok:int
    json_append __json_result__ frame:str
}
