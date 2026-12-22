#!/bin/bash /etc/ikcommon
. /tmp/ikpkg/docker/script/storage_guard.sh || exit 1

__check_param()
{
        check_varl \
                'name       != ""' \
                'interface  != ""' \
		'auto_start != ""' \
		'memory     != ""'
}

__check_srcpath()
{
    local spec source
    local -a mounts_list
    [ -n "$1" ] || return 0
    IFS=, read -r -a mounts_list <<< "$1"
    for spec in "${mounts_list[@]}"; do
        source=${spec%%:*}
        if [ "$source" = "$spec" ] || [ "$source" = "/" ] || ! __docker_source "/etc/disk_user$source"; then
            echo "挂载目录必须位于已挂载的普通存储分区中"
            return 1
        fi
    done
}

add()
{
	local id
	__check_param|| exit 1
	__check_srcpath "$mounts" || exit 1
	if id=$(ikdocker container_add name="$name" image="$image" env="$env" cmd="$cmd" interface="$interface" comment="$comment" mounts="$mounts" auto_start="$auto_start" memory="$memory" ipaddr="$ipaddr" ip6addr="$ip6addr") ;then
		echo "\"$id\""
	else
		echo $id
		exit 1
	fi
}

del()
{
	ikdocker container_del id="$id"
}

up()
{
    local root disk cid
    local -a ids
    disk=$(sqlite3 /etc/mnt/ikuai/docker.db 'SELECT workdisk FROM global WHERE id=1') || return 1
    root=$(__docker_disk "$disk") || return 1
    IFS=, read -r -a ids <<< "$id"
    [ "${#ids[@]}" -gt 0 ] || return 1
    for cid in "${ids[@]}"; do
        if [[ ! "$cid" =~ ^[0-9a-f]{64}$ ]] || ! __docker_validate_config "$root/Docker/lib/containers/$cid"; then
            echo "容器权限或存储挂载校验未通过，已保留原容器"
            return 1
        fi
    done
    ikdocker container_start id="$id"
}

down()
{
	ikdocker container_stop id="$id"
}

update()
{
	ikdocker container_update id="$id" interface="$interface" ipaddr="$ipaddr" ip6addr="$ip6addr" memory="$memory"
}

commit()
{
	ikdocker container_commit id="$id" name="$name" tag="$tag"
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
	local data
	if data=$(ikdocker container_get) ;then
		json_append __json_result__ data:json
	else
		echo $data
		exit 1
	fi
}

__show_log()
{
	local log
	if log=$(ikdocker container_get_log id="$id") ;then
		json_append __json_result__ log:json
	else
		echo $log
		exit 1
	fi
}

__show_top()
{
	local top
	if top=$(ikdocker container_get_top id="$id") ;then
		json_append __json_result__ top:json
	else
		echo $top
		exit 1
	fi
}

__show_cpuused()
{
	local cpuused
	if cpuused=$(ikdocker container_cpuused) ;then
		json_append __json_result__ cpuused:json
	else
		echo $cpuused
		exit 1
	fi
}

__show_network()
{
	local network
	if network=$(ikdocker network_get_name) ;then
		# network=$(echo "$network" | jq '. + ["host"]') # 添加host网络支持
		json_append __json_result__ network:json
	else
		echo $network
		exit 1
	fi
}

__show_image()
{
	local image
	if image=$(ikdocker images_get_name) ;then
		json_append __json_result__ image:json
	else
		echo $image
		exit 1
	fi
}

__show_memavailable()
{
	Include sys/sysstat.sh
	sysstat_get_mem
	local memavailable="${SYSSTAT_MEM[MemAvailable]}"

	json_append __json_result__ memavailable:int
}
__show_sysbit()
{
	local sysbit=$SYSBIT
	json_append __json_result__ sysbit:str
}
