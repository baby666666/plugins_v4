package main

import (
	"encoding/binary"
	"net"
	"net/netip"
	"syscall"
	"unsafe"
)

func originalDestination(c *net.TCPConn) (netip.AddrPort, error) {
	raw, e := c.SyscallConn()
	if e != nil {
		return netip.AddrPort{}, e
	}
	var sa [16]byte
	l := uint32(len(sa))
	var errno syscall.Errno
	e = raw.Control(func(fd uintptr) {
		const originalDst = 80
		_, _, errno = syscall.Syscall6(syscall.SYS_GETSOCKOPT, fd, syscall.SOL_IP, originalDst, uintptr(unsafe.Pointer(&sa[0])), uintptr(unsafe.Pointer(&l)), 0)
	})
	if e != nil {
		return netip.AddrPort{}, e
	}
	if errno != 0 {
		return netip.AddrPort{}, errno
	}
	if l != 16 || binary.NativeEndian.Uint16(sa[:2]) != syscall.AF_INET {
		return netip.AddrPort{}, syscall.EINVAL
	}
	return netip.AddrPortFrom(netip.AddrFrom4([4]byte(sa[4:8])), binary.BigEndian.Uint16(sa[2:4])), nil
}
