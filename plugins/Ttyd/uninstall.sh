#!/bin/bash
set -eu
base=$(cd "$(dirname "$0")" && pwd)
[ "$base" != / ] && [ -f "$base/data/ttyd" ] || exit 1
service=/usr/ikuai/function/plugin_Ttyd
web=/usr/ikuai/www/plugins/Ttyd
if [ "$(readlink "$service")" = "$base/script/Ttyd.sh" ]; then
    "$service" Ttyd_stop >/dev/null 2>&1 || :
    rm -f "$service"
fi
if [ "$(readlink "$web")" = "$base/html" ]; then rm -f "$web"; fi
. /etc/mnt/plugins/configs/config.sh
if [ -n "${EXT_PLUGIN_IPK_DIR:-}" ]; then rm -f "$EXT_PLUGIN_IPK_DIR/Ttyd.ipk"; fi
case "$base" in */Ttyd) rm -rf -- "$base";; esac
