#!/bin/bash /etc/ikcommon

IK_DB_DOCKER="/etc/mnt/ikuai/docker.db"
DISK_USER_PATH="/etc/disk_user"
DOCKER_ENGINE_PATH="/tmp/ikpkg/docker"
DOCKERBIN_ENGINE_PATH="/tmp/ikpkg/docker-bin"
DOCKER_PIDFILE=/var/run/ikplugin-docker.pid
DOCKER_STAGE=/tmp/iktmp/ikplugin-docker-status.log


boot()
{
	update_db
	cgroupfs-mount
	__apply_engine isboot || return 1
	sleep 10
	$IK_DIR_SCRIPT/ipv6.sh docker_network_init >/dev/null 2>&1 &
}

check_db_corrupt() {
	local result=$(sqlite3 $dbname "PRAGMA integrity_check;")
	if [ "$result" != "ok" ];then
		sqlite3 $dbname ".dump" |sqlite3 ${dbname}.tmp
		mv ${dbname}.tmp $dbname
	fi
	[ -f "${dbname}-journal" ] && rm ${dbname}-journal
}

update_db()
{
	local config="$DOCKER_ENGINE_PATH/script/docker.conf"
	local dbname="$IK_DB_DOCKER"
	local TEMP_FILE="$IK_DB_DOCKER.tmp"
	local TEMP_CONF="/tmp/docker.tmp.conf"

	if [ -f $IK_DB_DOCKER ];then
		local result=$(sqlite3 $dbname "PRAGMA integrity_check;")
		if [ "$result" != "ok" ];then
			sqlite3 $dbname ".dump" |sqlite3 ${dbname}.tmp
			mv ${dbname}.tmp $dbname
		fi
		[ -f "${dbname}-journal" ] && rm ${dbname}-journal

		rm -f ${TEMP_FILE}
		sqlite3 ${TEMP_FILE} < $config
		local now_ver=$(sqlite3 ${TEMP_FILE} "select ver from version")
		local old_ver=$(sqlite3 $dbname "select ver from version")
		if [ "${now_ver:-0}" -le "${old_ver:-0}" ] ;then
			return
		fi
		echo "PRAGMA foreign_keys=OFF;" >$TEMP_CONF
		echo "BEGIN TRANSACTION;" >>$TEMP_CONF
		local tables=$(sqlite3 $dbname ".tables" |sed 's/version//')
		for table_name in $tables ;do
			local headers=$(sqlite3 $dbname -header  -separator "," "select * from $table_name" |sed -n '1p')
			if [ -n "$headers" ];then
				sqlite3 ${TEMP_FILE} "delete from $table_name"
				sqlite3 $dbname ".dump $table_name" |awk '$1=="INSERT"{$3="'$table_name'('$headers')";print}' >> $TEMP_CONF
			fi
		done
		echo "COMMIT;" >> $TEMP_CONF

		sqlite3 ${TEMP_FILE}  < $TEMP_CONF
		mv ${TEMP_FILE} $dbname
		rm -f $TEMP_CONF
	else
		sqlite3 $dbname < $config
	fi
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
	local config_path="$work_path/lib/containers"
	[ -d "$config_path" ] || return 0
	for config_one in $(ls "$config_path"); do

		local illegal=0
		local config_host_one="$config_path/$config_one/hostconfig.json"
		Privileged=$(jq -r '.Privileged' $config_host_one)
		CapAdd=$(jq -r '.CapAdd' $config_host_one)

		if [[ "$Privileged" != "false" || "$CapAdd" != "null" ]]; then
			illegal=1
		fi
		if [ "$illegal" = "1" ]; then
			chattr -i $config_host_one
			chattr -a $config_host_one
			cat $config_host_one | jq '.Privileged = false | .CapAdd = null' > /tmp/config.$$
			mv /tmp/config.$$ $config_host_one
		fi
		
		local config_path_one="$config_path/$config_one/config.v2.json"	
		for mount_one in $(cat $config_path_one |jq .MountPoints|grep "\"Source\"": | awk '{print $2}');
		do
			[ "$mount_one" ] || continue
			local invalid=0
			if [ "${mount_one:1:15}" != "/etc/disk_user/" ]; then
				invalid=1
			fi
			if [ "${mount_one//\.\./}" != "$mount_one" ]; then
				invalid=1
			fi

			if ! readlink $mount_one | grep -q "^/etc/disk"; then
				invalid=1
			fi

			if [ "$invalid" = "1" ]; then
				chattr -i $config_path_one
				chattr -a $config_path_one
				cat $config_path_one | jq '.MountPoints = {}' > /tmp/config.$$
				mv /tmp/config.$$ $config_path_one
			fi
		done
	done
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
    __check_config_json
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
        if [ -S /var/run/docker.sock ] && __plugin_pid >/dev/null; then
            echo running > "$DOCKER_STAGE"
            return 0
        fi
    done
    echo starting > "$DOCKER_STAGE"
    return 0
}

__plugin_pid()
{
    local pid exe
    [ -s "$DOCKER_PIDFILE" ] || return 1
    read -r pid < "$DOCKER_PIDFILE" || [ -n "$pid" ] || return 1
    case "$pid" in ''|0|1|*[!0-9]*) return 1 ;; esac
    exe=$(readlink -f "$DOCKERBIN_ENGINE_PATH/dockerd") || return 1
    [ "$(readlink "/proc/$pid/exe")" = "$exe" ] || return 1
    tr '\000' '\n' < "/proc/$pid/cmdline" | grep -Fxq -e "--pidfile=$DOCKER_PIDFILE" || return 1
    echo "$pid"
}

__stop_dockerd()
{
    local pid i
    pid=$(__plugin_pid) || return 0
    kill "$pid" || return 1
    for i in {1..15}; do
        [ "$(__plugin_pid)" = "$pid" ] || return 0
        sleep 1
    done
    return 1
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

__show_status()
{
	if __plugin_pid >/dev/null; then
		local status=1
	else
		local status=0
	fi
	json_append __json_result__ status:int
}

__show_disks()
{
	local disks=$($IK_DIR_SCRIPT/utils/file_find.lua "/")
	json_append __json_result__ disks:json
}
