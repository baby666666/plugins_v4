#!/bin/bash
set -eu
export PATH=/usr/sbin:/usr/bin:/sbin:/bin
root=$(cd "$(dirname "$0")" && pwd -P)
. /etc/mnt/plugins/configs/config.sh
[ "$root" = "$(cd "$EXT_PLUGIN_INSTALL_DIR/lanroute" && pwd -P)" ] || exit 2
"$root/bin/lanroute" uninstall >/dev/null || { echo '规则未能安全移除，已保留插件和配置，请先核对原生分流规则。' >&2; exit 1; }
unlink_mine(){
 if [ -L "$2" ] && [ "$(readlink "$2")" = "$1" ];then rm -f "$2";fi
}
unlink_mine "$root/html" /usr/ikuai/www/plugins/lanroute
unlink_mine "$root/script/service.sh" /usr/ikuai/function/plugin_lanroute
case "$EXT_PLUGIN_IPK_DIR" in /*) rm -f "$EXT_PLUGIN_IPK_DIR/lanroute.ipk";; esac
rm -f /tmp/iktmp/plugins/lanroute_installed
rm -f "$root"/html/{app.js,bridge.js,style.css,index.html,metadata.json,logo.png} "$root/bin/lanroute" "$root/script/service.sh" "$root/install.sh" "$root/uninstall.sh"
rmdir "$root/html" "$root/bin" "$root/script" "$root" /etc/mnt/plugins/configs/lanroute 2>/dev/null || :
