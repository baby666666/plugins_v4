package main

import (
	"encoding/base64"
	"encoding/hex"
	"errors"
	"fmt"
	"maps"
	"slices"
	"strconv"
	"strings"
	"testing"
)

// Only fixture data is used. No system script or router database is touched.
func nativeFixture(id string) Rule {
	return Rule{ID: id, Enabled: true, Source: "192.168.71.12", Target: "198.51.100.0/24", Ports: "80,443", Proto: "tcp", Exit: "wan1", Priority: 21}
}

type nativeFixtureDB struct {
	rows                               []nativeRow
	reads, writes, failWrite, failRead int
	afterCommit                        bool
}

func (f *nativeFixtureDB) read() ([]nativeRow, error) {
	f.reads++
	if f.reads == f.failRead {
		return nil, errors.New("read failed")
	}
	return slices.Clone(f.rows), nil
}
func (f *nativeFixtureDB) run(path string, a ...string) (string, error) {
	f.writes++
	var err error
	if f.writes == f.failWrite {
		err = errors.New("simulated script error")
		if !f.afterCommit {
			return "", err
		}
	}
	table := strings.TrimSuffix(strings.TrimPrefix(path, "/usr/ikuai/script/"), ".sh")
	if len(nativeColumns[table]) == 0 {
		return "", errors.New("invalid script")
	}
	switch a[0] {
	case "del":
		for i, r := range f.rows {
			if r.table == table && len(a) == 2 && a[1] == fmt.Sprintf("id=%d", r.id) {
				f.rows = slices.Delete(f.rows, i, i+1)
				return "", err
			}
		}
		return "", errors.New("wrong id or unsafe deletion")
	case "add":
		row := nativeRow{table, int64(f.writes + 100), map[string]string{}}
		for _, arg := range a[1:] {
			k, v, _ := strings.Cut(arg, "=")
			switch k {
			case "src_addr", "dst_addr", "src_port", "dst_port", "domain", "time":
				raw, e := base64.StdEncoding.DecodeString(v)
				if e != nil {
					return "", e
				}
				v = string(raw)
			}
			row.fields[k] = v
		}
		f.rows = append(f.rows, row)
		return strconv.FormatInt(row.id, 10), err
	}
	return "", errors.New("unexpected action")
}

func TestNativeFormat(t *testing.T) {
	r := nativeFixture("1234abcd")
	spec := nativeSpec(r)
	if spec.table != nativeIP || spec.fields["src_addr"] != `{"custom":["192.168.71.12"],"object":[]}` ||
		spec.fields["dst_addr"] != `{"custom":["198.51.100.0/24"],"object":[]}` ||
		spec.fields["dst_port"] != `{"custom":["80","443"],"object":[]}` ||
		!slices.Contains(spec.args(), "src_addr=eyJjdXN0b20iOlsiMTkyLjE2OC43MS4xMiJdLCJvYmplY3QiOltdfQ==") {
		t.Fatalf("bad IP row: %#v", spec)
	}
	r.Target = "example.org"
	r.Priority = 31
	r.Proto = "any"
	r.Ports = ""
	spec = nativeSpec(r)
	if spec.table != nativeDomain || !slices.Contains(spec.args(), "domain=eyJjdXN0b20iOlsiZXhhbXBsZS5vcmciXSwib2JqZWN0IjpbXX0=") {
		t.Fatalf("bad domain row: %#v", spec)
	}
	parts := []string{nativeDomain, "33"}
	for _, k := range nativeColumns[nativeDomain] {
		parts = append(parts, hex.EncodeToString([]byte(spec.fields[k])))
	}
	raw := strings.Join(parts, "|")
	rows, err := nativeParse(raw)
	if err != nil || len(rows) != 1 || rows[0].id != 33 || !rows[0].matches(spec) {
		t.Fatal("database decode mismatch", err)
	}
	for _, bad := range []string{"bad|line", raw + "|field", strings.Replace(raw, "|33|", "|0|", 1), raw + "zz"} {
		if _, e := nativeParse(bad); e == nil {
			t.Fatal("accepted malformed database row")
		}
	}
}

func TestNativeLifecycle(t *testing.T) {
	f := new(nativeFixtureDB)
	d := nativeDriver{f.read, f.run}
	r := nativeFixture("1234abcd")
	frozen, relay := nativeFixture("11111111"), nativeFixture("22222222")
	frozen.Enabled = false
	relay.Exit = "@12345678"
	skip := []Rule{frozen, relay}
	if e := d.sync(nil, skip); e != nil || f.reads != 0 || f.writes != 0 {
		t.Fatal("non-native rules touched firmware", e)
	}
	a := []Rule{r}
	if e := d.sync(nil, a); e != nil || !d.statuses(a)[r.ID] {
		t.Fatal("add", e)
	}
	if e := d.sync(a, a); e != nil || f.writes != 1 {
		t.Fatal("duplicate on restart", e)
	}
	f.rows = nil
	if d.statuses(a)[r.ID] {
		t.Fatal("missing row reported enabled")
	}
	if e := d.sync(a, a); e != nil || len(f.rows) != 1 {
		t.Fatal("did not restore missing row", e)
	}
	r.Target = "example.org"
	r.Ports = ""
	r.Proto = "any"
	r.Priority = 31
	b := []Rule{r}
	if e := d.sync(a, b); e != nil || len(f.rows) != 1 || !d.statuses(b)[r.ID] || d.statuses(a)[r.ID] {
		t.Fatal("cross-table change", e)
	}
	if e := d.sync(b, nil); e != nil || len(f.rows) != 0 {
		t.Fatal("delete", e)
	}
}

func TestNativeOwnership(t *testing.T) {
	r := nativeFixture("1234abcd")
	s := nativeSpec(r)
	s.id = 7
	desired := []Rule{r}
	for _, k := range []string{"tagname", "comment", "enabled", "dst_addr", "interface"} {
		changed := s
		changed.fields = maps.Clone(s.fields)
		changed.fields[k] = "other"
		f := &nativeFixtureDB{rows: []nativeRow{changed}}
		d := nativeDriver{f.read, f.run}
		if e := d.sync(desired, nil); e == nil || f.writes != 0 || d.statuses(desired)[r.ID] {
			t.Fatalf("manually changed %s was not protected", k)
		}
	}
	f := &nativeFixtureDB{rows: []nativeRow{s}}
	d := nativeDriver{f.read, f.run}
	if e := d.sync(nil, desired); e == nil || f.writes != 0 {
		t.Fatal("adopted preexisting user entry")
	}
	f.rows = append(f.rows, s)
	if e := d.sync(desired, nil); e == nil || f.writes != 0 {
		t.Fatal("deleted an ambiguous entry")
	}
	f.rows = []nativeRow{s}
	reread := func() ([]nativeRow, error) {
		if f.reads == 1 {
			f.rows[0].id++
		}
		return f.read()
	}
	f.reads = 0
	if e := (nativeDriver{reread, f.run}).sync(desired, nil); e == nil || f.writes != 0 {
		t.Fatal("stale id was not rejected")
	}
}

func TestNativeRollback(t *testing.T) {
	first := nativeFixture("1234abcd")
	prev := nativeSpec(first)
	prev.id = 9
	other := nativeSpec(nativeFixture("99999999"))
	other.id = 10
	replaced := first
	replaced.Exit = "wan2"
	next := []Rule{replaced, nativeFixture("abcd1234")}
	for _, after := range []bool{false, true} {
		for at := 1; at <= 3; at++ {
			f := &nativeFixtureDB{rows: []nativeRow{prev, other}, failWrite: at, afterCommit: after}
			d := nativeDriver{f.read, f.run}
			e := d.sync([]Rule{first}, next)
			n, err := nativeFind(f.rows, first.ID)
			if e == nil || err != nil || !n.matches(prev) || len(f.rows) != 2 {
				t.Fatalf("write %d, after=%v: rollback failed: %v %#v", at, after, e, f.rows)
			}
			if x, _ := nativeFind(f.rows, "99999999"); x.id != other.id || !x.matches(other) {
				t.Fatal("changed unrelated rule")
			}
		}
	}
	f := &nativeFixtureDB{failRead: 3}
	d := nativeDriver{f.read, f.run}
	if e := d.sync(nil, []Rule{first}); e == nil || len(f.rows) != 0 {
		t.Fatal("lost confirmation did not roll back an acknowledged insert")
	}
}
