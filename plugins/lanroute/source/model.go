package main

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/netip"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"unicode"
	"unicode/utf8"
)

type Rule struct {
	ID       string `json:"id"`
	Name     string `json:"name"`
	Source   string `json:"source"`
	Target   string `json:"target"`
	Ports    string `json:"ports"`
	Proto    string `json:"proto"`
	Exit     string `json:"exit"`
	Enabled  bool   `json:"enabled"`
	Priority int    `json:"priority"`
}
type Node struct {
	ID      string `json:"id"`
	Name    string `json:"name"`
	Host    string `json:"host"`
	Port    int    `json:"port"`
	User    string `json:"user"`
	Pass    string `json:"pass"`
	HasPass bool   `json:"hasPass,omitempty"`
}
type Config struct {
	Revision int    `json:"revision"`
	Nodes    []Node `json:"nodes"`
	Rules    []Rule `json:"rules"`
}
type Response struct {
	OK         bool            `json:"ok"`
	Error      string          `json:"error,omitempty"`
	Config     Config          `json:"config"`
	States     map[string]bool `json:"states"`
	Interfaces []string        `json:"interfaces"`
	Warnings   []string        `json:"warnings"`
}

var (
	identRE = regexp.MustCompile("^[a-f0-9]{8}$")
	linkRE  = regexp.MustCompile("^[A-Za-z][a-zA-Z0-9_.-]{0,19}$")
	labelRE = regexp.MustCompile("^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$")
)

func lanPrefix(s string) (netip.Prefix, bool) {
	p, ok := prefix4(s)
	return p, ok && p.Bits() >= 24 && p.Addr().IsPrivate()
}
func prefix4(s string) (netip.Prefix, bool) {
	a, e := netip.ParseAddr(s)
	if e == nil && a.Is4() {
		return netip.PrefixFrom(a, 32), true
	}
	p, e := netip.ParsePrefix(s)
	return p, e == nil && p.Addr().Is4() && p == p.Masked()
}
func validDomain(s string) bool {
	labels := strings.Split(s, ".")
	if len(s) > 253 || len(labels) < 2 || !strings.ContainsAny(labels[len(labels)-1], "abcdefghijklmnopqrstuvwxyz") {
		return false
	}
	for _, v := range labels {
		if !labelRE.MatchString(v) {
			return false
		}
	}
	return true
}
func textOK(s string, max int) bool {
	return utf8.ValidString(s) && utf8.RuneCountInString(s) <= max && strings.IndexFunc(s, unicode.IsControl) < 0
}
func validateConfig(c *Config, old Config) error {
	if c.Revision != old.Revision {
		return errors.New("配置已改变，请重新读取后再操作")
	}
	if len(c.Nodes) > 32 || len(c.Rules) > 64 {
		return errors.New("最多 32 个节点和 64 条规则")
	}
	if c.Nodes == nil {
		c.Nodes = []Node{}
	}
	if c.Rules == nil {
		c.Rules = []Rule{}
	}
	ids := map[string]bool{}
	nodes := map[string]bool{}
	previous := map[string]Node{}
	for _, n := range old.Nodes {
		previous[n.ID] = n
	}
	for i := range c.Nodes {
		n := &c.Nodes[i]
		n.HasPass = false
		ip, e := netip.ParseAddr(n.Host)
		if e != nil || !ip.Is4() || !ip.IsGlobalUnicast() || ip.IsLoopback() || ip.As4()[0] == 0 || ip.As4()[0] >= 224 || n.Port < 1 || n.Port > 65535 {
			return fmt.Errorf("节点 %d 的 IPv4 或端口无效", i+1)
		}
		if !identRE.MatchString(n.ID) || ids[n.ID] || !textOK(n.Name, 32) || strings.TrimSpace(n.Name) == "" {
			return fmt.Errorf("节点 %d 的名称或标识无效", i+1)
		}
		ids[n.ID] = true
		nodes["@"+n.ID] = true
		if last, ok := previous[n.ID]; ok && last.Pass != "" && n.Pass == "" {
			if n.Host != last.Host || n.Port != last.Port || n.User != last.User {
				return fmt.Errorf("节点 %d 改变地址、端口或用户名时必须重新填写密码", i+1)
			}
			n.Pass = last.Pass
		}
		if (n.Pass == "") != (n.User == "") || len(n.Pass) > 255 || len(n.User) > 255 || !textOK(n.User, 255) || !textOK(n.Pass, 255) {
			return fmt.Errorf("节点 %d 用户名和密码须同时填写或留空，各不超过 255 字节", i+1)
		}
	}
	for i := range c.Rules {
		r := &c.Rules[i]
		num := i + 1
		if !identRE.MatchString(r.ID) || ids[r.ID] || !textOK(r.Name, 32) || strings.TrimSpace(r.Name) == "" {
			return fmt.Errorf("规则 %d 的名称或标识无效", num)
		}
		ids[r.ID] = true
		p, ok := lanPrefix(r.Source)
		if !ok {
			return fmt.Errorf("规则 %d 需要私网 IPv4 或规范的 /24 到 /32 网段", num)
		}
		if r.Priority < 0 || r.Priority > 63 || (r.Proto != "tcp" && r.Proto != "udp" && r.Proto != "any") {
			return fmt.Errorf("规则 %d 协议或优先级无效", num)
		}
		if r.Ports != "" {
			ports := strings.Split(r.Ports, ",")
			if len(ports) > 8 || r.Proto == "any" {
				return fmt.Errorf("规则 %d 端口最多 8 个，请选择 TCP 或 UDP", num)
			}
			used := map[int]bool{}
			for _, s := range ports {
				v, e := strconv.Atoi(s)
				if e != nil || v < 1 || v > 65535 || s != strconv.Itoa(v) || used[v] {
					return fmt.Errorf("规则 %d 端口无效或重复", num)
				}
				used[v] = true
			}
		}
		socks := strings.HasPrefix(r.Exit, "@")
		if socks {
			if !nodes[r.Exit] || r.Proto != "tcp" {
				return fmt.Errorf("规则 %d 请选择已配置的 SOCKS5 节点和 TCP", num)
			}
		} else if !linkRE.MatchString(r.Exit) || strings.HasPrefix(strings.ToLower(r.Exit), "lan") || r.Exit == "lo" {
			return fmt.Errorf("规则 %d 需要有效的 WAN 或 VPN 线路名", num)
		}
		r.Target = strings.ToLower(r.Target)
		if r.Target != "" {
			dest, ipok := prefix4(r.Target)
			if !ipok {
				if socks || !validDomain(r.Target) || r.Proto != "any" || r.Ports != "" || r.Priority != 31 {
					return fmt.Errorf("规则 %d 目标无效。域名仅适用于原生线路、任意协议、无端口、优先级 31", num)
				}
			} else if socks && !isPublicTarget(dest.Addr()) {
				return fmt.Errorf("规则 %d 的 SOCKS5 目标需要公网 IPv4", num)
			}
		}
		if !r.Enabled {
			continue
		}
		for j := 0; j < i; j++ {
			prior := c.Rules[j]
			other, _ := lanPrefix(prior.Source)
			if prior.Enabled && other.Overlaps(p) && (socks || strings.HasPrefix(prior.Exit, "@")) {
				return fmt.Errorf("规则 %d 与 %d 的源地址重叠，SOCKS5 设备只能绑定一条启用规则", j+1, num)
			}
			if prior.Enabled && r.Source == prior.Source && r.Target == prior.Target && r.Ports == prior.Ports && r.Proto == prior.Proto {
				return fmt.Errorf("规则 %d 与 %d 匹配条件重复", j+1, num)
			}
		}
	}
	return nil
}
func masked(c Config) Config {
	c.Nodes = append([]Node{}, c.Nodes...)
	c.Rules = append([]Rule{}, c.Rules...)
	for i := range c.Nodes {
		c.Nodes[i].HasPass = c.Nodes[i].Pass != ""
		c.Nodes[i].Pass = ""
	}
	return c
}
func decode(b []byte) (Config, error) {
	var c Config
	d := json.NewDecoder(bytes.NewReader(b))
	d.DisallowUnknownFields()
	if d.Decode(&c) != nil || d.Decode(new(any)) != io.EOF || c.Rules == nil || c.Nodes == nil || !bytes.Contains(b, []byte("\"revision\"")) {
		return Config{}, errors.New("配置格式无效，未修改")
	}
	return c, nil
}
func incoming(r io.Reader) (Config, error) {
	b, e := io.ReadAll(io.LimitReader(r, 61441))
	if e != nil || len(b) > 61440 {
		return Config{}, errors.New("提交内容过长")
	}
	raw, e := base64.RawURLEncoding.DecodeString(strings.TrimSpace(string(b)))
	if e != nil {
		return Config{}, errors.New("提交内容不完整")
	}
	return decode(raw)
}

var settings = "/etc/mnt/plugins/configs/lanroute"
var runtimeDir = "/tmp/iktmp/lanroute-runtime"

func readConfig() (Config, error) {
	raw, e := os.ReadFile(filepath.Join(settings, "config.json"))
	if os.IsNotExist(e) {
		return Config{Nodes: []Node{}, Rules: []Rule{}}, nil
	}
	if e != nil {
		return Config{}, errors.New("无法读取已保存配置")
	}
	c, e := decode(raw)
	if e != nil {
		return Config{}, e
	}
	if e = validateConfig(&c, c); e != nil {
		return Config{}, e
	}
	return c, nil
}
func storeConfig(c Config) error {
	b, e := json.Marshal(c)
	if e != nil {
		return e
	}
	f, e := os.CreateTemp(settings, ".new-")
	if e != nil {
		return e
	}
	defer os.Remove(f.Name())
	defer f.Close()
	if _, e = f.Write(b); e != nil {
		return e
	}
	if e = f.Sync(); e != nil {
		return e
	}
	if e = f.Close(); e != nil {
		return e
	}
	return os.Rename(f.Name(), filepath.Join(settings, "config.json"))
}
