#!/bin/bash /etc/ikcommon
FEATURE_ID=3
ENABLE_FEATURE_CHECK=1
PLUGIN_NAME="extapi"
. /etc/mnt/plugins/configs/config.sh
. /etc/release

set_extapi() {
	if [ "$extapi" = "true" ];then
		touch $EXT_PLUGIN_CONFIG_DIR/$PLUGIN_NAME/extapi_enabled
    start
	else
		rm -f $EXT_PLUGIN_CONFIG_DIR/$PLUGIN_NAME/extapi_enabled
    stop
	fi
	return 0
}

# Only expose methods through the authenticated iKuai plugin dispatcher.
# Do not patch OpenResty or install a second, anonymous HTTP route.
start() { return 0; }
stop() { return 0; }
api_ready() {
  [ -f "$EXT_PLUGIN_CONFIG_DIR/$PLUGIN_NAME/extapi_enabled" ] &&
    [ -x /usr/ikuai/function/plugin_socks5 ]
}

addSK5Node() {
  api_ready || return 1
  param="name=$name address=$address port=$port type=$type user=$user password=$password interfacename=$interfacename dialer=$dialer"
  set -f
  /usr/ikuai/function/plugin_socks5 save_server $param
  if [ $? -ne 0 ]; then
    echo "SK5节点 ${name} 保存失败"
    return 1
  fi
  return 0
}

delSK5Node() {
  api_ready || return 1
  param="name=$name"
  /usr/ikuai/function/plugin_socks5 delete_server $param
  if [ $? -ne 0 ]; then
    echo "SK5节点 ${name} 删除失败"
    return 1
  fi
  return 0
}

addSK5Rule() {
  api_ready || return 1
  param="address_ip=$address_ip name_sk=$name_sk"
  /usr/ikuai/function/plugin_socks5 save_client $param
  if [ $? -ne 0 ]; then
    echo "SK5规则【${address_ip} ${name_sk}】保存失败"
    return 1
  fi
  return 0
}

delSK5Rule() {
  api_ready || return 1
  param="address_ip=$address_ip"
  /usr/ikuai/function/plugin_socks5 delete_Client $param
  if [ $? -ne 0 ]; then
    echo "SK5规则 ${address_ip} 删除失败"
    return 1
  fi
  return 0
}

show() {

    Show __json_result__
}

__show_data() {

    local extapi=0

    [ -f "$EXT_PLUGIN_CONFIG_DIR/$PLUGIN_NAME/extapi_enabled" ] && extapi=1

    json_append __json_result__ extapi:int
}
