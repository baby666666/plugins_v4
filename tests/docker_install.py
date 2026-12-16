"""Docker plugin fixture matrix. No third-party executable or live device used."""
import hashlib, lzma, shutil, subprocess, sys, tarfile, tempfile
from pathlib import Path
base=Path(__file__).resolve().parent
src=base.parent/'plugins/docker'
bins='docker docker-compose docker-proxy docker-init dockerd containerd containerd-shim-runc-v2 runc'.split()
source={p:(src/p).read_text() for p in ('install.sh','script/paths.sh','script/install_guard.sh','script/prepare_engine.sh','script/docker_server.sh')}
def rewrite(text,fs):
    text=text.replace('rm -rf "$INSTALL_DIR"','[ "$INSTALL_DIR" = "$EXPECTED" ] && touch "$EXPECTED/uninstall-finished"')
    for prefix in ('/etc/','/usr/','/tmp/','/var/','/proc/'):
        text=text.replace(prefix,'__FIXTURE_ROOT__'+prefix)
    text=text.replace('__FIXTURE_ROOT__',str(fs))
    assert 'rm -rf' not in text
    return text
def executable(path,cmd):
    path.parent.mkdir(parents=True,exist_ok=True)
    path.write_text('#!/bin/bash\n'+cmd+'\n')
    path.chmod(0o755)
class Site:
 def __init__(self,folder,external=False,cache=True):
    self.fs=fs=Path(folder)
    for d in ('tmp/ikpkg','tmp/iktmp/plugins','usr/ikuai/www/plugins','usr/ikuai/function','usr/sbin','var/run','etc/mnt/plugins/configs','etc/disk/test/ik-plugin-dir','etc/log/plugins','proc','stubs'):
        (fs/d).mkdir(parents=True,exist_ok=True)
    self.dest=d=fs/('etc/disk/test/ik-plugin-dir' if external else 'tmp/iktmp/plugins')/'docker'
    self.ipk=fs/('etc/disk/test/ik-plugin-dir' if external else 'etc/log/plugins')/'docker.ipk'
    self.state=fs/'tmp/iktmp/plugins/logs/docker-install.state'
    (fs/'etc/mnt/plugins/configs/config.sh').write_text(f'EXT_PLUGIN_INSTALL_DIR={d.parent}\nEXT_PLUGIN_IPK_DIR={self.ipk.parent}\nEXT_PLUGIN_LOG_DIR={self.state.parent}\nEXT_PLUGIN_RUN_INMEM={"yes" if cache else "no"}\n')
    (fs/'proc/mounts').write_text('tmpfs /tmp tmpfs rw 0 0\n')
    executable(fs/'stubs/pidof','[ "$FAKE_PID" = yes ]')
    executable(fs/'stubs/xzcat',f'exec "{sys.executable}" -c \'import sys,lzma;sys.stdout.buffer.write(lzma.open(sys.argv[1],"rb").read())\' "$1"')
    executable(fs/'stubs/df','[ "$LOW_SPACE" = yes ] && echo "disk 10 9 1 90% /" || echo "disk 123456 10 123446 0% /"')
    self.env={'PATH':str(fs/'stubs')+':/usr/bin:/bin:/sbin:/usr/sbin','EXPECTED':str(d)}
    self.runpath=fs/'tmp/ikpkg/container-bin'
    self.market=fs/'usr/ikuai/www/plugins/docker'
    self.status=fs/'tmp/iktmp/plugins/docker_installed'
    self.runtime=fs/'stubs/runtime-test'
    test=source['script/docker_server.sh'].split('__market_components_ready()\n',1)[1].split('__show_runtime()',1)[0]
    test='DOCKER_ENGINE_PATH=/tmp/ikpkg/docker\nDOCKERBIN_ENGINE_PATH=/tmp/ikpkg/docker-bin\n__market_components_ready()\n'+test+'\n__market_components_ready'
    executable(self.runtime,rewrite(test,fs))
 def create(self,packed=False):
    d=self.dest
    if d.exists():shutil.rmtree(d)
    for folder in ('script','html','bin'):(d/folder).mkdir(parents=True)
    for key,s in source.items():
        if key=='script/docker_server.sh':continue
        (d/key).write_text(rewrite(s,self.fs))
        (d/key).chmod(0o755)
    for script in ('server','image','network','container'):executable(d/'script'/f'docker_{script}.sh','exit 0')
    executable(d/'script/ikdocker.lua','[ "$FAIL_RUNTIME" != yes ]')
    hashes=[];sizes=[]
    for n in bins:
        path=d/'bin'/n
        executable(path,'[ "$FAIL_COMPOSE" != yes ]' if 'compose' in n else 'exit 0')
        data=path.read_bytes()
        hashes.append(hashlib.sha256(data).hexdigest()+'  bin/'+n+'\n')
        sizes.append(str(len(data))+' bin/'+n+'\n')
        if packed:
            (path.with_suffix('.xz')).write_bytes(lzma.compress(data))
            path.unlink()
    (d/'script/engine.sha256').write_text(''.join(hashes))
    (d/'script/engine.sizes').write_text(''.join(sizes))
    self.cache()
 def cache(self):
    with tarfile.open(self.ipk,'w:gz',format=tarfile.USTAR_FORMAT) as tar:
        tar.add(self.dest/'script/engine.sha256','./script/engine.sha256')
        tar.add(self.dest/'script/engine.sizes','./script/engine.sizes')
        tar.add(self.dest/'bin','./bin')
 def execute(self,argv):
    return subprocess.run(['/bin/bash',*map(str,argv)],cwd=self.fs,env=self.env,capture_output=True,text=True,timeout=8)
 def inspect(self):
    result=self.execute(['-c','. "$EXPECTED/script/paths.sh" && docker_engine_state "$EXPECTED"'])
    assert result.returncode==0,(result.stderr,result.stdout)
    return result.stdout.strip()
 def install(self,want,mode='new'):
    res=self.execute([self.dest/'install.sh',mode])
    assert (res.returncode==0)==(want=='ready') and self.state.read_text()==want+'\n',(want,res.stdout,res.stderr,self.state.read_text() if self.state.exists() else 'missing')
    if want=='ready':
        assert self.inspect()=='owned'
        assert self.execute([self.runtime]).returncode==0
        assert self.status.exists()
    return want
 def uninstall(self):
    res=self.execute([self.dest/'uninstall.sh'])
    assert res.returncode==0 and (self.dest/'uninstall-finished').exists(),(res.stderr,res.returncode)
    assert not (self.ipk.exists() or self.state.exists() or self.status.exists())
cases={
 'clean':'ready','empty':'ready','empty_all':'ready','external':'ready','direct_storage':'ready','packed':'ready','existing_123':'ready','fresh_retry':'ready','reinstall':'ready','reboot':'ready','empty_retry':'ready','preserve_on_uninstall':'ready','runtime_drift':'ready',
 'unknown_hidden':'conflict','existing_native':'conflict','webdir':'conflict','redirect':'conflict','moved_directory':'conflict','incorrect_target':'conflict','occupied_cli':'conflict','mounted_directory':'conflict',
 'running':'active','socket':'active','bad_cache':'cache','cache_corrupt_crc':'cache','cache_mismatch':'cache','missing_cache':'cache',
 'missing_binary':'components','bad_binary':'components','truncated_binary':'components','duplicate_manifest':'components','missing_manifest_item':'components','truncated_xz':'components',
 'space':'space','compose':'compose','runtime':'runtime','empty_failure':'compose'}
out={}
for name,want in cases.items():
 with tempfile.TemporaryDirectory(dir=base) as tmp:
    t=Site(tmp,external=name=='external',cache=name!='direct_storage')
    t.create(packed=name in ('packed','truncated_xz','space'))
    state='free'
    p=t.runpath
    if name in ('empty','empty_all','empty_retry','unknown_hidden','existing_native','mounted_directory','empty_failure','preserve_on_uninstall','runtime_drift'):
        p.mkdir()
        state='empty'
    if name=='empty_all':
        for n in ('docker','docker-bin'):(p.parent/n).mkdir()
    if name=='unknown_hidden':(p/'.hidden').write_text('reserved')
    if name=='existing_native':(p/'dockerd').write_text('native')
    if name=='webdir':t.market.mkdir()
    if name=='mounted_directory':(t.fs/'proc/mounts').write_text('dev '+str(p)+' ext4 rw\n')
    if name=='redirect':p.symlink_to(t.fs/'etc/disk/test')
    if name=='moved_directory':(p.parent/'docker').symlink_to(t.fs/'old/directory/docker')
    if name=='occupied_cli':(t.fs/'usr/sbin/docker').write_text('original')
    if name=='incorrect_target':(t.fs/'usr/sbin/docker-compose').symlink_to(t.fs/'missing')
    if name=='existing_123':
        (p.parent/'docker').symlink_to(t.dest)
        (p.parent/'docker-bin').symlink_to(t.dest/'bin')
        (t.fs/'usr/sbin/docker').symlink_to(p.parent/'docker-bin/docker')
        t.market.symlink_to(p.parent/'docker/html')
        state='owned'
    if name=='running':t.env['FAKE_PID']='yes'
    if name=='socket':
        # Only a local filesystem marker stands in for -S. No socket is bound.
        for path in [t.dest/'script/paths.sh',t.dest/'install.sh']:path.write_text(path.read_text().replace('[ -S ','[ -f '))
        (t.fs/'var/run/docker.sock').write_text('busy')
    if name=='space':t.env['LOW_SPACE']='yes'
    if name in ('compose','empty_failure'):t.env['FAIL_COMPOSE']='yes'
    if name=='runtime':t.env['FAIL_RUNTIME']='yes'
    if name in ('direct_storage','missing_cache'):t.ipk.unlink()
    if name=='bad_cache':t.ipk.write_bytes(t.ipk.read_bytes()[:80])
    if name=='cache_corrupt_crc':
        raw=t.ipk.read_bytes()
        t.ipk.write_bytes(raw[:-8]+bytes([raw[-8]^1])+raw[-7:])
    if name=='cache_mismatch':(t.dest/'script/engine.sha256').write_text('changed\n')
    if name=='missing_binary':(t.dest/'bin/runc').unlink()
    if name=='truncated_binary':(t.dest/'bin/runc').write_bytes(b'x')
    if name=='truncated_xz':(t.dest/'bin/runc.xz').write_bytes(b'x')
    if name=='bad_binary':
        q=t.dest/'bin/runc';q.write_bytes(b'X'+q.read_bytes()[1:])
    if name in ('duplicate_manifest','missing_manifest_item'):
        q=t.dest/'script/engine.sha256';lines=q.read_text().splitlines(keepends=True)
        q.write_text(''.join(lines[:-1]+([lines[0]] if name=='duplicate_manifest' else [])))
        t.cache()
    if want=='conflict':state='conflict'
    if want=='active':state='running'
    assert t.inspect()==state,(name,t.inspect(),state)
    if name in ('fresh_retry','empty_retry'):
        t.env['FAIL_COMPOSE']='yes'
        t.install('compose')
        del t.env['FAIL_COMPOSE']
        assert t.inspect()==state and not t.market.exists()
        t.create()
    if name in ('reinstall','reboot'):
        t.install('ready')
        if name=='reinstall':t.create()
    t.install(want,'boot' if name=='reboot' else 'new')
    if want=='ready':
        if name in ('preserve_on_uninstall','runtime_drift'):
            (p/'runc').unlink();(p/'runc').write_text('native')
            assert t.execute([t.runtime]).returncode!=0
            assert t.inspect()=='conflict'
        t.uninstall()
        if name in ('preserve_on_uninstall','runtime_drift'):
            assert (p/'runc').read_text()=='native' and len(list(p.iterdir()))==1
        elif state=='empty':
            assert p.is_dir() and not p.is_symlink() and not list(p.iterdir())
        else:assert not p.exists()
    if name=='unknown_hidden':assert (p/'.hidden').read_text()=='reserved'
    if name=='existing_native':assert (p/'dockerd').read_text()=='native'
    if name=='empty_failure':assert p.is_dir() and not list(p.iterdir())
    if name=='occupied_cli':assert (t.fs/'usr/sbin/docker').read_text()=='original'
    out[name]={'initial':state,'install_state':want,'passed':True}
    print(name,want,flush=True)
print(len(out),'passed')
