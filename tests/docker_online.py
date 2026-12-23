"""Offline router installer tests. Files, transfers and service hooks are private fixtures."""
import hashlib
import io
import json
import os
from pathlib import Path
import shutil
import sqlite3
import subprocess
import sys
import tarfile
import tempfile
import time

repo = Path(__file__).resolve().parents[1]
src = repo / 'plugins/dockerentry/script'
bash = os.environ.get('BASH_BIN',shutil.which('bash'))
name = 'plugin-docker-x86_64-v1.1.27-Build202612221940.ipk'
meta = dict(name='docker', version='1.1.27', type='external', manufacturer='plugins_v4')

def exe(p, s):
    p.write_text(s)
    p.chmod(0o755)

def rewrite(s):
    for part in ('/tmp/', '/etc/', '/usr/sbin/'):
        s = s.replace(part, '$FIXTURE'+part)
    return s.replace('sleep 1\n','sleep 0.09\n')

def fixture(t,case):
    bindir=t/'bin'
    root=t/'tmp/iktmp/plugins'
    install=root/'dockerentry'
    parts=install/'script'
    store=t/'etc/log/plugins'
    config=t/'etc/mnt/plugins/configs/config.sh'
    db=t/'etc/mnt/ikuai/docker.db'
    for p in (bindir,parts,store,config.parent,db.parent,root/'logs',install/'html'):
        p.mkdir(parents=True)
    (t/'tmp/iktmp/import').mkdir()
    (t/'tmp/iktmp/import/file').write_bytes(b'unrelated upload')
    config.write_text(f'# fixture\nEXT_PLUGIN_INSTALL_DIR={root}\nEXT_PLUGIN_IPK_DIR={store}\nEXT_PLUGIN_RUN_INMEM={"no" if case=="external" else "yes"}\n')
    with sqlite3.connect(db) as con:
        con.execute('CREATE TABLE global(id INTEGER,enabled TEXT)')
        con.execute('INSERT INTO global VALUES (1,?)',('yes' if case=='enabled' else 'no',))
    for n in ('online.sh','preflight.sh'):
        modified=rewrite((src/n).read_text())
        assert 'FIXTURE/tmp/ikplugin-dockerentry-job' in modified
        (parts/n).write_text(modified)
    (parts/'paths.sh').write_text('''docker_engine_state() {
        case "$CASE" in running) echo running;; conflict) echo conflict;;
        *) if [ -d "$1" ]; then echo owned; else echo free; fi;; esac
    }''')
    exe(bindir/'stat',f'''#!{sys.executable}
import sys,os
s=os.stat(sys.argv[3])
print({{'%a':oct(s.st_mode & 511)[2:],'%Y':int(s.st_mtime),'%d':s.st_dev,'%s':s.st_size,
'%d:%a:%u:%g':f'{{s.st_dev}}:{{s.st_mode&511:o}}:{{s.st_uid}}:{{s.st_gid}}',
'%d:%i:%s:%Y':f'{{s.st_dev}}:{{s.st_ino}}:{{s.st_size}}:{{int(s.st_mtime)}}'}}[sys.argv[2]])
''')
    if not shutil.which('flock'):
        exe(bindir/'flock',f'''#!{sys.executable}
import fcntl,sys
try: fcntl.flock(int(sys.argv[-1]),fcntl.LOCK_EX|fcntl.LOCK_NB)
except BlockingIOError: sys.exit(1)
''')
    exe(bindir/'df','''#!/bin/sh
if [ "$CASE" = space ]; then echo "vol 21 20 1 96% /"; else echo "vol 700000 5000 695000 1% /"; fi
''')
    exe(bindir/'curl','''#!/bin/sh
echo "$*" >> "$FIXTURE/requests"
while [ $# -gt 1 ]; do
  if [ "$1" = -o ]; then output=$2; shift; fi
  shift
done
case "$CASE" in
network) exit 7;;
dns) exit 6;;
source) exit 22;;
timeout) exit 28;;
tls) exit 35;;
certificate) exit 60;;
truststore) exit 77;;
toobig) exit 63;;
short) echo unfinished > "$output"; exit 0;;
changed) echo '#change' >> "$FIXTURE/etc/mnt/plugins/configs/config.sh";;
refreshed|same-stat)
  conf="$FIXTURE/etc/mnt/plugins/configs/config.sh"
  cp -p "$conf" "$conf.duplicate"
  if [ "$CASE" = refreshed ]; then
    mv "$conf.duplicate" "$conf"
  else
    printf '#' | dd of="$conf" bs=1 seek=1 count=1 conv=notrunc 2>/dev/null
    touch -r "$conf.duplicate" "$conf"
  fi;;
recipe-change) echo "version changed" >> "$FIXTURE/tmp/iktmp/plugins/dockerentry/script/download";;
recipe-refresh)
  recipe="$FIXTURE/tmp/iktmp/plugins/dockerentry/script/download"
  cp -p "$recipe" "$recipe.new"
  mv "$recipe.new" "$recipe";;
slow|cancel)
  head -c 200 "$FIXTURE/package" > "$output"
  sleep 1;;
esac
cp "$FIXTURE/package" "$output"
if [ "$CASE" = hash ]; then printf z | dd of="$output" bs=1 count=1 conv=notrunc 2>/dev/null; fi
''')
    hooks={'html/metadata.json':json.dumps(meta).encode(),
           'blob':os.urandom(65536),
           'script/prepare_engine.sh':b'if [ "$CASE" = unpack ]; then exit 10; fi\nexit 0\n',
           'install.sh':b'''echo "$1" >> "$FIXTURE/calls"
status="$FIXTURE/tmp/iktmp/plugins/logs/docker-install.state"
if [ "$CASE" = failed ]; then echo components > "$status"; exit 1; fi
if [ "$CASE" = incomplete ]; then echo installing > "$status"; exit 0; fi
echo ready > "$status"
'''}
    pkg=t/'package'
    with tarfile.open(pkg,'w:gz') as tar:
        for n,data in hooks.items():
            member=tarfile.TarInfo('./'+n)
            member.size=len(data)
            tar.addfile(member,io.BytesIO(data))
    size=pkg.stat().st_size
    descriptor=dict(file=name,bytes=size,version='1.1.27',sha256=hashlib.sha256(pkg.read_bytes()).hexdigest())
    if case=='malformed':descriptor['file']='unsupported.ipk'
    (install/'html/docker-package.json').write_text(json.dumps(descriptor))
    (parts/'download').write_text('{file} {version} {bytes} {sha256}\n'.format(**descriptor))
    (parts/'requirements').write_text(f'{size} 300000\n')
    if case in ('upgrade','failed','incomplete','newer','foreign','unpack'):
        (root/'docker/html').mkdir(parents=True)
        (root/'docker/html/metadata.json').write_text(json.dumps(dict(meta,version='1.1.99' if case=='newer' else '1.1.26',type='internal' if case=='foreign' else 'external')))
        (store/'docker.ipk').write_bytes(b'previous')
        (root/'logs/docker-install.state').write_text('ready\n')
    if case=='busy':(root/'logs/docker-install.state').write_text('installing\n')
    return root,store,parts

def run(t,case,expected):
    root,store,parts=fixture(t,case)
    env=dict(PATH=str(t/'bin')+':'+str(Path(bash).parent)+':'+os.environ['PATH'],FIXTURE=str(t),CASE=case)
    state=t/'tmp/ikplugin-dockerentry-job/state'
    def action(cmd):
        code='''source "$1/preflight.sh"
json_append() { echo "$online_status $online_bytes $online_error $online_required_kb"; }
'''
        return subprocess.check_output([bash,'-c',code+cmd,'test',str(parts)],text=True,env=env,timeout=8).strip()
    assert action('__show_preflight').startswith('idle 0 none '),case
    action('start')
    def wait(what):
        end=time.monotonic()+12
        while time.monotonic()<end:
            val=state.read_text().split()
            if val[0] in what:return val
            time.sleep(.03)
        raise AssertionError((case,what,val))
    if case in ('slow','cancel'):
        wait(['downloading'])
        action('start')
        online=action('__show_preflight').split()
        assert online[0]=='downloading',online
        if case=='cancel':action('stop')
    status,bytes_read,error=wait(['done','error','cancelled'])
    assert (status if status!='error' else error)==expected,(case,status,error)
    assert action('__show_preflight').startswith(f'{status} {bytes_read} {error} ')
    assert (t/'tmp/iktmp/import/file').read_bytes()==b'unrelated upload'
    if (t/'requests').exists():
        calls=(t/'requests').read_text().splitlines()
        assert len(calls)==1 and calls[0].endswith('https://baby666666.github.io/plugins_v4/ipk/'+name)
    if status=='done':
        assert int(bytes_read)==(t/'package').stat().st_size
        assert (t/'calls').read_text().strip()=='new'
        if case=='external':assert not (store/'docker.ipk').exists()
        else:assert (store/'docker.ipk').read_bytes()==(t/'package').read_bytes()
    elif case in ('failed','incomplete','unpack'):
        assert json.loads((root/'docker/html/metadata.json').read_text())['version']=='1.1.26'
        assert (store/'docker.ipk').read_bytes()==b'previous'
        assert (root/'logs/docker-install.state').read_text().strip()=='ready'
    else:assert not (t/'calls').exists()
    assert not list(root.glob('.docker-stage.*')) and not list(store.glob('.docker-download.*'))
    state.write_text('downloading 123 none\n')
    assert action('__show_preflight').startswith('error 123 interrupted ')
    state.write_text('rechecking 0 none\n')
    assert action('__show_preflight').startswith('error 0 interrupted ')
    saved=store/'.dockerentry-ready'
    if case in ('failed','incomplete','unpack'):
        assert saved.read_bytes()==(t/'package').read_bytes()
    else:
        assert not saved.exists()
    print('PASS',case,flush=True)

def cached(t,case):
    external=case=='external-retry'
    root,store,parts=fixture(t,'external' if external else 'fresh')
    job=t/'tmp/ikplugin-dockerentry-job'
    state=job/'state'
    retry=(parts if external else store)/'.dockerentry-ready'
    cache=store/'docker.ipk'
    pkg=(t/'package').read_bytes()
    env=dict(PATH=str(t/'bin')+':'+str(Path(bash).parent)+':'+os.environ['PATH'],FIXTURE=str(t))
    def attempt(mode,expected):
        subprocess.run([bash,str(parts/'online.sh'),'start'],check=True,env=dict(env,CASE=mode),timeout=8)
        stop=time.monotonic()+15
        while time.monotonic()<stop:
            status,downloaded,reason=state.read_text().split()
            if status in ('done','error','cancelled'):break
            time.sleep(.03)
        assert (status if status!='error' else reason)==expected,(case,status,reason)
        if status=='done':assert int(downloaded)==len(pkg)
        assert (t/'tmp/iktmp/import/file').read_bytes()==b'unrelated upload'
    def calls():
        return len((t/'requests').read_text().splitlines()) if (t/'requests').exists() else 0
    if case in ('installed-copy','invalid-installed'):
        cache.write_bytes(pkg if case=='installed-copy' else bytes(len(pkg)))
        inode=cache.stat().st_ino
        attempt('network' if case=='installed-copy' else 'fresh','done')
        assert calls()==(0 if case=='installed-copy' else 1)
        if case=='installed-copy':assert cache.stat().st_ino==inode
    else:
        attempt('unpack' if external else 'failed','space' if external else 'install')
        assert calls()==1 and retry.read_bytes()==pkg and not cache.exists()
        if case=='damaged-retry':
            retry.write_bytes(bytes(len(pkg)))
            attempt('fresh','done')
            assert calls()==2
        else:
            # Network unavailable on the second click. Only local verification
            # and activation can succeed, and there is no browser in this test.
            attempt('network','done')
            assert calls()==1
    assert not retry.exists()
    if external:assert not cache.exists()
    else:assert cache.read_bytes()==pkg
    assert (root/'logs/docker-install.state').read_text().strip()=='ready'
    assert not list(root.glob('.docker-stage.*')) and not list(store.glob('.docker-download.*'))
    print('PASS',case,flush=True)

cases=dict(fresh='done',external='done',upgrade='done',slow='done',cancel='cancelled',
           hash='hash',network='network',short='size',toobig='size',space='space',
           dns='dns',source='source',timeout='timeout',tls='tls',
           certificate='certificate',truststore='certificate',
           busy='busy',malformed='unsupported',running='active',enabled='active',
           newer='conflict',foreign='conflict',conflict='conflict',changed='changed',
           unpack='space',failed='install',incomplete='install')
cases.update({'refreshed':'done','same-stat':'changed','recipe-change':'changed','recipe-refresh':'done'})
if __name__=='__main__':
    for c,result in cases.items():
        with tempfile.TemporaryDirectory() as td:run(Path(td),c,result)
    retries=('retry','external-retry','damaged-retry','installed-copy','invalid-installed')
    for c in retries:
        with tempfile.TemporaryDirectory() as td:cached(Path(td),c)
    print(len(cases)+len(retries),'offline router tasks passed')
