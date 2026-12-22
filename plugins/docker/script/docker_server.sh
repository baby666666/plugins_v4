#!/bin/bash /etc/ikcommon

IK_DB_DOCKER="/etc/mnt/ikuai/docker.db"
DISK_USER_PATH="/etc/disk_user"
DOCKER_ENGINE_PATH="/tmp/ikpkg/docker"
DOCKERBIN_ENGINE_PATH="/tmp/ikpkg/docker-bin"
DOCKER_PIDFILE=/var/run/ikplugin-docker.pid
DOCKER_STAGE=/tmp/iktmp/ikplugin-docker-status.log
. "$DOCKER_ENGINE_PATH/script/storage_guard.sh" || exit 1


boot()
{
    update_db || { __engine_error database_invalid "Docker 数据库校验失败，已保留原数据库"; return 1; }
	cgroupfs-mount
	__apply_engine isboot || return 1
	sleep 10
	$IK_DIR_SCRIPT/ipv6.sh docker_network_init >/dev/null 2>&1 &
}

# The 1.1.23 and 1.1.24 packages share the existing v1 database. Do not
# reconstruct, replace, or remove journal files belonging to existing installs.
update_db()
{
    local db="$IK_DB_DOCKER" tables
    if [ -s "$db" ]; then
        [ "$(sqlite3 "$db" 'PRAGMA quick_check')" = ok ] || return 1
        tables=$(sqlite3 "$db" "SELECT count(*) FROM sqlite_master WHERE type='table'") || return 1
        if [ "$tables" != 0 ]; then
            [ "$(sqlite3 "$db" 'SELECT count(*) FROM global WHERE id=1 AND workdisk IS NOT NULL AND enabled IS NOT NULL AND mirrors IS NOT NULL')" = 1 ]
            return $?
        fi
    fi
    sqlite3 "$db" < "$DOCKER_ENGINE_PATH/script/docker.conf"
}

APP_BRIDGE=/sys/class/net/doc_app_default
APP_MARKER=/var/run/ikplugin-docker-app-network

# Require the actual managed network, the expected Linux bridge, and the
# gateway address reported by the current daemon. The name alone is not proof.
__app_network()
{
    local info id run gateway state idx
    info=$(/usr/sbin/ikdocker app_network_info 2>/dev/null) || return 1
    read -r id run gateway state <<< "$info"
    [[ "$id" =~ ^[0-9a-f]{64}$ ]] && [ -d "$APP_BRIDGE/bridge" ] || return 1
    read -r idx < "$APP_BRIDGE/ifindex" || return 1
    [[ "$idx" =~ ^[0-9]+$ ]] || return 1
    ip addr show dev doc_app_default 2>/dev/null |
        awk -v gw="$gateway" '$1=="inet" {split($2,a,"/"); if(a[1]==gw) ok=1} END {exit !ok}' || return 1
    printf '%s %s %s %s\n' "$id" "$run" "$idx" "$state"
}

__prepare_app_network()
{
    local script="$IK_DIR_SCRIPT/appmarket.sh" info run id tag idx state pid start
    info=$(/usr/sbin/ikdocker app_network_info 2>/dev/null) || return 1
    if [ "$info" != absent ]; then
        # Never adopt an existing network for automatic cleanup.
        __app_network >/dev/null
        return $?
    fi
    [ -x "$script" ] && [ ! -e "$APP_BRIDGE" ] || return 1
    pid=$(__plugin_pid) || return 1
    start=$(awk '{print $22}' "/proc/$pid/stat") || return 1
    [[ "$start" =~ ^[0-9]+$ ]] || return 1
    read -r run < /proc/sys/kernel/random/uuid || return 1
    # The firmware selects and checks the subnet itself.
    IKPLUGIN_APP_RUN="$run" "$script" app_network_init >/dev/null 2>&1 || return 1
    info=$(__app_network) || return 1
    read -r id tag idx state <<< "$info"
    [ "$run" = "$tag" ] && [ "$pid" = "$(__plugin_pid)" ] || return 1
    (umask 077; printf '%s %s %s %s %s\n' "$pid" "$start" "$id" "$run" "$idx" > "$APP_MARKER.$$" &&
        mv "$APP_MARKER.$$" "$APP_MARKER") || return 1
    return 0
}

# Release only a bridge created by this plugin for this very daemon. A
# pre-existing disk network, any container (even stopped), any bridge member,
# missing metadata, or a failed query means that the network stays untouched.
__release_app_network()
{
    local pid="$1" stamp info start id tag idx state members
    [ -s "$APP_MARKER" ] && [ ! -L "$APP_MARKER" ] || return 1
    read -r stamp < "$APP_MARKER" || return 1
    [ "$pid" = "$(__plugin_pid)" ] || return 1
    start=$(awk '{print $22}' "/proc/$pid/stat") || return 1
    [[ "$start" =~ ^[0-9]+$ ]] || return 1
    info=$(__app_network) || return 1
    read -r id tag idx state <<< "$info"
    [ "$stamp" = "$pid $start $id $tag $idx" ] && [ "$state" = empty ] || return 1
    /usr/sbin/ikdocker no_containers >/dev/null 2>&1 || return 1
    [ -d "$APP_BRIDGE/brif" ] && [ -r "$APP_BRIDGE/brif" ] || return 1
    members=$(ls -A "$APP_BRIDGE/brif" 2>/dev/null) || return 1
    [ -z "$members" ] && [ "$pid" = "$(__plugin_pid)" ] || return 1
    [ "$info" = "$(__app_network)" ] || return 1
    # Docker, rather than a host link command, validates that no endpoint is in use.
    /usr/sbin/ikdocker network_del id="$id" >/dev/null 2>&1 || return 1
    rm -f "$APP_MARKER"
}

__engine_error()
{
    printf '%s\n' "$1" > "$DOCKER_STAGE"
    printf '%s\n' "$2"
    return 1
}

__apply_engine()
{
    local enabled workdisk mirrors
    echo read_settings > "$DOCKER_STAGE"
    enabled=$(sqlite3 "$IK_DB_DOCKER" 'SELECT enabled FROM global WHERE id=1') || return 1
    case "$enabled" in
        no)
            __stop_dockerd || return 1
            echo stopped > "$DOCKER_STAGE"
            return 0
            ;;
        yes) ;;
        *) __engine_error invalid_settings "Docker 配置读取失败"; return 1 ;;
    esac
    workdisk=$(sqlite3 "$IK_DB_DOCKER" 'SELECT workdisk FROM global WHERE id=1') || return 1
    mirrors=$(sqlite3 "$IK_DB_DOCKER" 'SELECT mirrors FROM global WHERE id=1') || return 1
    echo stop_previous > "$DOCKER_STAGE"
    __stop_dockerd || return 1
    __start_dockerd || return 1
    if [ -z "$1" ] && [ -x "$IK_DIR_SCRIPT/ipv6.sh" ]; then
        "$IK_DIR_SCRIPT/ipv6.sh" docker_network_init </dev/null >/dev/null 2>&1 &
    fi
    return 0
}

__check_param()
{
	check_varl \
		'enabled    == "yes" or == "no"' \
		'workdisk  != ""'
}

__check_config_json()
{
    local dir
    [ -d "$work_path/lib/containers" ] || return 0
    for dir in "$work_path"/lib/containers/*; do
        [ -d "$dir" ] || continue
        __docker_validate_config "$dir" || return 1
    done
    return 0
}

__start_dockerd()
{
    echo check_disk > "$DOCKER_STAGE"
    case "$workdisk" in ''|.|..|*/*) __engine_error invalid_disk "请选择普通存储分区"; return 1 ;; esac
    local realpath
    [ -L "$DISK_USER_PATH/$workdisk" ] || { __engine_error disk_missing "找不到工作盘"; return 1; }
    realpath=$(readlink -f "$DISK_USER_PATH/$workdisk") || return 1
    case "$realpath" in /etc/disk/*|/etc/disk[0-9]*|/etc/disk_mount/*) ;;
        *) __engine_error disk_path "工作盘路径无效"; return 1 ;;
    esac
    [ -d "$realpath" ] || { __engine_error disk_unmounted "工作盘尚未挂载"; return 1; }
    if [ -S /var/run/docker.sock ] || pidof dockerd >/dev/null; then
        __engine_error occupied "检测到已有的 Docker 服务"
        return 1
    fi

    local work_path="$realpath/Docker" config="$DOCKER_ENGINE_PATH/script/daemon.json"
    echo check_config > "$DOCKER_STAGE"
    __check_config_json || {
        __engine_error unsafe_config "容器权限或存储挂载校验未通过，已保留原配置并取消启动"
        return 1
    }
    echo prepare_config > "$DOCKER_STAGE"
    if [ -n "$mirrors" ]; then
        printf '%s\n' '{}' | jq -c --arg mirrors "$mirrors" '{
            "storage-driver":"overlay2",
            "userland-proxy-path":"/tmp/ikpkg/docker-bin/docker-proxy",
            "features":{"containerd-snapshotter":false},
            "registry-mirrors":($mirrors|split(",")|map(select(length>0)))
        }' > "$config.tmp" || { __engine_error invalid_mirrors "镜像源配置生成失败"; return 1; }
    else
        printf '%s\n' '{"storage-driver":"overlay2","userland-proxy-path":"/tmp/ikpkg/docker-bin/docker-proxy","features":{"containerd-snapshotter":false},"registry-mirrors":[]}' > "$config.tmp" || return 1
    fi
    mv "$config.tmp" "$config" || return 1

    echo launch > "$DOCKER_STAGE"
    ulimit -n 10240
    PATH="$DOCKERBIN_ENGINE_PATH:$PATH" "$DOCKERBIN_ENGINE_PATH/dockerd" \
        --config-file="$config" --pidfile="$DOCKER_PIDFILE" --group=root \
        --bridge=none --ip-forward=false --ip-masq=false --iptables=false \
        --data-root="$work_path/lib" --exec-root="$work_path/run" \
        </dev/null >/tmp/iktmp/ikplugin-docker.log 2>&1 &
    local child=$! tries
    for tries in {1..4}; do
        sleep 1
        if ! kill -0 "$child" 2>/dev/null; then
            __engine_error launch_failed "Docker 启动失败，请查看插件日志"
            return 1
        fi
        if __engine_responds; then
            if __prepare_app_network; then
                echo running > "$DOCKER_STAGE"
            else
                echo running_without_app_network > "$DOCKER_STAGE"
            fi
            return 0
        fi
    done
    echo starting > "$DOCKER_STAGE"
    (
        local wait_count
        for wait_count in {1..26}; do
            sleep 1
            kill -0 "$child" 2>/dev/null || exit 0
            if __engine_responds; then
                if __prepare_app_network; then
                    echo running > "$DOCKER_STAGE"
                else
                    echo running_without_app_network > "$DOCKER_STAGE"
                fi
                exit 0
            fi
        done
    ) </dev/null >/dev/null 2>&1 &
    return 0
}

__plugin_pid()
{
    local pid exe
    [ -s "$DOCKER_PIDFILE" ] || return 1
    read -r pid < "$DOCKER_PIDFILE" || [ -n "$pid" ] || return 1
    case "$pid" in ''|0|1|*[!0-9]*) return 1 ;; esac
    exe=$(readlink -f "$DOCKERBIN_ENGINE_PATH/dockerd") || return 1
    # The plugin manager replaces binaries before invoking install.sh.
    # An active 1.1.23 process can still refer to that exact unlinked file.
    case "$(readlink "/proc/$pid/exe")" in
        "$exe"|"$exe (deleted)") ;;
        *) return 1 ;;
    esac
    tr '\000' '\n' < "/proc/$pid/cmdline" | grep -Fxq -e "--pidfile=$DOCKER_PIDFILE" || return 1
    echo "$pid"
}

__stop_dockerd()
{
    local pid i start now
    pid=$(__plugin_pid) || return 0
    start=$(awk '{print $22}' "/proc/$pid/stat") || return 1
    [[ "$start" =~ ^[0-9]+$ ]] || return 1
    __release_app_network "$pid" || :
    # Signal only our verified instance. A daemon may remove its pidfile a
    # little before it closes its socket or exits, especially on disk changes.
    if [ "$pid" = "$(__plugin_pid)" ] &&
       [ "$start" = "$(awk '{print $22}' "/proc/$pid/stat" 2>/dev/null)" ]; then
        kill "$pid" || return 1
    fi
    for i in {0..20}; do
        now=$(awk '{print $22}' "/proc/$pid/stat" 2>/dev/null) || now=
        if [ "$start" != "$now" ] && [ ! -S /var/run/docker.sock ] &&
           ! pidof dockerd >/dev/null; then
            return 0
        fi
        [ "$i" = 20 ] || sleep 1
    done
    __engine_error stopping "Docker 仍在退出，请稍后重试"
}

save()
{
	__check_param || exit 1
	local sql_param="enabled:str workdisk:str mirrors:str"
	if SqlMsg=$(sql_config_update $IK_DB_DOCKER global "id=1" $sql_param) ;then
		__apply_engine
		return $?
	else
		echo "$SqlMsg"
		return 1
	fi
}


show()
{
    local __filter=$(sql_auto_get_filter)
    local __order=$(sql_auto_get_order)
    local __limit=$(sql_auto_get_limit)
    local __where="$__filter $__order $__limit"
    Show __json_result__
}

__show_data()
{
	local sql_show="select * from global"
	local data=$(sql_config_get_json $IK_DB_DOCKER "$sql_show")

	json_append __json_result__ data:json
}

__engine_responds()
{
    [ -S /var/run/docker.sock ] && __plugin_pid >/dev/null &&
        /usr/sbin/ikdocker engine_ping >/dev/null 2>&1
}

__show_status()
{
    local status=0
    __engine_responds && status=1
    json_append __json_result__ status:int
}

# Local checks only. The application market performs its own dependency check.
__market_components_ready()
{
    local bin=/tmp/ikpkg/container-bin name
    [ /usr/sbin/docker -ef "$bin/docker" ] || return 1
    for name in docker docker-compose docker-init docker-proxy dockerd containerd containerd-shim-runc-v2 runc; do
        [ -f "$bin/$name" ] && [ -x "$bin/$name" ] &&
            [ "$bin/$name" -ef "$DOCKERBIN_ENGINE_PATH/$name" ] &&
            [ "$bin/$name" -ef "$DOCKER_ENGINE_PATH/bin/$name" ] || return 1
    done
}

__show_runtime()
{
    local engine_ready=0 compose_ready=0 storage_ready=0 network_ready=0 market_ready=0
    local bin=/tmp/ikpkg/container-bin disk root
    __engine_responds && engine_ready=1
    if [ -x "$bin/docker-compose" ] &&
       [ /usr/sbin/docker-compose -ef "$bin/docker-compose" ] &&
       [ /usr/local/lib/docker/cli-plugins/docker-compose -ef "$bin/docker-compose" ]; then
        compose_ready=1
    fi
    disk=$(sqlite3 "$IK_DB_DOCKER" 'SELECT workdisk FROM global WHERE id=1' 2>/dev/null)
    case "$disk" in ''|.|..|*/*) ;;
        *)
            root=$(readlink -f "$DISK_USER_PATH/$disk" 2>/dev/null)
            case "$root" in /etc/disk/*|/etc/disk[0-9]*|/etc/disk_mount/*)
                if [ -L "$DISK_USER_PATH/$disk" ] && [ -d "$root" ] && [ -w "$root" ]; then
                    storage_ready=1
                fi
            esac
            ;;
    esac
    if [ "$engine_ready" = 1 ] && __app_network >/dev/null; then network_ready=1; fi
    if [ "$engine_ready$compose_ready$storage_ready$network_ready" = 1111 ] &&
       __market_components_ready; then
        market_ready=1
    fi
    json_append __json_result__ engine_ready:int
    json_append __json_result__ compose_ready:int
    json_append __json_result__ storage_ready:int
    json_append __json_result__ network_ready:int
    json_append __json_result__ market_ready:int
}

__show_disks()
{
	local disks=$($IK_DIR_SCRIPT/utils/file_find.lua "/")
	json_append __json_result__ disks:json
}
