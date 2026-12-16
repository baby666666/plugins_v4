#!/usr/bin/env python3
"""Build deterministic gzip/tar IPKs for the iKuai 4.0.318 plugin manager."""
from __future__ import annotations
import argparse, datetime, gzip, html, hashlib, io, json, lzma, os, re, shutil, tarfile, tempfile
from pathlib import Path
from contextlib import contextmanager

DEFAULT_BUILD = "202612161430"
MOBILE = b"""<style id="ikuai-v4-frame">
@media (max-width: 760px) {
html { -webkit-text-size-adjust:100%; }
body { min-width:0!important; }
body .wrapper, body #app { min-width:0; max-width:100%; box-sizing:border-box; }
body .el-dialog { width:min(94vw,640px)!important; max-height:90vh; overflow:auto; }
body .el-message-box, body .el-select-dropdown, body .el-message { max-width:94vw; min-width:0; }
body .el-dialog__body, body .readme { overflow-wrap:anywhere; }
body .el-dialog__body { padding:14px; }
body .el-input, body .el-select, body .el-textarea { max-width:100%; min-width:0; }
body .el-button { min-height:32px; line-height:1.35; padding:5px 10px; font-size:13px; }
body .el-dialog__footer { display:flex; gap:8px; flex-wrap:wrap; justify-content:flex-end; }
body .el-dialog__footer .el-button { margin:0; }
}
</style>"""

def mobile(data):
    if b'ikuai-v4-frame' in data:
        return data
    if not re.search(br'name\s*=\s*["\x27]viewport',data,re.I):
        data=re.sub(br'<head\b[^>]*>',lambda m:m[0]+b'<meta name="viewport" content="width=device-width,initial-scale=1">',data,count=1,flags=re.I)
    data,count=re.subn(br'</head\s*>',lambda m:MOBILE+m[0],data,count=1,flags=re.I)
    if not count: raise ValueError("Missing HTML head")
    return data

def safe(name):
    if not name or name.startswith('/') or '\\' in name or any(x in ('','.','..') for x in name.split('/')):
        raise ValueError(f'Invalid package path {name!r}')
    return name

@contextmanager
def archive(path,stamp):
    with path.open('wb') as raw, gzip.GzipFile(filename='',mode='wb',fileobj=raw,mtime=0,compresslevel=6) as gz, tarfile.open(fileobj=gz,mode='w|',bufsize=1024*1024) as tar:
        seen=set()
        def add(name,src):
            name=safe(name)
            if name in seen: raise ValueError(f'Duplicate {name}')
            seen.add(name)
            if isinstance(src,Path) and (not src.is_file() or src.is_symlink()):
                raise ValueError(f'Invalid source {src}')
            data=src.read_bytes() if isinstance(src,Path) else src
            if name=='html/index.html':data=mobile(data)
            info=tarfile.TarInfo('./'+name)
            info.size=len(data)
            info.mode=0o755 if data.startswith((b'#!',b'\x7fELF')) or name.endswith(('.sh','.lua')) else 0o644
            info.mtime=stamp
            tar.addfile(info,io.BytesIO(data))
        yield add

def filename(row,arch):
    suffix='' if arch=='all' else '-'+arch
    return f"plugin-{row['name']}{suffix}-v{row['version']}-Build{row['build']}.ipk"

def catalog(out,rows,build_id):
    template=Path(__file__).with_name("catalog.html").read_text()
    articles=[]
    for _, row in rows:
        links=[]
        for arch in row["compatibility"]:
            path="ipk/"+filename(row,arch)
            label="通用" if arch=="all" else arch
            links.append(f'<a download data-cpu="{arch}" href="{path}">{label} ↓</a>')
        alias=html.escape(row['alias'])
        note=html.escape(row['releasenotes'])
        articles.append(f'<article><div class="info"><div class="title"><b>{alias}</b>'
                        f'<small>{row["name"]} · v{row["version"]}</small></div>'
                        f'<p class="note">{note}</p></div><div class="downloads">{"".join(links)}</div></article>')
    page=template.replace("<!--STAMP-->",build_id).replace("<!--PACKAGES-->",'\n'.join(articles))
    (out/'index.html').write_text(page)

def package(root,row,arch,ipk,stamp):
    p=ipk/filename(row,arch)
    meta=json.loads((root/'metadata.json').read_text())
    public={k:row[k] for k in ('name','alias','manufacturer','version','type','description','releasenotes','upgradetype')}
    with archive(p,stamp) as add:
        def include(item):
            src=root/safe(item)
            if src.is_dir():
                for f in sorted(src.rglob('*')):
                    if f.is_symlink(): raise ValueError(str(f))
                    if not f.is_file() or f.name=='.DS_Store' or '__pycache__' in f.parts:continue
                    dest=f.relative_to(root).as_posix()
                    if dest not in ('html/logo.png','html/metadata.json'):add(dest,f)
            else:add(item,src)
        include('html')
        add('html/logo.png',root/'logo.png')
        add('html/metadata.json',json.dumps(public,ensure_ascii=False).encode())
        if row['name']=='dockerentry':
            # Bind this helper to the one matching, locally built engine package.
            candidates=list(ipk.glob(f"plugin-docker-{arch}-v*-Build{row['build']}.ipk"))
            if len(candidates)!=1: raise ValueError("Build docker before dockerentry")
            engine=candidates[0]
            version=engine.name.split('-v')[1].split('-Build')[0]
            with engine.open('rb') as stream:
                engine_sum=hashlib.file_digest(stream,'sha256').hexdigest()
            package_info=dict(file=engine.name, version=version, bytes=engine.stat().st_size,
                              sha256=engine_sum)
            add('html/docker-package.json',json.dumps(package_info).encode())
            add('script/paths.sh',root.parent/'docker/script/paths.sh')
            with tarfile.open(engine,'r:gz') as engine_tar:
                full=sum(int(line.split()[0]) for line in
                         engine_tar.extractfile('./script/engine.sizes').read().splitlines())
            add('script/requirements',f"{engine.stat().st_size} {full}\n".encode())
        include('script')
        include('install.sh')
        if (root/'bin').is_dir():include('bin')
        for item in meta.get('include',[]):include(item)
        bins=meta.get('bin',{}).get(arch,{})
        if isinstance(bins,str):bins=[bins]
        if isinstance(bins,list):bins={n:Path(n).name for n in bins}
        if row['name']=='docker':
            components=[]
            for src,dest in bins.items():
                path=root/safe(src)
                if not path.is_file() or path.is_symlink():raise ValueError(src)
                with (lzma.open if dest.endswith('.xz') else open)(path,'rb') as binary:
                    checksum=hashlib.sha256()
                    size=0
                    while chunk:=binary.read(1024*1024):
                        checksum.update(chunk)
                        size+=len(chunk)
                    digest=checksum.hexdigest()
                components.append((path.stat().st_size,size,digest,dest.removesuffix('.xz')))
            # Largest compressed component first, to release its space before the next.
            components.sort(reverse=True)
            add('script/engine.sha256',''.join(f'{d}  {n}\n' for _,_,d,n in components).encode())
            add('script/engine.sizes',''.join(f'{s} {n}\n' for _,s,_,n in components).encode())
        for src,dest in sorted(bins.items()):add(dest,root/safe(src))
    print(p.name,p.stat().st_size,flush=True)

def build(src,out,build_id,arch):
    def stamp(value):
        if not re.fullmatch(r'[0-9]{12}', value):
            raise ValueError(f'Invalid build ID: {value!r}')
        return int(datetime.datetime.strptime(value,'%Y%m%d%H%M').replace(tzinfo=datetime.timezone.utc).timestamp())
    rows=[]
    for root in sorted(src.iterdir()):
        if not root.is_dir() or root.name.startswith('.'):continue
        if root.is_symlink():raise ValueError(root)
        meta=json.loads((root/'metadata.json').read_text())
        row={k:meta[k] for k in ('name','alias','manufacturer','version','type','description')}
        if not re.fullmatch(r'[\w-]+',row['name'],re.ASCII) or not re.fullmatch(r'\d+\.\d+\.\d+',row['version'],re.ASCII):
            raise ValueError(str(root))
        # Keep tested IPKs at their own build IDs unless a global override is requested.
        row.update(build=build_id if build_id is not None else meta.get('build', DEFAULT_BUILD),upgradetype=meta.get('upgradetype',''),releasenotes=meta.get('releasenotes',''),compatibility=meta.get('arch') or ['all'])
        variants=row['compatibility']
        if len(variants)!=len(set(variants)) or not set(variants)<={'x86_64','arm64','mipsle','all'}:raise ValueError(root)
        if arch and 'all' not in variants:
            if arch not in variants: continue
            row['compatibility']=[arch]
        rows.append((root,row))
    if not rows or len({r['name'].lower() for _,r in rows})!=len(rows):raise ValueError('Missing or duplicate plugins')
    ipk=out/'ipk';ipk.mkdir()
    for root,row in rows:
        package_stamp=stamp(row['build'])
        for cpu in row['compatibility']:package(root,row,cpu,ipk,package_stamp)
    build_id=max(row['build'] for _,row in rows)
    with archive(out/'img.tar.gz',stamp(build_id)) as add:
        for root,row in rows:add(row['name']+'.png',root/'logo.png')
    (out/'plugins.json').write_text(json.dumps([r for _,r in rows],ensure_ascii=False,indent=2)+'\n')
    catalog(out,rows,build_id)
    parts=sorted(f for f in out.rglob('*') if f.is_file())
    (out/'SHA256SUMS').write_text(''.join(f'{hashlib.sha256(f.read_bytes()).hexdigest()}  {f.relative_to(out)}\n' for f in parts))
    print(f'{len(rows)} plugins, {len(parts)-3} IPKs, {sum(p.stat().st_size for p in parts)} bytes')

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source',type=Path)
    parser.add_argument('output',type=Path)
    parser.add_argument('--arch',choices=['x86_64','arm64','mipsle'])
    parser.add_argument('--build',default=os.getenv('IK_BUILD'))
    args=parser.parse_args()
    source=args.source.resolve()
    output=args.output.absolute()
    if output.is_symlink() or output.resolve() in (source,*source.parents) or source in output.resolve().parents:raise ValueError('Source and output overlap')
    if output.exists() and any(p.name not in {'ipk','plugins.json','img.tar.gz','SHA256SUMS','index.html'} for p in output.iterdir()):raise ValueError('Use a separate output directory')
    output.parent.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory(dir=output.parent) as work:
        work=Path(work)
        build(source,work,args.build,args.arch)
        if output.exists():shutil.rmtree(output)
        work.rename(output)

if __name__=='__main__':main()
