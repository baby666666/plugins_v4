#!/bin/bash
set -eu
base=$(cd -P "$(dirname "$0")" && pwd)
web=/usr/ikuai/www/plugins/Ttyd
service=/usr/ikuai/function/plugin_Ttyd
# Never edit accounts or replace system executables.
chmod 755 "$base/data/busybox.static" "$base/data/ttyd" "$base/data/terminal" "$base/script/Ttyd.sh" "$base/script/login.sh" "$base/uninstall.sh"
for target in "$web" "$service"; do
    if [ -e "$target" ] && [ ! -L "$target" ]; then exit 1; fi
done
# 4.0.318 replaces the plugin directory before it invokes install.sh.
# An upgrade can leave 1.1.10 running after the old PID file has vanished.
# Match both the deleted executable of this install and the old arguments.
for id in $(pidof ttyd 2>/dev/null || :); do
    case "$id" in ''|0|1|*[!0-9]*) continue;; esac
    proc="/proc/$id"
    old=$(readlink "$proc/exe" 2>/dev/null || :)
    [ "$old" = "$base/data/ttyd (deleted)" ] || continue
    args=$(tr '\000' ' ' < "$proc/cmdline" 2>/dev/null || :)
    case "$args" in
        "$base/data/ttyd -i lo -p 2222 -O uptime "|"$base/data/ttyd -i lo -p 2222 -O -W /bin/login "|"$base/data/ttyd -i /tmp/ikplugin-ttyd/backend.sock -W -m 3 $base/script/login.sh ")
            if [ "$(readlink "$proc/exe" 2>/dev/null || :)" = "$old" ]; then
                kill "$id" 2>/dev/null || :
            fi
            ;;
    esac
done
ln -sfn "$base/html" "$web"
ln -sfn "$base/script/Ttyd.sh" "$service"
