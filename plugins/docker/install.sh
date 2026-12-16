#!/bin/bash
INSTALL_DIR="$(cd "$(dirname "$0")" && pwd)" || exit 1
PLUGIN_NAME=docker
. /etc/mnt/plugins/configs/config.sh || exit 1
CLI_DIR=/usr/local/lib/docker/cli-plugins

# Both runtime paths point to the same, complete plugin engine. Keep legacy
# targets intact on upgrade and never replace files or links owned elsewhere.
links()
{
    local action=$1 name
    "$action" "$INSTALL_DIR" /tmp/ikpkg/docker || return 1
    "$action" "$INSTALL_DIR/bin" /tmp/ikpkg/docker-bin || return 1
    "$action" "$INSTALL_DIR/bin" /tmp/ikpkg/container-bin || return 1
    "$action" /tmp/ikpkg/docker-bin/docker /usr/sbin/docker || return 1
    "$action" /tmp/ikpkg/container-bin/docker-compose /usr/sbin/docker-compose || return 1
    "$action" /tmp/ikpkg/container-bin/docker-compose "$CLI_DIR/docker-compose" || return 1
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
        owned "$@" || { echo "检测到已有 Docker 组件，未覆盖：$2" >&2; return 1; }
    fi
}

create_link()
{
    owned "$@" && return 0
    ln -s "$1" "$2" || return 1
    created_src+=("$1")
    created_dst+=("$2")
}

drop_link()
{
    if owned "$@"; then rm -f "$2"; fi
}

undo_links()
{
    local i
    for ((i=${#created_dst[@]}-1; i>=0; i--)); do
        drop_link "${created_src[i]}" "${created_dst[i]}"
    done
}

install()
{
    local name
    local -a created_src=() created_dst=()
    for name in docker docker-compose docker-proxy docker-init dockerd containerd containerd-shim-runc-v2 runc; do
        [ -s "$INSTALL_DIR/bin/$name" ] && [ ! -L "$INSTALL_DIR/bin/$name" ] || {
            echo "Docker 组件缺失：$name" >&2
            return 1
        }
    done
    links available || return 1
    chmod +x "$INSTALL_DIR"/script/*.sh "$INSTALL_DIR"/script/ikdocker.lua "$INSTALL_DIR"/bin/* || return 1
    if [ -S /var/run/docker.sock ] || pidof dockerd >/dev/null; then
        echo "Docker 服务正在运行。请停止现有容器和 Docker 服务后再安装或升级。" >&2
        return 1
    fi
    mkdir -p /tmp/ikpkg /tmp/iktmp/plugins /usr/ikuai/www/plugins "$CLI_DIR" || return 1
    links create_link || { undo_links; return 1; }
    if ! /usr/sbin/docker-compose version >/dev/null 2>&1 ||
        ! /usr/sbin/docker compose version >/dev/null 2>&1 ||
        ! /usr/sbin/ikdocker check_runtime >/dev/null 2>&1; then
        echo "Docker Compose 或本地 Docker 管理接口不可用，安装已取消" >&2
        undo_links
        return 1
    fi
    touch /tmp/iktmp/plugins/docker_installed || { undo_links; return 1; }
    "$INSTALL_DIR/script/docker_server.sh" boot </dev/null >/dev/null 2>&1 &
}

uninstall()
{
    [ -n "$EXT_PLUGIN_INSTALL_DIR" ] && [ "${INSTALL_DIR##*/}" = docker ] &&
        [ "$INSTALL_DIR" = "$(cd "$EXT_PLUGIN_INSTALL_DIR/docker" && pwd)" ] || return 1
    if owned "$INSTALL_DIR" /tmp/ikpkg/docker; then
        "$INSTALL_DIR/script/docker_server.sh" __stop_dockerd || return 1
        # Never remove a live engine or its dependencies during shutdown.
        if [ -S /var/run/docker.sock ] || pidof dockerd >/dev/null; then
            echo "Docker 服务尚未停止" >&2
            return 1
        fi
        links drop_link || return 1
    fi
    rm -f /tmp/iktmp/plugins/docker_installed
    [ -z "$EXT_PLUGIN_IPK_DIR" ] || rm -f "$EXT_PLUGIN_IPK_DIR/docker.ipk"
    [ -z "$EXT_PLUGIN_LOG_DIR" ] || rm -f "$EXT_PLUGIN_LOG_DIR/docker.log"
    # 保留工作磁盘中的镜像、容器和现有数据库。
    rm -rf "$INSTALL_DIR"
}

case "${0##*/}" in
    install.sh) install ;;
    uninstall.sh) uninstall ;;
    *) exit 1 ;;
esac
