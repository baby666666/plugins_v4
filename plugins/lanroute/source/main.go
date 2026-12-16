package main

import (
	"encoding/json"
	"os"
	"syscall"
)

func main() {
	syscall.Umask(0077)
	os.Setenv("PATH", "/usr/sbin:/usr/bin:/sbin:/bin")
	if len(os.Args) != 2 {
		os.Exit(2)
	}
	action := os.Args[1]
	if action == "relay" {
		if runRelay() != nil {
			os.Exit(1)
		}
		return
	}
	res, err := runAction(action)
	if err != nil {
		res = Response{Error: err.Error()}
	}
	json.NewEncoder(os.Stdout).Encode(res)
	if err != nil {
		os.Exit(1)
	}
}
