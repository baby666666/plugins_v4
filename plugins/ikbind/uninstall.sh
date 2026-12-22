#!/bin/bash
set -eu
export PATH=/usr/sbin:/usr/bin:/sbin:/bin
root=$(cd "$(dirname "$0")" && pwd -P)
. /etc/mnt/plugins/configs/config.sh
[ "$root" = "$(cd "$EXT_PLUGIN_INSTALL_DIR/ikbind" && pwd -P)" ] || exit 2
"$root/bin/ikbind" uninstall >/dev/null || { echo "请先隔离终端并在插件里解除管控";exit 1; }
unlink_own(){ if [ -L "$2" ] && [ "$(readlink "$2")" = "$1" ];then rm -f "$2";fi; }
unlink_own "$root/html" /usr/ikuai/www/plugins/ikbind
unlink_own "$root/script/service.sh" /usr/ikuai/function/plugin_ikbind
case "${EXT_PLUGIN_IPK_DIR:-}" in /*) rm -f "$EXT_PLUGIN_IPK_DIR/ikbind.ipk";; esac
rm -f /tmp/iktmp/plugins/ikbind_installed
rm -f "$root"/html/{app.js,style.css,index.html,metadata.json,logo.png} "$root/bin/ikbind" "$root/script/service.sh" "$root/install.sh" "$root/uninstall.sh" "$root/LICENSE" "$root/COPYING" "$root/NOTICE"
rmdir "$root/html" "$root/bin" "$root/script" "$root" /etc/mnt/plugins/configs/ikbind 2>/dev/null || :
