#!/bin/bash /etc/ikcommon
PLUGIN_NAME="frps"
. /etc/mnt/plugins/configs/config.sh

if [ ! -f /usr/bin/frps ]; then
    chmod +x $EXT_PLUGIN_INSTALL_DIR/$PLUGIN_NAME/bin/frps
    ln -fs $EXT_PLUGIN_INSTALL_DIR/$PLUGIN_NAME/bin/frps /usr/bin/frps
fi

# 读取某个键的值
# 参数: section 键名
CONFIG_FILE="$EXT_PLUGIN_CONFIG_DIR/frps/frps.ini"
read_ini_value() {
    local section=$1 key=$2
    [ -s "$CONFIG_FILE" ] || return 0
    awk -F' *= *' -v section="[$section]" -v key="$key" '
        $1 == section {found=1; next}
        found && $1 == key {print $2; exit}
        /^\[.*\]/ {found=0}
    ' "$CONFIG_FILE"
}


# Never generate a dashboard account. Existing private settings stay on disk.
start() {
    [ -s "$CONFIG_FILE" ] || return 1
    [ ! -f /tmp/frps_file.log ] || return 1
    killall -q -0 frps && return 0
    "$EXT_PLUGIN_INSTALL_DIR/frps/bin/frps" -c "$CONFIG_FILE" </dev/null >/dev/null 2>&1 &
}

frps_start() {
    if killall -q -0 frps; then stop; else start; fi
}

stop() {
    killall -q frps 2>/dev/null || true
}

disable() {
    stop
}

config() {
    local upload=/tmp/iktmp/import/file tmp
    [ -s "$upload" ] && [ ! -L "$upload" ] && [ "$(wc -c < "$upload")" -lt 524288 ] || return 1
    tmp=$(mktemp "$EXT_PLUGIN_CONFIG_DIR/frps/.import.XXXXXX") || return 1
    if tr -d '\r' < "$upload" > "$tmp" && [ -s "$tmp" ] && chmod 600 "$tmp" && mv -f "$tmp" "$CONFIG_FILE"; then
        rm -f "$upload"
        return 0
    fi
    rm -f "$tmp"
    return 1
}

show() {
    Show __json_result__
}

__show_status() {
    if killall -q -0 frps; then
        local status=1
    else
        local status=0
    fi

    if [ ! -f /usr/bin/frps ]; then
        local status=3
    fi

    if [ -f /tmp/frps_file.log ]; then
        local status=2
    fi
    json_append __json_result__ status:int
}

__show_config() {

    local configured=0
    [ -s "$CONFIG_FILE" ] && configured=1
    json_append __json_result__ configured:int
    local server_addr=$(read_ini_value "common" "server_addr")
    local server_port=$(read_ini_value "common" "bindPort")
    [ -n "$server_port" ] || server_port=$(read_ini_value "common" "bind_port")
    local admin_port=$(read_ini_value "common" "dashboard_port")
    local admin_user=$(read_ini_value "common" "dashboard_user")

    local version
    version=$("$EXT_PLUGIN_INSTALL_DIR/$PLUGIN_NAME/bin/$PLUGIN_NAME" -v 2>/dev/null)

    json_append __json_result__ server_addr:str
    json_append __json_result__ server_port:str
    json_append __json_result__ admin_user:str
    json_append __json_result__ admin_port:str
    json_append __json_result__ version:str

}

case "$1" in
start)
    start
    ;;
stop)
    stop
    ;;
*) ;;
esac
