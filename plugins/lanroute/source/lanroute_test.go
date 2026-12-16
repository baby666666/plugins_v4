package main

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"io"
	"net"
	"net/netip"
	"os"
	"strings"
	"testing"
	"time"
)

func fixture() Config {
	return Config{Revision: 1,
		Nodes: []Node{{ID: "f012ea44", Name: "线路 A", Host: "192.168.50.2", Port: 1081}},
		Rules: []Rule{
			{ID: "1111aaaa", Name: "办公", Source: "192.168.44.12", Exit: "wan1", Priority: 31, Enabled: true, Proto: "any"},
			{ID: "aaaa1234", Name: "测试", Source: "192.168.44.13", Target: "example.org", Proto: "any", Exit: "wan1", Priority: 31, Enabled: true},
			{ID: "aaaa2345", Name: "终端", Source: "192.168.44.14", Proto: "tcp", Ports: "80,443", Exit: "@f012ea44", Priority: 31, Enabled: true}}}
}
func TestConfig(t *testing.T) {
	v := fixture()
	if e := validateConfig(&v, v); e != nil {
		t.Fatal(e)
	}
	suite := map[string]func(c *Config){
		"stale":              func(c *Config) { c.Revision-- },
		"duplicate":          func(c *Config) { c.Nodes[0].ID = c.Rules[0].ID },
		"public_src":         func(c *Config) { c.Rules[0].Source = "203.0.113.2" },
		"broad_ip":           func(c *Config) { c.Rules[0].Source = "192.168.0.0/16" },
		"mixed":              func(c *Config) { c.Rules[0].Source = "192.168.44.0/24" },
		"no_node":            func(c *Config) { c.Nodes = nil },
		"invalid_interface":  func(c *Config) { c.Rules[0].Exit = "lan1" },
		"interface_spaces":   func(c *Config) { c.Rules[0].Exit = "wan1 wan2" },
		"ipv6":               func(c *Config) { c.Nodes[0].Host = "2001:db8::1" },
		"local_node":         func(c *Config) { c.Nodes[0].Host = "127.0.0.1" },
		"bad_port":           func(c *Config) { c.Rules[2].Ports = "0" },
		"repeated_port":      func(c *Config) { c.Rules[2].Ports = "80,80" },
		"unknown_protocol":   func(c *Config) { c.Rules[2].Proto = "udp" },
		"domain_socks":       func(c *Config) { c.Rules[2].Target = "example.org" },
		"domain_priority":    func(c *Config) { c.Rules[1].Priority = 18 },
		"private_target":     func(c *Config) { c.Rules[2].Target = "10.0.0.0/8" },
		"bad_domain":         func(c *Config) { c.Rules[1].Target = "http://example.org" },
		"incomplete_account": func(c *Config) { c.Nodes[0].User = "demo" },
	}
	for name, change := range suite {
		t.Run(name, func(t *testing.T) {
			c := fixture()
			change(&c)
			if validateConfig(&c, v) == nil {
				t.Fatal("unexpected acceptance")
			}
		})
	}
}
func TestConfigRoundTrip(t *testing.T) {
	before := settings
	settings = t.TempDir()
	defer func() { settings = before }()
	v := fixture()
	v.Nodes[0].User = "localtest"
	v.Nodes[0].Pass = "synthetic-pw"
	if e := storeConfig(v); e != nil {
		t.Fatal(e)
	}
	info, e := os.Stat(settings + "/config.json")
	if e != nil || info.Mode().Perm() != 0600 {
		t.Fatal("file permissions")
	}
	read, e := readConfig()
	if e != nil {
		t.Fatal(e)
	}
	out := masked(read)
	b, _ := json.Marshal(out)
	if bytes.Contains(b, []byte(v.Nodes[0].Pass)) || !out.Nodes[0].HasPass || read.Nodes[0].Pass == "" {
		t.Fatal("redaction")
	}
	n, e := incoming(strings.NewReader(base64.RawURLEncoding.EncodeToString(b)))
	if e != nil {
		t.Fatal(e)
	}
	if e = validateConfig(&n, read); e != nil || n.Nodes[0].Pass != v.Nodes[0].Pass {
		t.Fatal("lost password")
	}
	for _, field := range []string{"host", "port", "user"} {
		c := masked(read)
		switch field {
		case "host":
			c.Nodes[0].Host = "192.168.50.3"
		case "port":
			c.Nodes[0].Port++
		case "user":
			c.Nodes[0].User = "other"
		}
		if validateConfig(&c, read) == nil {
			t.Fatal("account cannot be reused on new " + field)
		}
	}
	for _, src := range []string{"", "e30", "%", "AAAA", strings.Repeat("a", 62000)} {
		if _, e := incoming(strings.NewReader(src)); e == nil {
			t.Fatal("invalid payload")
		}
	}
}
func TestMatching(t *testing.T) {
	c := fixture()
	for _, u := range []struct {
		s, d  string
		match bool
	}{
		{"192.168.44.14", "203.0.113.71:443", true}, {"192.168.44.13", "203.0.113.71:443", false},
		{"192.168.44.14", "203.0.113.71:22", false}, {"192.168.44.14", "192.168.44.1:80", false},
		{"192.168.44.14", "127.0.0.1:443", false}, {"192.168.44.14", "169.254.2.2:80", false},
		{"192.168.44.14", "100.64.1.2:443", false}, {"192.168.44.15", "198.51.100.3:80", false},
	} {
		n, ok := pick(c, netip.MustParseAddr(u.s), netip.MustParseAddrPort(u.d))
		if ok != u.match || ok && n.ID != "f012ea44" {
			t.Fatal(u)
		}
	}
	c.Rules[2].Target = "203.0.113.0/24"
	if _, ok := pick(c, netip.MustParseAddr("192.168.44.14"), netip.MustParseAddrPort("198.51.100.1:80")); ok {
		t.Fatal("target range")
	}
	lines := redirectRules(c)
	last := strings.Join(lines[len(lines)-1], " ")
	if !strings.Contains(last, "-s 192.168.44.14 -d 203.0.113.0/24") || !strings.Contains(last, "--dports 80,443") {
		t.Fatal(last)
	}
}
func TestNodeHandshake(t *testing.T) {
	for _, tc := range []string{"plain", "login", "denied", "method_mismatch", "refused", "fragmented_reply"} {
		t.Run(tc, func(t *testing.T) {
			a, b := net.Pipe()
			defer a.Close()
			defer b.Close()
			_ = b.SetDeadline(time.Now().Add(3 * time.Second))
			node := fixture().Nodes[0]
			method := byte(0)
			if tc == "login" || tc == "denied" || tc == "method_mismatch" {
				method = 2
				node.User = "u"
				node.Pass = "p"
			}
			done := make(chan bool, 1)
			go func() {
				defer b.Close()
				expect := func(w []byte) bool {
					got := make([]byte, len(w))
					_, e := io.ReadFull(b, got)
					return e == nil && bytes.Equal(w, got)
				}
				if !expect([]byte{5, 1, method}) {
					done <- false
					return
				}
				if tc == "method_mismatch" {
					b.Write([]byte{5, 0})
					done <- true
					return
				}
				b.Write([]byte{5, method})
				if method == 2 {
					if !expect([]byte{1, 1, 'u', 1, 'p'}) {
						done <- false
						return
					}
					if tc == "denied" {
						b.Write([]byte{1, 1})
						done <- true
						return
					}
					b.Write([]byte{1, 0})
				}
				if !expect([]byte{5, 1, 0, 1, 203, 0, 113, 71, 1, 187}) {
					done <- false
					return
				}
				if tc == "refused" {
					b.Write([]byte{5, 5, 0, 1})
					done <- true
					return
				}
				if tc == "fragmented_reply" {
					for _, v := range []byte{5, 0, 0, 3, 1, 'x', 0, 0} {
						b.Write([]byte{v})
					}
				} else {
					b.Write([]byte{5, 0, 0, 1, 0, 0, 0, 0, 0, 0})
				}
				done <- true
			}()
			err := connectNode(a, node, netip.MustParseAddrPort("203.0.113.71:443"))
			want := tc == "plain" || tc == "login" || tc == "fragmented_reply"
			if !<-done || (err == nil) != want {
				t.Fatalf("handshake %v", err)
			}
		})
	}
}
