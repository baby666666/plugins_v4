//go:build !linux

package main

import (
	"errors"
	"net"
	"net/netip"
)

func originalDestination(c *net.TCPConn) (netip.AddrPort, error) {
	return netip.AddrPort{}, errors.New("Linux required")
}
