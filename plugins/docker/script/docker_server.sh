#!/bin/bash /etc/ikcommon

IK_DB_DOCKER="/etc/mnt/ikuai/docker.db"
DISK_USER_PATH="/etc/disk_user"
DOCKER_ENGINE_PATH="/tmp/ikpkg/docker"
DOCKERBIN_ENGINE_PATH="/tmp/ikpkg/docker-bin"
DOCKER_PIDFILE=/var/run/ikplugin-docker.pid


boot()
{
	update_db
	cgroupfs-mount
	init isboot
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

init()
{
	local isboot="$1"
	if [ "$isboot" ];then
		local res=$(sql_config_get_list $IK_DB_DOCKER "select * from global where id=1")
		[ -z "$res" ] && return 1
		local $res
	fi

	if ! NewOldVarl enabled workdisk mirrors ;then
		if [ "$enabled" != "yes" ];then
			__stop_dockerd
		else
			__stop_dockerd || return 1
			__start_dockerd || return 1
			if [ -z "$isboot" ]; then
				$IK_DIR_SCRIPT/ipv6.sh docker_network_init >/dev/null 2>&1 &
			fi
		fi
	fi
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

    case "$workdisk" in ''|.|..|*/*) return 1 ;; esac
    [ -L "$DISK_USER_PATH/$workdisk" ] || return 1
    local realpath
    realpath=$(readlink -f "$DISK_USER_PATH/$workdisk") || return 1
    case "$realpath" in /etc/disk/*|/etc/disk[0-9]*|/etc/disk_mount/*) ;; *) return 1 ;; esac
    [ -d "$realpath" ] || return 1
    [ ! -S /var/run/docker.sock ] && ! pidof dockerd >/dev/null || return 1

    local work_path="$realpath/Docker"
    __check_config_json
    local config="$DOCKER_ENGINE_PATH/script/daemon.json"
    jq -cn --arg mirrors "${mirrors:-}" '{
        "storage-driver":"overlay2",
        "userland-proxy-path":"/tmp/ikpkg/docker-bin/docker-proxy",
        "features":{"containerd-snapshotter":false},
        "registry-mirrors":($mirrors|split(",")|map(select(length>0)))
    }' > "$config.tmp" && mv "$config.tmp" "$config" || return 1

    ulimit -n 10240
    PATH="$DOCKERBIN_ENGINE_PATH:$PATH" "$DOCKERBIN_ENGINE_PATH/dockerd" \
        --config-file="$config" --pidfile="$DOCKER_PIDFILE" --group=root \
        --bridge=none --ip-forward=false --ip-masq=false --iptables=false \
        --data-root="$work_path/lib" --exec-root="$work_path/run" \
        >/tmp/iktmp/ikplugin-docker.log 2>&1 &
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
	local res=$(sql_config_get_list $IK_DB_DOCKER "select * from global where id=1" prefix=old_)
	[ -z "$res" ] && return 1
	local $res

	if SqlMsg=$(sql_config_update $IK_DB_DOCKER global "id=1" $sql_param) ;then
		init >/dev/null 2>&1 &
		return 0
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
