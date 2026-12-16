package main

import (
	"context"
	"encoding/binary"
	"errors"
	"io"
	"net"
	"net/netip"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync/atomic"
	"time"
)

const relayPort = "47683"

var bypassRoutes = []string{"0.0.0.0/8", "10.0.0.0/8", "100.64.0.0/10", "127.0.0.0/8", "169.254.0.0/16", "172.16.0.0/12", "192.0.0.0/24", "192.168.0.0/16", "198.18.0.0/15", "224.0.0.0/4", "240.0.0.0/4"}

func isPublicTarget(ip netip.Addr) bool {
	if !ip.Is4() || !ip.IsGlobalUnicast() {
		return false
	}
	for _, r := range bypassRoutes {
		if netip.MustParsePrefix(r).Contains(ip) {
			return false
		}
	}
	return true
}
func hasRelay(c Config) bool {
	for _, r := range c.Rules {
		if isRelay(r) {
			return true
		}
	}
	return false
}
func isRelay(r Rule) bool { return r.Enabled && strings.HasPrefix(r.Exit, "@") }
func pick(c Config, src netip.Addr, dst netip.AddrPort) (Node, bool) {
	if !src.Is4() || !src.IsPrivate() || !isPublicTarget(dst.Addr()) || dst.Port() == 0 {
		return Node{}, false
	}
	for _, r := range c.Rules {
		if !isRelay(r) {
			continue
		}
		p, ok := lanPrefix(r.Source)
		if !ok || !p.Contains(src) {
			continue
		}
		if r.Target != "" {
			d, ok := prefix4(r.Target)
			if !ok || !d.Contains(dst.Addr()) {
				continue
			}
		}
		if r.Ports != "" && !strings.Contains(","+r.Ports+",", ","+strconv.Itoa(int(dst.Port()))+",") {
			continue
		}
		for _, n := range c.Nodes {
			if n.Host == dst.Addr().String() && n.Port == int(dst.Port()) {
				return Node{}, false
			}
		}
		for _, n := range c.Nodes {
			if r.Exit == "@"+n.ID {
				return n, true
			}
		}
	}
	return Node{}, false
}

// Standard SOCKS5 CONNECT to a node explicitly assigned by the administrator.
// No credentials are offered to a server that selects a different method.
func connectNode(c net.Conn, node Node, dest netip.AddrPort) error {
	if !dest.Addr().Is4() || dest.Port() == 0 || len(node.User) > 255 || len(node.Pass) > 255 {
		return errors.New("invalid endpoint")
	}
	_ = c.SetDeadline(time.Now().Add(10 * time.Second))
	defer c.SetDeadline(time.Time{})
	method := byte(0)
	if node.User != "" {
		method = 2
	}
	var head [4]byte
	read := func(n int) bool { _, err := io.ReadFull(c, head[:n]); return err == nil }
	if _, e := c.Write([]byte{5, 1, method}); e != nil || !read(2) || head[0] != 5 || head[1] != method {
		return errors.New("node method unavailable")
	}
	if method == 2 {
		auth := append([]byte{1, byte(len(node.User))}, node.User...)
		auth = append(auth, byte(len(node.Pass)))
		auth = append(auth, node.Pass...)
		if _, e := c.Write(auth); e != nil || !read(2) || head[0] != 1 || head[1] != 0 {
			return errors.New("node did not accept account")
		}
	}
	a := dest.Addr().As4()
	buf := []byte{5, 1, 0, 1, a[0], a[1], a[2], a[3], 0, 0}
	binary.BigEndian.PutUint16(buf[8:], dest.Port())
	if _, e := c.Write(buf); e != nil || !read(4) || head[0] != 5 || head[1] != 0 || head[2] != 0 {
		return errors.New("node rejected request")
	}
	size := 0
	switch head[3] {
	case 1:
		size = 4
	case 4:
		size = 16
	case 3:
		if !read(1) || head[0] == 0 {
			return io.ErrUnexpectedEOF
		}
		size = int(head[0])
	default:
		return errors.New("invalid node response")
	}
	_, e := io.CopyN(io.Discard, c, int64(size+2))
	return e
}
func forward(ctx context.Context, client *net.TCPConn, c Config) {
	defer client.Close()
	dst, e := originalDestination(client)
	if e != nil || dst == client.LocalAddr().(*net.TCPAddr).AddrPort() {
		return
	}
	node, ok := pick(c, client.RemoteAddr().(*net.TCPAddr).AddrPort().Addr().Unmap(), dst)
	if !ok {
		return
	}
	dialer := net.Dialer{Timeout: 8 * time.Second, KeepAlive: 45 * time.Second}
	upstream, e := dialer.DialContext(ctx, "tcp4", net.JoinHostPort(node.Host, strconv.Itoa(node.Port)))
	if e != nil {
		return
	}
	defer upstream.Close()
	stop := context.AfterFunc(ctx, func() { client.Close(); upstream.Close() })
	defer stop()
	if connectNode(upstream, node, dst) != nil {
		return
	}
	remote := upstream.(*net.TCPConn)
	done := make(chan struct{}, 1)
	go func() { io.Copy(remote, client); remote.CloseWrite(); done <- struct{}{} }()
	io.Copy(client, remote)
	client.CloseWrite()
	select {
	case <-done:
	case <-time.After(30 * time.Second):
	case <-ctx.Done():
	}
}
func controlAddress() string { return filepath.Join(runtimeDir, "relay.sock") }
func commandRelay(message string) bool {
	c, e := net.DialTimeout("unix", controlAddress(), time.Second)
	if e != nil {
		return false
	}
	defer c.Close()
	_ = c.SetDeadline(time.Now().Add(2 * time.Second))
	if _, e = io.WriteString(c, message); e != nil {
		return false
	}
	b := make([]byte, 2)
	_, e = io.ReadFull(c, b)
	return e == nil && string(b) == "ok"
}

type liveConfig struct {
	config Config
	ctx    context.Context
	cancel context.CancelFunc
}

func runRelay() error {
	// No public management endpoint. Only a local root-only socket can reload.
	listener, e := net.ListenTCP("tcp4", &net.TCPAddr{Port: 47683})
	if e != nil {
		return e
	}
	defer listener.Close()
	if e = os.Remove(controlAddress()); e != nil && !os.IsNotExist(e) {
		return e
	}
	unix, e := net.Listen("unix", controlAddress())
	if e != nil {
		return e
	}
	defer unix.Close()
	var current atomic.Pointer[liveConfig]
	load := func() bool {
		conf, e := readConfig()
		if e != nil {
			return false
		}
		ctx, cancel := context.WithCancel(context.Background())
		if prev := current.Swap(&liveConfig{conf, ctx, cancel}); prev != nil {
			prev.cancel()
		}
		return true
	}
	if !load() {
		return errors.New("configuration unavailable")
	}
	defer func() { current.Load().cancel() }()
	go func() {
		defer listener.Close()
		for {
			c, e := unix.Accept()
			if e != nil {
				return
			}
			_ = c.SetDeadline(time.Now().Add(2 * time.Second))
			var buf [1]byte
			_, e = io.ReadFull(c, buf[:])
			ok := e == nil
			if ok {
				switch buf[0] {
				case 'p':
				case 'r':
					ok = load()
				case 'q':
					listener.Close()
					io.WriteString(c, "ok")
					c.Close()
					return
				default:
					ok = false
				}
			}
			if ok {
				io.WriteString(c, "ok")
			}
			c.Close()
		}
	}()
	slots := make(chan struct{}, 512)
	for {
		c, e := listener.AcceptTCP()
		if e != nil {
			return e
		}
		snap := current.Load()
		select {
		case slots <- struct{}{}:
			go func() { defer func() { <-slots }(); forward(snap.ctx, c, snap.config) }()
		default:
			c.Close()
		}
	}
}
