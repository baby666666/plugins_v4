#!/bin/bash /etc/ikcommon
PLUGIN_NAME="nps"
. /etc/mnt/plugins/configs/config.sh

# NPS 0.26.41 embeds its dashboard. Keep the configuration on the persistent
# volume and never place a copy or a symlink under the router's document root.
nps_dir="${EXT_PLUGIN_CONFIG_DIR:?}/nps"
nps_conf="$nps_dir/nps.conf"
nps_bin="${EXT_PLUGIN_INSTALL_DIR:?}/nps/bin/nps"

nps_field() {
    [ -f "$nps_conf" ] || return 0
    awk -v field="$1" '$0 ~ "^[[:space:]]*" field "[[:space:]]*=" {
        sub(/^[^=]*=[[:space:]]*/, ""); sub(/[[:space:]]*$/, ""); print; exit
    }' "$nps_conf"
}

nps_valid() {
    [ -s "$1" ] && awk '
        /^[[:space:]]*web_username[[:space:]]*=[[:space:]]*[^[:space:]#;]/ {user=1}
        /^[[:space:]]*web_password[[:space:]]*=[[:space:]]*[^[:space:]#;]/ {pwd=1}
        /^[[:space:]]*bridge_port[[:space:]]*=[[:space:]]*[0-9]+[[:space:]]*$/ {
            sub(/^[^=]*=/,""); port=$0+0
        }
        /^[[:space:]]*web_port[[:space:]]*=[[:space:]]*[0-9]+[[:space:]]*$/ {
            sub(/^[^=]*=/,""); web=$0+0; present=1
        }
        END {exit !(port>0 && port<=65535 && present && (!web || (web<=65535 && web!=port && user && pwd)))}
    ' "$1"
}

start() {
    [ -x "$nps_bin" ] && nps_valid "$nps_conf" || return 1
    killall -q -0 nps && return 0
    (
        umask 077
        mkdir -p /tmp/app/nps || exit 1
        cd /tmp/app/nps || exit 1
        ln -sfn "$nps_dir" conf || exit 1
        exec "$nps_bin" -conf_path=/tmp/app/nps
    ) </dev/null >/dev/null 2>&1 &
}

nps_start() {
    if killall -q -0 nps; then stop; else start; fi
}

stop() {
    killall -q nps 2>/dev/null || true
}

nps_replace() {
    if nps_valid "$1" && chmod 600 "$1" && mv -f "$1" "$nps_conf"; then
        return 0
    fi
    rm -f "$1"
    return 1
}

# Import and save do not implicitly enable a service.
config() {
    local upload=/tmp/iktmp/import/file tmp
    [ -f "$upload" ] && [ ! -L "$upload" ] && [ "$(wc -c < "$upload")" -lt 524288 ] || return 1
    tmp=$(mktemp "$nps_dir/.import.XXXXXX") || return 1
    if ! tr -d '\r' < "$upload" > "$tmp"; then rm -f "$tmp"; return 1; fi
    nps_replace "$tmp" || return 1
    rm -f "$upload"
}

update_config() {
    local param tmp input=/dev/null web_ip='' bridge_port='' web_username='' web_password='' web_port=''
    for param in "$@"; do
        case "$param" in
            web_ip=*) web_ip="${param#*=}" ;;
            bridge_port=*) bridge_port="${param#*=}" ;;
            web_username=*) web_username="${param#*=}" ;;
            web_password=*) web_password="${param#*=}" ;;
            web_port=*) web_port="${param#*=}" ;;
        esac
    done
    [[ $bridge_port =~ ^[1-9][0-9]{0,4}$ && $web_port =~ ^[1-9][0-9]{0,4}$ ]] || return 1
    [ "$bridge_port" -le 65535 ] && [ "$web_port" -le 65535 ] && [ "$bridge_port" != "$web_port" ] || return 1
    [ -n "$web_username" ] || return 1
    case "$web_username$web_password" in *$'\n'*|*$'\r'*) return 1;; esac
    if [ -f "$nps_conf" ]; then input="$nps_conf"; else [ -n "$web_password" ] || return 1; fi
    # Limit the first interactive setup to a local management address.
    # Preserve existing settings in a user-provided configuration.
    if [ "$input" = /dev/null ]; then
        printf '%s\n' "$web_ip" | awk -F'[.]' '
            NR!=1 || NF!=4 {exit 1}
            {for (i=1;i<=4;i++) if ($i !~ /^[0-9]+$/ || $i>255 || length($i)>3) exit 1}
            !($1==10 || ($1==192 && $2==168) || ($1==172 && $2>=16 && $2<32)) {exit 1}
        ' || return 1
    fi
    tmp=$(mktemp "$nps_dir/.edit.XXXXXX") || return 1
    if ! (
        umask 077
        if [ "$input" = /dev/null ]; then
            printf '%s\n' 'appname=nps' 'runmode=pro' 'bridge_type=tcp' "web_ip=$web_ip" 'disconnect_timeout=60'
        else
            awk -v replace="$([ -n "$web_password" ] && echo 1 || echo 0)" '
                /^[[:space:]]*(web_username|bridge_port|web_port)[[:space:]]*=/ {next}
                /^[[:space:]]*web_password[[:space:]]*=/ && replace {next}
                {print}
            ' "$input" || exit 1
        fi
        printf 'bridge_port=%s\nweb_port=%s\nweb_username=%s\n' "$bridge_port" "$web_port" "$web_username"
        if [ -n "$web_password" ]; then printf 'web_password=%s\n' "$web_password"; fi
    ) > "$tmp"; then rm -f "$tmp"; return 1; fi
    nps_replace "$tmp"
}

show() {
    Show __json_result__
}

__show_status() {
    local status=0 npsweb=0 web_port bridge_port web_username configured=0
    killall -q -0 nps && status=1
    if [ -f "$nps_conf" ]; then
        web_port=$(nps_field web_port)
        bridge_port=$(nps_field bridge_port)
        web_username=$(nps_field web_username)
        [[ $web_port =~ ^[0-9]+$ ]] && npsweb=$web_port
        nps_valid "$nps_conf" && configured=1
    fi
    json_append __json_result__ status:int
    json_append __json_result__ configured:int
    json_append __json_result__ npsweb:int
    json_append __json_result__ web_username:str
    json_append __json_result__ web_port:str
    json_append __json_result__ bridge_port:str
}

case "$1" in
    start) start ;;
    stop) stop ;;
esac
