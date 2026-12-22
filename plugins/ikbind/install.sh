#!/bin/bash
set -eu
export PATH=/usr/sbin:/usr/bin:/sbin:/bin
root=$(cd "$(dirname "$0")" && pwd -P)
case "$root" in */ikbind) ;; *) exit 2;; esac
case "${1:-}" in new|boot|upgrade|null|reinstall) ;; *) exit 2;; esac
test "$(uname -m)" = x86_64
test -r /etc/mnt/plugins/configs/config.sh
test -d /usr/ikuai/www/plugins
test -d /usr/ikuai/function
test -x "$root/bin/ikbind"
link_own(){
 if [ -L "$2" ];then
  test "$(readlink "$2")" = "$1" || { echo "入口冲突，未覆盖"; return 1; }
 elif [ -e "$2" ];then echo "已有同名入口"; return 1
 else ln -s "$1" "$2";fi
}
link_own "$root/html" /usr/ikuai/www/plugins/ikbind
link_own "$root/script/service.sh" /usr/ikuai/function/plugin_ikbind
"$root/bin/ikbind" boot >/dev/null || echo '请立即隔离受管终端并在插件管理中检查防火墙和内核' >&2
touch /tmp/iktmp/plugins/ikbind_installed
