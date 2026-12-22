// Local adapter for the plugin manager, which supports RPC but not WebSockets.
// It has no network listener or selectable destination. ttyd runs only login.sh.
// Per-tab NaCl boxes keep typed characters out of the management RPC log.
package main

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/binary"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"net"
	"os"
	"os/exec"
	"syscall"
	"time"

	"github.com/gorilla/websocket"
	"golang.org/x/crypto/curve25519"
	"golang.org/x/crypto/nacl/box"
)

const dir = "/tmp/ikplugin-ttyd/"
const maxPacket = 1600

func socket(id []byte) string { return dir + "session-" + hex.EncodeToString(id) + ".sock" }
func main() {
	syscall.Umask(0077)
	if len(os.Args) == 2 && os.Args[1] == "serve" {
		serve()
		return
	}
	if len(os.Args) != 1 {
		return
	}
	raw, err := io.ReadAll(io.LimitReader(os.Stdin, 2*maxPacket+1))
	if err != nil || len(raw) > 2*maxPacket {
		return
	}
	msg, err := hex.DecodeString(string(raw))
	if err != nil || len(msg) < 1 {
		return
	}
	var out []byte
	switch {
	case msg[0] == 1 && len(msg) == 37:
		out = start(msg)
	case msg[0] == 2 && len(msg) > 41:
		sock, err := net.DialTimeout("unix", socket(msg[1:17]), time.Second)
		if err != nil {
			return
		}
		defer sock.Close()
		sock.SetDeadline(time.Now().Add(2 * time.Second))
		if _, err := sock.Write(msg); err != nil {
			return
		}
		sock.(*net.UnixConn).CloseWrite()
		out, _ = io.ReadAll(io.LimitReader(sock, 16384))
	}
	if len(out) > 0 {
		fmt.Print(hex.EncodeToString(out))
	}
}

func start(msg []byte) []byte {
	exe, err := os.Executable()
	if err != nil {
		return nil
	}
	read, write, err := os.Pipe()
	if err != nil {
		return nil
	}
	defer read.Close()
	cmd := exec.Command(exe, "serve")
	cmd.Env = []string{"LANG=C"}
	cmd.Dir = dir
	cmd.SysProcAttr = &syscall.SysProcAttr{Setsid: true}
	cmd.Stdin = bytes.NewReader(msg)
	cmd.Stdout = write
	err = cmd.Start()
	write.Close()
	if err != nil {
		return nil
	}
	defer cmd.Process.Release()
	read.SetReadDeadline(time.Now().Add(4 * time.Second))
	reply := make([]byte, 49)
	if _, err := io.ReadFull(read, reply); err != nil {
		return nil
	}
	return reply
}

func size(msg []byte) []byte {
	cols := binary.BigEndian.Uint16(msg)
	rows := binary.BigEndian.Uint16(msg[2:])
	if cols < 15 || cols > 320 || rows < 4 || rows > 120 {
		return nil
	}
	return []byte(fmt.Sprintf(`{"AuthToken":"","columns":%d,"rows":%d}`, cols, rows))
}
func send(ws *websocket.Conn, msg []byte) error {
	if len(msg) == 0 {
		return errors.New("empty")
	}
	ws.SetWriteDeadline(time.Now().Add(time.Second))
	return ws.WriteMessage(websocket.BinaryMessage, msg)
}
func serve() {
	msg, err := io.ReadAll(io.LimitReader(os.Stdin, 38))
	if err != nil || len(msg) != 37 || msg[0] != 1 {
		return
	}
	pub, priv, err := box.GenerateKey(rand.Reader)
	if err != nil {
		return
	}
	peer := (*[32]byte)(msg[1:33])
	if _, err := curve25519.X25519(priv[:], peer[:]); err != nil {
		return
	}
	var shared [32]byte
	box.Precompute(&shared, peer, priv)
	var id [16]byte
	if _, err := rand.Read(id[:]); err != nil {
		return
	}
	ln, err := net.ListenUnix("unix", &net.UnixAddr{Name: socket(id[:]), Net: "unix"})
	if err != nil {
		return
	}
	defer ln.Close()
	dialer := websocket.Dialer{
		HandshakeTimeout: 2 * time.Second, Subprotocols: []string{"tty"},
		NetDialContext: func(ctx context.Context, _, _ string) (net.Conn, error) {
			var d net.Dialer
			return d.DialContext(ctx, "unix", dir+"backend.sock")
		},
	}
	ws, _, err := dialer.Dial("ws://localhost/ws", nil)
	if err != nil {
		return
	}
	defer ws.Close()
	if send(ws, size(msg[33:])) != nil {
		return
	}
	if _, err := os.Stdout.Write(append(append([]byte{1}, id[:]...), pub[:]...)); err != nil {
		return
	}
	os.Stdout.Close()
	output := make(chan []byte, 16)
	defer func() { _ = ws.Close() }()
	go func() {
		defer close(output)
		ws.SetReadLimit(512 * 1024)
		for {
			_, p, err := ws.ReadMessage()
			if err != nil {
				return
			}
			if len(p) == 0 || p[0] != '0' {
				continue
			}
			p = p[1:]
			for len(p) > 0 {
				n := min(4096, len(p))
				output <- p[:n]
				p = p[n:]
			}
		}
	}()
	last := time.Now()
	var seq uint64
	var rest []byte
	for time.Since(last) < 10*time.Minute {
		ln.SetDeadline(time.Now().Add(20 * time.Second))
		client, err := ln.AcceptUnix()
		if err != nil {
			return
		}
		client.SetDeadline(time.Now().Add(2 * time.Second))
		pkt, err := io.ReadAll(io.LimitReader(client, maxPacket+1))
		if err != nil || len(pkt) > maxPacket || len(pkt) <= 41 || pkt[0] != 2 || !bytes.Equal(pkt[1:17], id[:]) || binary.BigEndian.Uint64(pkt[17:25]) != seq {
			client.Close()
			continue
		}
		var nonce [24]byte
		copy(nonce[:16], id[:])
		binary.BigEndian.PutUint64(nonce[16:], seq*2)
		plain, ok := box.OpenAfterPrecomputation(nil, pkt[25:], &nonce, &shared)
		if !ok || len(plain) == 0 {
			client.Close()
			continue
		}
		stop := false
		switch plain[0] {
		case 0: // receive
		case 1: // input for the local ttyd SSH client
			last = time.Now()
			stop = send(ws, append([]byte{'0'}, plain[1:]...)) != nil
		case 2:
			if len(plain) != 5 || size(plain[1:]) == nil {
				stop = true
			} else {
				stop = send(ws, append([]byte{'1'}, size(plain[1:])...)) != nil
			}
		default:
			stop = true
		}
		if !stop && len(rest) == 0 {
			select {
			case q, open := <-output:
				rest = q
				stop = !open
			case <-time.After(65 * time.Millisecond):
			}
		}
		buf := make([]byte, 1, 4097)
		if stop {
			buf[0] = 1
		}
		for !stop && len(buf) < 4097 {
			n := min(4097-len(buf), len(rest))
			buf = append(buf, rest[:n]...)
			rest = rest[n:]
			if len(rest) != 0 {
				break
			}
			select {
			case q, open := <-output:
				rest = q
				stop = !open
			default:
			}
			if len(rest) == 0 {
				break
			}
		}
		if stop {
			buf[0] = 1
		}
		binary.BigEndian.PutUint64(nonce[16:], seq*2+1)
		seq++
		_, err = client.Write(box.SealAfterPrecomputation(nil, buf, &nonce, &shared))
		client.Close()
		if stop || err != nil {
			return
		}
	}
}
