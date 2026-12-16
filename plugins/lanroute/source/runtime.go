package main

import (
	"context"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"syscall"
	"time"
)

const chain = "LR318_TCP"

func ipt(args ...string) bool {
	ctx, cancel := context.WithTimeout(context.Background(), 6*time.Second)
	defer cancel()
	return exec.CommandContext(ctx, "iptables", append([]string{"-w", "4", "-t", "nat"}, args...)...).Run() == nil
}
func hook(op string) bool {
	args := []string{op, "PREROUTING"}
	if op == "-I" {
		args = append(args, "1")
	}
	return ipt(append(args, "-i", "lan+", "-p", "tcp", "-j", chain)...)
}
func redirectRules(c Config) [][]string {
	var rules [][]string
	for _, n := range bypassRoutes {
		rules = append(rules, []string{"-d", n, "-j", "RETURN"})
	}
	for _, r := range c.Rules {
		if !isRelay(r) {
			continue
		}
		args := []string{"-p", "tcp", "-s", r.Source}
		if r.Target != "" {
			args = append(args, "-d", r.Target)
		}
		if r.Ports != "" {
			args = append(args, "-m", "multiport", "--dports", r.Ports)
		}
		rules = append(rules, append(args, "-j", "REDIRECT", "--to-ports", relayPort))
	}
	return rules
}
func ownsChain() bool {
	b, e := os.ReadFile(filepath.Join(runtimeDir, "owns-chain"))
	return e == nil && string(b) == chain
}
func clearRedirect() error {
	if !ownsChain() {
		return nil
	}
	if !ipt("-S", chain) {
		if !ipt("-S", "PREROUTING") {
			return errors.New("无法检查当前 NAT 规则，请核对 LR318_TCP")
		}
		return os.Remove(filepath.Join(runtimeDir, "owns-chain"))
	}
	if hook("-C") && !hook("-D") {
		return errors.New("无法解除岚途 TCP 规则")
	}
	if !ipt("-F", chain) || !ipt("-X", chain) {
		return errors.New("无法释放岚途分流链")
	}
	return os.Remove(filepath.Join(runtimeDir, "owns-chain"))
}
func setRedirect(c Config) error {
	if e := clearRedirect(); e != nil {
		return e
	}
	if !hasRelay(c) {
		return nil
	}
	if !ipt("-N", chain) {
		return errors.New("无法创建 LR318_TCP，请检查同名链和系统 NAT 支持")
	}
	if e := os.WriteFile(filepath.Join(runtimeDir, "owns-chain"), []byte(chain), 0600); e != nil {
		ipt("-X", chain)
		return e
	}
	for _, args := range redirectRules(c) {
		if !ipt(append([]string{"-A", chain}, args...)...) {
			return errors.Join(errors.New("无法创建 TCP 出口规则"), clearRedirect())
		}
	}
	if !hook("-I") || !hook("-C") {
		return errors.Join(errors.New("无法启用 LAN 分流"), clearRedirect())
	}
	return nil
}
func startRelay() error {
	if commandRelay("p") {
		return nil
	}
	exe, e := os.Executable()
	if e != nil {
		return e
	}
	cmd := exec.Command(exe, "relay")
	cmd.Dir = "/"
	cmd.SysProcAttr = &syscall.SysProcAttr{Setsid: true}
	cmd.Env = []string{"PATH=/usr/sbin:/usr/bin:/sbin:/bin", "HOME=/", "GOMAXPROCS=2"}
	if e = cmd.Start(); e != nil {
		return errors.New("启动节点转发进程失败")
	}
	defer cmd.Process.Release()
	for i := 0; i < 60; i++ {
		time.Sleep(50 * time.Millisecond)
		if commandRelay("p") {
			return nil
		}
	}
	return errors.New("转发服务未启动，请检查 TCP 47683 端口是否被占用")
}
func stopRelay() {
	if commandRelay("q") {
		for i := 0; i < 25; i++ {
			time.Sleep(30 * time.Millisecond)
			if !commandRelay("p") {
				break
			}
		}
	}
}
func transition(before, after Config) error {
	old, on := hasRelay(before), hasRelay(after)
	if on {
		if e := startRelay(); e != nil {
			return e
		}
	}
	if e := syncNative(before.Rules, after.Rules); e != nil {
		if !old && on {
			stopRelay()
		}
		return e
	}
	rollback := func(why error) error {
		var cleanup error
		if on || old || ownsChain() {
			cleanup = setRedirect(before)
		}
		if !old {
			stopRelay()
		} else {
			commandRelay("r")
		}
		restore := syncNative(after.Rules, before.Rules)
		if restore != nil || cleanup != nil {
			return errors.Join(why, errors.New("恢复旧规则未完全成功，请检查路由器"), cleanup, restore)
		}
		return why
	}
	if on || old || ownsChain() {
		if e := setRedirect(after); e != nil {
			return rollback(e)
		}
	}
	if e := storeConfig(after); e != nil {
		return rollback(errors.New("保存配置失败"))
	}
	if on && !commandRelay("r") {
		err := storeConfig(before)
		return rollback(errors.Join(errors.New("节点服务未确认配置，请检查运行状态"), err))
	}
	if !on {
		stopRelay()
	}
	return nil
}
func report(c Config) Response {
	data := Response{OK: true, Config: masked(c), Interfaces: nativeInterfaces(), States: nativeStatuses(c.Rules), Warnings: []string{}}
	live := hasRelay(c) && ownsChain() && commandRelay("p") && hook("-C")
	mismatch := false
	for _, r := range c.Rules {
		if isRelay(r) {
			data.States[r.ID] = live
		}
		if !r.Enabled {
			data.States[r.ID] = false
		}
		if r.Enabled && !data.States[r.ID] {
			mismatch = true
		}
	}
	if mismatch {
		data.Warnings = append(data.Warnings, "存在未生效的分流规则，请核对系统线路或重新应用。")
	}
	if hasRelay(c) {
		data.Warnings = append(data.Warnings, "节点状态代表本机 TCP 转发已配置，不代表远端在线。")
	}
	return data
}
func task(action string) (Response, error) {
	var none Response
	for _, path := range []string{runtimeDir, settings} {
		if e := os.MkdirAll(path, 0700); e != nil {
			return none, e
		}
		info, e := os.Lstat(path)
		if e != nil || !info.IsDir() || info.Mode().Perm()&0077 != 0 {
			return none, errors.New("插件配置目录权限需要为 0700")
		}
	}
	lock, e := os.OpenFile(filepath.Join(runtimeDir, "lock"), os.O_CREATE|os.O_RDWR, 0600)
	if e != nil {
		return none, e
	}
	defer lock.Close()
	if syscall.Flock(int(lock.Fd()), syscall.LOCK_EX|syscall.LOCK_NB) != nil {
		return none, errors.New("另一个操作正在进行，请稍后重试")
	}
	before, e := readConfig()
	if e != nil {
		return none, e
	}
	switch action {
	case "show":
		return report(before), nil
	case "boot":
		if len(before.Rules) == 0 {
			return Response{OK: true}, nil
		}
		if hasRelay(before) {
			stopRelay()
		}
		return Response{OK: true}, transition(before, before)
	case "uninstall":
		empty := Config{Revision: before.Revision + 1, Nodes: []Node{}, Rules: []Rule{}}
		if e = transition(before, empty); e != nil {
			return none, e
		}
		return Response{OK: true}, os.Remove(filepath.Join(settings, "config.json"))
	case "validate", "apply":
		next, e := incoming(os.Stdin)
		if e != nil {
			return none, e
		}
		if e = validateConfig(&next, before); e != nil {
			return none, e
		}
		if action == "validate" {
			return Response{OK: true, Config: masked(next), Warnings: []string{}}, nil
		}
		next.Revision++
		if e = transition(before, next); e != nil {
			return none, e
		}
		return report(next), nil
	}
	return none, fmt.Errorf("不支持的操作")
}
func runAction(action string) (Response, error) {
	b, err := os.ReadFile("/etc/release")
	if err != nil {
		return Response{}, errors.New("需要在爱快系统内运行")
	}
	info := map[string]string{}
	for _, line := range strings.Split(string(b), "\n") {
		k, v, _ := strings.Cut(line, "=")
		info[k] = strings.Trim(strings.TrimSpace(v), "\"'")
	}
	if info["VERSION"] != "4.0.318" || info["ARCH"] != "x86" || info["SYSBIT"] != "x64" {
		return Response{}, errors.New("需要爱快 4.0.318 x64 插件版")
	}
	return task(action)
}
