"""Rebuild the static x86-64 Linux client without starting a service.

Use Git, Python 3.11 and Zig 0.14.1. Copy this file to a new, empty build
directory outside the plugin repository. Run these commands there after
placing the Zig 0.14.1 executable on PATH or setting ZIG to its full path.

    git clone --depth 1 --branch 1.16.2 https://github.com/zerotier/ZeroTierOne.git zt
    python3.11 build_zero.py

Source revision fe29cd88886e4f58547ba7f740b2d73eb49ab222 is checked before
building the MPL-2.0 client. This excludes the optional controller and
Rust SSO components. A temporary copy of AES_aesni.cpp supplies the target
feature required by LLVM 19 for the dispatched AVX-512 routine.

Keep the source checkout pristine. Use an empty directory on each rebuild.
After isolated validation, the output zerotier-one belongs in bin/ alongside
NOTICE.txt. Do not include build directories in the plugin package.
"""
import pathlib,subprocess,os,re,concurrent.futures,sys
if not __debug__: raise SystemExit('Python optimization must be disabled for validation')
p=pathlib.Path(__file__).resolve().parent
src=p/'zt'
assert subprocess.check_output(['git','rev-parse','HEAD'],cwd=src,text=True).strip()=='fe29cd88886e4f58547ba7f740b2d73eb49ab222'
assert not subprocess.check_output(['git','status','--porcelain'],cwd=src,text=True).strip()
out=p/'obj'
out.mkdir()
env={**os.environ,'ZIG_LOCAL_CACHE_DIR':str(p/'zig_local'),'ZIG_GLOBAL_CACHE_DIR':str(p/'zig_global')}
zig=os.environ.get('ZIG','zig')
assert subprocess.check_output([zig,'version'],env=env,text=True).strip()=='0.14.1'
names=re.findall(r'((?:node|osdep|service)/[A-Za-z0-9_]+)\.o',(src/'objects.mk').read_text())+['osdep/LinuxEthernetTap','osdep/LinuxNetLink','osdep/PortMapper','one']
files=[n+'.cpp' for n in names]+['ext/libnatpmp/natpmp.c','ext/libnatpmp/getgateway.c','ext/http-parser/http_parser.c']
files+=['ext/miniupnpc/'+n+'.c' for n in 'connecthostport igd_desc_parse minisoap minissdpc miniupnpc miniwget minixml portlistingparse receivedata upnpcommands upnpdev upnperrors upnpreplyparse'.split()]
assert all((src/f).is_file() and not (src/f).is_symlink() for f in files)
flags=['-target','x86_64-linux-musl','-Os','-fPIC','-fPIE','-fstack-protector-strong','-pthread','-DNDEBUG','-DZT_BUILD_PLATFORM=1','-DZT_BUILD_ARCHITECTURE=2','-DZT_SOFTWARE_UPDATE_DEFAULT="disable"','-isystem','ext','-Iext/opentelemetry-cpp-api-only/include','-Iext/prometheus-cpp-lite-1.0/core/include','-Iext/prometheus-cpp-lite-1.0/simpleapi/include','-DZT_USE_MINIUPNPC','-DMINIUPNP_STATICLIB','-DMINIUPNPC_SET_SOCKET_TIMEOUT','-DMINIUPNPC_GET_SRC_ADDR','-D_DEFAULT_SOURCE','-D_XOPEN_SOURCE=600','-DOS_STRING="Linux"','-DMINIUPNPC_VERSION_STRING="2.0"','-DUPNP_VERSION_STRING="UPnP/1.1"','-DENABLE_STRNATPMPERR']
def cc(f):
 obj=out/(f.replace('/','_')+'.o')
 if not obj.is_file():
  if f=='node/AES_aesni.cpp':
   # LLVM 19 requires the EVEX512 feature on this CPUID-dispatched AVX-512 routine.
   s=(src/f).read_text()
   original='sse4,aes,avx,avx2,vaes,avx512f,avx512bw'
   assert s.count(original)==1
   unit=out/'AES_aesni.cpp'
   unit.write_text(s.replace(original,original+',evex512'))
   f=str(unit)
  cmd=[zig]+(['c++','-std=c++17'] if f.endswith('cpp') else ['cc'])+flags+['-Inode','-c',f,'-o',str(obj)]
  r=subprocess.run(cmd,cwd=src,env=env,capture_output=True,text=True)
  if r.returncode:
   print('error',f,r.stderr[:1250],flush=True);return None
 return str(obj)
with concurrent.futures.ThreadPoolExecutor(5) as pool:objs=list(pool.map(cc,files))
if not all(objs):sys.exit(1)
print('Built objects',len(objs),flush=True)
subprocess.run([zig,'c++','-target','x86_64-linux-musl','-static','-pthread','-Os','-Wl,-z,noexecstack','-s','-o',str(p/'zerotier-one'),*objs],cwd=src,env=env,check=True)

