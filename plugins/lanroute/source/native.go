package main

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"maps"
	"os"
	"os/exec"
	"slices"
	"strconv"
	"strings"
	"time"
)

// The router stores decoded JSON, but its add action expects Base64. The
// original domain action always stores priority 31 (validated by the model).
const (
	nativeIP     = "stream_ipport"
	nativeDomain = "stream_domain"
	nativeDB     = "/etc/mnt/ikuai/config.db"
)

var nativeColumns = map[string][]string{
	nativeIP:     strings.Fields("enabled tagname comment interface prio src_addr time type nexthop mode iface_band src_addr_inv dst_addr_inv dst_type area_code protocol dst_addr src_port dst_port"),
	nativeDomain: strings.Fields("enabled tagname comment interface prio src_addr time domain"),
}

type nativeRow struct {
	table  string
	id     int64 // Positive for a row read from the router, zero for desired state.
	fields map[string]string
}

func nativeObject(value string) string {
	if value == "" {
		return ""
	}
	values, _ := json.Marshal(strings.Split(value, ","))
	return `{"custom":` + string(values) + `,"object":[]}`
}

func nativeSpec(r Rule) nativeRow {
	f := map[string]string{
		"enabled": "yes", "tagname": "lr_" + r.ID, "comment": "lanroute_" + r.ID,
		"interface": r.Exit, "prio": strconv.Itoa(r.Priority), "src_addr": nativeObject(r.Source), "time": "",
	}
	if _, ip := prefix4(r.Target); r.Target != "" && !ip {
		f["domain"] = nativeObject(r.Target)
		return nativeRow{table: nativeDomain, fields: f}
	}
	maps.Copy(f, map[string]string{
		"type": "0", "nexthop": "", "mode": "0", "iface_band": "0", "src_addr_inv": "0",
		"dst_addr_inv": "0", "dst_type": "0", "area_code": "", "protocol": r.Proto,
		"dst_addr": nativeObject(r.Target), "src_port": "", "dst_port": nativeObject(r.Ports),
	})
	return nativeRow{table: nativeIP, fields: f}
}

func (r nativeRow) args() []string {
	args := []string{"add"}
	for _, k := range nativeColumns[r.table] {
		v := r.fields[k]
		switch k {
		case "src_addr", "dst_addr", "src_port", "dst_port", "domain", "time":
			v = base64.StdEncoding.EncodeToString([]byte(v))
		}
		args = append(args, k+"="+v)
	}
	return args
}

func (r nativeRow) matches(want nativeRow) bool {
	return r.table == want.table && maps.Equal(r.fields, want.fields)
}

func nativeRun(path string, args ...string) (string, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 45*time.Second)
	defer cancel()
	cmd := exec.CommandContext(ctx, path, args...)
	cmd.Env = []string{"PATH=/usr/bin:/bin:/usr/sbin:/sbin", "HOME=/", "LC_ALL=C"}
	cmd.WaitDelay = 2 * time.Second
	var out bytes.Buffer
	cmd.Stdout = &out // Keep firmware diagnostics off the machine-readable stdout.
	err := cmd.Run()
	return strings.TrimSpace(out.String()), err
}

func nativeInterfaces() []string {
	names := []string{}
	raw, err := nativeRun("/usr/ikuai/script/stream_ipport.sh", "show", "TYPE=interface")
	var result struct {
		Lines [][]string `json:"interface"`
	}
	if err == nil && json.Unmarshal([]byte(raw), &result) == nil {
		for _, line := range result.Lines {
			if len(line) > 0 && linkRE.MatchString(line[0]) && !slices.Contains(names, line[0]) {
				names = append(names, line[0])
			}
		}
	}
	return names
}

// The bundled sqlite3 lacks -readonly and JSON mode. Restrict the connection
// to SELECTs, using only constant column names and hex-encoded field values.
func nativeRead() ([]nativeRow, error) {
	// Reads can overlap the router's own configuration checkpoint.
	// Retry read-only snapshots, never repeat a failed mutation.
	var rows []nativeRow
	var err error
	for _, wait := range []time.Duration{0, 150 * time.Millisecond, 450 * time.Millisecond, 950 * time.Millisecond} {
		time.Sleep(wait)
		rows, err = nativeSnapshot()
		if err == nil {
			return rows, nil
		}
	}
	return nil, err
}
func nativeSnapshot() ([]nativeRow, error) {
	if _, err := os.Stat(nativeDB); err != nil {
		return nil, errors.New("爱快配置库未就绪")
	}
	q := "PRAGMA query_only=ON;BEGIN;"
	for _, tbl := range []string{nativeIP, nativeDomain} {
		q += "SELECT '" + tbl + "',id,hex(" + strings.Join(nativeColumns[tbl], "),hex(") + ") FROM " + tbl +
			" WHERE tagname GLOB 'lr_*' OR comment GLOB 'lanroute_*';"
	}
	raw, err := nativeRun("/usr/bin/sqlite3", "-batch", "-bail", "-noheader", "-init", "/dev/null", "-cmd", ".timeout 1500", nativeDB, q+"COMMIT;")
	if err != nil {
		return nil, fmt.Errorf("读取爱快分流规则失败: %w", err)
	}
	return nativeParse(raw)
}

func nativeParse(raw string) ([]nativeRow, error) {
	var rows []nativeRow
	for _, line := range strings.Split(raw, "\n") {
		if line == "" {
			continue
		}
		a := strings.Split(line, "|")
		keys, ok := nativeColumns[a[0]]
		if !ok || len(a) != len(keys)+2 {
			return nil, errors.New("爱快分流表格式不兼容")
		}
		id, err := strconv.ParseInt(a[1], 10, 64)
		if err != nil || id < 1 {
			return nil, errors.New("爱快规则编号无效")
		}
		r := nativeRow{a[0], id, map[string]string{}}
		for i, key := range keys {
			b, err := hex.DecodeString(a[i+2])
			if err != nil {
				return nil, errors.New("爱快规则字段解析失败")
			}
			r.fields[key] = string(b)
		}
		rows = append(rows, r)
	}
	return rows, nil
}

// Treat a partial marker, a duplicate or a changed row as a conflict. A
// marker alone is never enough to adopt or remove an existing rule.
func nativeFind(rows []nativeRow, id string) (nativeRow, error) {
	var found nativeRow
	for _, r := range rows {
		tag := r.fields["tagname"] == "lr_"+id
		comment := r.fields["comment"] == "lanroute_"+id
		if !tag && !comment {
			continue
		}
		if !tag || !comment || found.id != 0 {
			return nativeRow{}, fmt.Errorf("规则 lr_%s 的标记冲突，请在爱快分流策略中核对", id)
		}
		found = r
	}
	return found, nil
}

func nativeRules(rules []Rule) map[string]nativeRow {
	out := map[string]nativeRow{}
	for _, r := range rules {
		if r.Enabled && !strings.HasPrefix(r.Exit, "@") {
			out[r.ID] = nativeSpec(r)
		}
	}
	return out
}

func nativeStatuses(rules []Rule) map[string]bool {
	d := nativeDriver{nativeRead, nativeRun}
	state := d.statuses(rules)
	for _, ok := range state {
		if !ok {
			time.Sleep(400 * time.Millisecond)
			return d.statuses(rules)
		}
	}
	return state
}

func (d nativeDriver) statuses(rules []Rule) map[string]bool {
	status := map[string]bool{}
	wanted := nativeRules(rules)
	if len(wanted) == 0 {
		return status
	}
	rows, err := d.read()
	for id, w := range wanted {
		r, e := nativeFind(rows, id)
		status[id] = err == nil && e == nil && r.matches(w)
	}
	return status
}

type nativeDriver struct {
	read func() ([]nativeRow, error)
	run  func(string, ...string) (string, error)
}

// A zero row ID means add. Deletion always uses a freshly verified numeric ID.
type nativeStep struct {
	key string
	row nativeRow
}

func (d nativeDriver) lookup(key string) (nativeRow, error) {
	rows, err := d.read()
	if err != nil {
		return nativeRow{}, err
	}
	return nativeFind(rows, key)
}

// Return the exact inverse for each committed step, even on a later failure.
func (d nativeDriver) step(s nativeStep) (nativeStep, error) {
	var undo nativeStep
	current, err := d.lookup(s.key)
	if err != nil {
		return undo, err
	}
	row := s.row
	if current.id != row.id || (row.id > 0 && !current.matches(row)) {
		return undo, fmt.Errorf("规则 lr_%s 已被其他操作修改", s.key)
	}
	var args []string
	if row.id == 0 {
		args = row.args()
	} else {
		args = []string{"del", "id=" + strconv.FormatInt(row.id, 10)}
	}
	out, cmdErr := d.run("/usr/ikuai/script/"+row.table+".sh", args...)
	after, readErr := d.lookup(s.key)
	if row.id > 0 {
		if (readErr == nil && after.id == 0) || (readErr != nil && cmdErr == nil) {
			row.id = 0
			undo = nativeStep{s.key, row}
		}
	} else {
		// Only roll back our own insert, identified by the returned row ID.
		n, e := strconv.ParseInt(out, 10, 64)
		if e == nil && n > 0 {
			row.id = n
			undo = nativeStep{s.key, row}
		}
		if readErr == nil && (after.id != n || !after.matches(row)) {
			readErr = errors.New("新增后读回的编号或内容不匹配")
		}
	}
	if err := errors.Join(cmdErr, readErr); err != nil {
		return undo, fmt.Errorf("爱快 %s %s lr_%s 失败，请核对原生规则: %w", row.table, args[0], s.key, err)
	}
	if undo.key == "" {
		return undo, fmt.Errorf("爱快 %s %s lr_%s 未确认成功，请核对原生规则", row.table, args[0], s.key)
	}
	return undo, nil
}

func (d nativeDriver) sync(oldRules, newRules []Rule) error {
	old, want := nativeRules(oldRules), nativeRules(newRules)
	if len(old)+len(want) == 0 {
		return nil
	}
	rows, err := d.read()
	if err != nil {
		return err
	}
	ids := maps.Clone(old)
	maps.Copy(ids, want)
	var steps, undos []nativeStep
	for _, id := range slices.Sorted(maps.Keys(ids)) {
		before, owned := old[id]
		next, needed := want[id]
		now, e := nativeFind(rows, id)
		if e != nil {
			return e
		}
		if now.id > 0 {
			if !owned || !now.matches(before) {
				return fmt.Errorf("lr_%s 与已保存规则不符，已保留原生条目", id)
			}
			if needed && now.matches(next) {
				continue
			}
			steps = append(steps, nativeStep{id, now})
		}
		if needed {
			steps = append(steps, nativeStep{id, next})
		}
	}
	for _, step := range steps {
		undo, e := d.step(step)
		if undo.key != "" {
			undos = append(undos, undo)
		}
		if e != nil {
			for i := len(undos) - 1; i >= 0; i-- {
				if _, rollbackErr := d.step(undos[i]); rollbackErr != nil {
					e = errors.Join(e, fmt.Errorf("原生规则回滚失败: %w", rollbackErr))
				}
			}
			return e
		}
	}
	return nil
}

func syncNative(oldRules, newRules []Rule) error {
	return (nativeDriver{nativeRead, nativeRun}).sync(oldRules, newRules)
}
