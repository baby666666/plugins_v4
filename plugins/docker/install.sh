#!/bin/bash
INSTALL_DIR="$(cd "$(dirname "$0")" && pwd)" || exit 1
PLUGIN_NAME=docker
. /etc/mnt/plugins/configs/config.sh || exit 1

# 保留原有 API 名称，但不得接管或删除原生 Docker 的文件。
links()
{
    local action=$1 name
    "$action" "$INSTALL_DIR" /tmp/ikpkg/docker || return 1
    "$action" "$INSTALL_DIR/bin" /tmp/ikpkg/docker-bin || return 1
    "$action" /tmp/ikpkg/docker-bin/docker /usr/sbin/docker || return 1
    "$action" /tmp/ikpkg/docker/html /usr/ikuai/www/plugins/docker || return 1
    "$action" /tmp/ikpkg/docker/script/ikdocker.lua /usr/sbin/ikdocker || return 1
    for name in container image network server; do
        "$action" "/tmp/ikpkg/docker/script/docker_$name.sh" "/usr/ikuai/function/docker_$name" || return 1
    done
    "$action" ./install.sh "$INSTALL_DIR/uninstall.sh"
}

owned()
{
    [ -L "$2" ] && [ "$(readlink "$2")" = "$1" ]
}

available()
{
    if [ -e "$2" ] || [ -L "$2" ]; then
        owned "$@" || { echo "Docker 组件已存在，安装已取消：$2" >&2; return 1; }
    fi
}

create_link()
{
    owned "$@" || ln -s "$1" "$2"
}

drop_link()
{
    if owned "$@"; then rm -f "$2"; fi
}

install()
{
    links available || return 1
    if ! owned "$INSTALL_DIR" /tmp/ikpkg/docker && { [ -S /var/run/docker.sock ] || pidof dockerd >/dev/null; }; then
        echo "检测到其他 Docker 服务，安装已取消" >&2
        return 1
    fi
    mkdir -p /tmp/ikpkg /tmp/iktmp/plugins /usr/ikuai/www/plugins || return 1
    chmod +x "$INSTALL_DIR"/script/*.sh "$INSTALL_DIR"/script/ikdocker.lua "$INSTALL_DIR"/bin/* || return 1
    links create_link || return 1
    "$INSTALL_DIR/script/docker_server.sh" boot >/dev/null 2>&1 &
    touch /tmp/iktmp/plugins/docker_installed
}

uninstall()
{
    [ "${INSTALL_DIR##*/}" = docker ] || return 1
    if owned "$INSTALL_DIR" /tmp/ikpkg/docker; then
        "$INSTALL_DIR/script/docker_server.sh" __stop_dockerd || return 1
        links drop_link || return 1
    fi
    rm -f /tmp/iktmp/plugins/docker_installed
    [ -z "$EXT_PLUGIN_IPK_DIR" ] || rm -f "$EXT_PLUGIN_IPK_DIR/docker.ipk"
    [ -z "$EXT_PLUGIN_LOG_DIR" ] || rm -f "$EXT_PLUGIN_LOG_DIR/docker.log"
    # 保留工作磁盘中的镜像、容器和原有数据库。
    rm -rf "$INSTALL_DIR"
}

case "${0##*/}" in
    install.sh) install ;;
    uninstall.sh) uninstall ;;
    *) exit 1 ;;
esac

