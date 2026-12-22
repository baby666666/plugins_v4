#!/bin/bash /etc/ikcommon
ikbind_exe="$(dirname "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")")/bin/ikbind"
ikb_request(){ printf '%s' "${ikbdata:-}" | "$ikbind_exe" "$@" || :; }
show(){
 case "${ikbview:-}" in
  '') "$ikbind_exe" show || : ;;
  page|stats) ikb_request "$ikbview" ;;
  receipt) "$ikbind_exe" receipt "${ikbref:-}" || : ;;
  *) printf '%s\n' '{"ok":false,"error":"不支持的只读查询"}' ;;
 esac
}
ikb_change(){
 if [ -n "${ikbref:-}" ];then ikb_request "$1" "$ikbref";else ikb_request "$1";fi
}
page(){ ikb_request page; }
stats(){ ikb_request stats; }
rebind(){ ikb_change rebind; }
probe(){ ikb_change probe; }
chunk(){ ikb_change chunk; }
validate(){ ikb_change validate; }
apply(){ ikb_change apply; }
qprofile(){ ikb_change qprofile; }
repair(){ ikb_change repair; }
