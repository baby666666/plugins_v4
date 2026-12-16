#!/bin/bash /etc/ikcommon
lr_exec="$(dirname "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")")/bin/lanroute"
show(){
    "$lr_exec" show || :
}
validate(){
    printf '%s' "${lrdata:-}" | "$lr_exec" validate || :
}
apply(){
    printf '%s' "${lrdata:-}" | "$lr_exec" apply || :
}
