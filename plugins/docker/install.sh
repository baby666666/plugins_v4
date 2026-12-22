#!/bin/bash
INSTALL_DIR="$(cd "$(dirname "$0")" && pwd)" || exit 1
PLUGIN_NAME=docker
CLI_DIR=/usr/local/lib/docker/cli-plugins
STATE_FILE=/tmp/iktmp/plugins/logs/docker-install.state

install_state()
{
    local tmp
    case "$1" in installing|components|space|conflict|active|cache|compose|runtime|ready) ;; *) return 1 ;; esac
    mkdir -p "${STATE_FILE%/*}" || return 1
    [ ! -L "$STATE_FILE" ] && [ ! -d "$STATE_FILE" ] || return 1
    tmp=$(mktemp "$STATE_FILE.XXXXXX") || return 1
    if printf '%s\n' "$1" > "$tmp" && mv -f "$tmp" "$STATE_FILE"; then return 0; fi
    rm -f "$tmp"
    return 1
}

create_link()
{
    docker_link_owned "$@" && return 0
    [ ! -e "$2" ] && [ ! -L "$2" ] || return 1
    ln -s "$1" "$2" && docker_link_owned "$@" || return 1
    created_src+=("$1")
    created_dst+=("$2")
}

drop_link()
{
    if docker_link_owned "$@"; then rm -f "$2"; fi
}

install_failed()
{
    local i
    for ((i=${#created_dst[@]}-1; i>=0; i--)); do
        drop_link "${created_src[i]}" "${created_dst[i]}"
    done
    install_state "$1" || :
    printf '%s\n' "$2" >&2
    return 1
}

check_paths()
{
    case "$(docker_engine_state "$INSTALL_DIR")" in
        free|empty|owned) return 0 ;;
        running) install_failed active "请先停止容器和 Docker 服务，再安装或升级。" ;;
        *) install_failed conflict "检测到已有 Docker 组件或目录冲突，已保留原文件。" ;;
    esac
}

install()
{
    local name rc
    local -a created_src=() created_dst=()
    install_state installing || { echo "无法写入插件安装状态，请检查临时空间。" >&2; return 1; }
    . /etc/mnt/plugins/configs/config.sh &&
        . "$INSTALL_DIR/script/paths.sh" &&
        . "$INSTALL_DIR/script/install_guard.sh" || {
        install_failed components "插件配置或安装脚本不完整。"; return 1
    }
    check_paths || return 1
    docker_cache_valid || {
        install_failed cache "持久化安装包缺失、损坏或版本不匹配，请检查插件存储空间和挂载状态。"; return 1
    }
    bash "$INSTALL_DIR/script/prepare_engine.sh" "$INSTALL_DIR"
    rc=$?
    if [ "$rc" = 10 ]; then
        install_failed space "Docker 解压空间不足，请释放插件运行目录所在分区的空间。"; return 1
    fi
    if [ "$rc" != 0 ] || ! docker_files_valid; then
        install_failed components "Docker 组件缺失或校验失败，请检查安装包和临时空间。"; return 1
    fi
    for name in $(docker_component_names); do
        chmod +x "$INSTALL_DIR/bin/$name" || {
            install_failed components "无法设置 Docker 组件权限。"; return 1
        }
    done
    chmod +x "$INSTALL_DIR"/script/*.sh "$INSTALL_DIR"/script/ikdocker.lua || {
        install_failed components "无法设置 Docker 脚本权限。"; return 1
    }
    mkdir -p /tmp/ikpkg /tmp/iktmp/plugins /usr/ikuai/www/plugins "$CLI_DIR" || {
        install_failed space "无法创建 Docker 运行目录，请检查可用空间和权限。"; return 1
    }
    check_paths || return 1
    docker_paths "$INSTALL_DIR" create_link || {
        install_failed conflict "Docker 组件路径冲突或不可写，已撤销本次新增链接。"; return 1
    }
    if ! /usr/sbin/docker-compose version >/dev/null 2>&1 ||
        ! /usr/sbin/docker compose version >/dev/null 2>&1; then
        install_failed compose "Docker Compose 不可用，请检查插件目录能否执行程序。"; return 1
    fi
    /usr/sbin/ikdocker check_runtime >/dev/null 2>&1 || {
        install_failed runtime "本地 Docker 管理接口不可用，请检查固件运行环境。"; return 1
    }
    touch /tmp/iktmp/plugins/docker_installed && install_state ready || {
        install_failed space "无法保存安装状态，请检查临时空间。"; return 1
    }
    "$INSTALL_DIR/script/docker_server.sh" boot </dev/null >/dev/null 2>&1 &
}

uninstall()
{
    . /etc/mnt/plugins/configs/config.sh && . "$INSTALL_DIR/script/paths.sh" || return 1
    [ -n "$EXT_PLUGIN_INSTALL_DIR" ] && [ "${INSTALL_DIR##*/}" = docker ] &&
        [ "$INSTALL_DIR" = "$(cd "$EXT_PLUGIN_INSTALL_DIR/docker" && pwd)" ] || return 1
    if docker_link_owned "$INSTALL_DIR" /tmp/ikpkg/docker ||
       { [ ! -L /tmp/ikpkg/docker ] && docker_link_owned "$INSTALL_DIR/script" /tmp/ikpkg/docker/script; }; then
        "$INSTALL_DIR/script/docker_server.sh" __stop_dockerd || return 1
        # Never remove a live engine or its dependencies during shutdown.
        if [ -S /var/run/docker.sock ] || pidof dockerd >/dev/null; then
            echo "Docker 服务尚未停止" >&2
            return 1
        fi
        docker_paths "$INSTALL_DIR" drop_link || return 1
    fi
    rm -f /tmp/iktmp/plugins/docker_installed "$STATE_FILE"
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
