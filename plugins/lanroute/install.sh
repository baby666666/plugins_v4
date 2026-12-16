#!/bin/bash
set -eu
export PATH=/usr/sbin:/usr/bin:/sbin:/bin
root=$(cd "$(dirname "$0")" && pwd -P)
case "$root" in */lanroute) ;; *) exit 2;; esac
case "${1:-}" in new|boot|upgrade|null|reinstall) ;; *) exit 2;; esac
test -r /etc/mnt/plugins/configs/config.sh
test -d /usr/ikuai/www/plugins
test -d /usr/ikuai/function
test -x "$root/bin/lanroute"
link_one(){
 if [ -L "$2" ];then
   test "$(readlink "$2")" = "$1" || { echo "入口已被占用，未覆盖"; return 1; }
 elif [ -e "$2" ];then
   echo "已有同名项目，未覆盖"
   return 1
 else
   ln -s "$1" "$2"
 fi
}
link_one "$root/html" /usr/ikuai/www/plugins/lanroute
link_one "$root/script/service.sh" /usr/ikuai/function/plugin_lanroute
"$root/bin/lanroute" boot >/dev/null
touch /tmp/iktmp/plugins/lanroute_installed
