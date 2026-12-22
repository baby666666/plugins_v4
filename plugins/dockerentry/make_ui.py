"""Generate only the three local routing changes for the tested 4.0.318 UI.
Usage: python3.11 make_ui.py vendor-web dev27/files/usr/ikuai/www
Neither input tree is modified. No vendor JS is distributed in the IPK.
"""
from hashlib import sha256
from pathlib import Path
import subprocess, tempfile, sys
vendor,custom=map(Path,sys.argv[1:])
here=Path(__file__).resolve().parent/'script'
items=[]
def digest(s):
    return sha256(s.encode()).hexdigest()
def lit(s):
    for c in ('\\','[','.','*','^','$','@'):
        s=s.replace(c,'\\'+c)
    return s
def patch(src,key,expected,changes):
    s=src.read_text()
    assert digest(s)==expected,src
    lines=[]
    for find,replace,count in changes:
        assert s.count(find)==count,(src,find,s.count(find))
        s=s.replace(find,replace)
        dst=replace.replace('\\','\\\\').replace('&','\\&').replace('@','\\@')
        lines.append('s@'+lit(find)+'@'+dst+'@g')
    sed=here/(key+'.sed')
    sed.write_text('\n'.join(lines)+'\n')
    assert subprocess.check_output(['sed','-f',str(sed),str(src)]).decode()==s
    tag=digest(s)
    if key!='map':
        with tempfile.NamedTemporaryFile(suffix='.mjs') as tmp:
            tmp.write(s.encode());tmp.flush()
            subprocess.run(['node','--check',tmp.name],check=True)
        items.append((key,src.name,expected,'ik-docker-'+key+'-'+tag[:12]+'.js',tag))
    return tag
# Load helpers from the installed package. The original modules remain intact.
shared=(here.parent/'html/direct.js').read_text()
subprocess.run(['node','--input-type=module','--check'],input=shared.encode(),check=True)
module='/plugins/dockerentry/direct.js?v='+digest(shared)[:12]
prepare='import{prepareDocker as ikPrepare}from"'+module+'";'
prefix='tabBarExtraContent:'
header='h.jsx("a",{href:"#/docker",style:{display:"inline-flex",justifyContent:"center",alignItems:"center",minHeight:32,padding:"0 11px",fontSize:13,color:"var(--ant-color-primary,#1677d2)",border:"1px solid #acd2f5",borderRadius:6,whiteSpace:"nowrap",textDecoration:"none"},children:"Docker"})'
tools_css = ('.ikDockerTools{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);gap:8px;align-items:stretch}'
             '.ikDockerTools .ant-btn{width:100%;height:100%;min-height:32px}'
             '@media(max-width:760px){.ant-tabs-extra-content:has(>.ikDockerTools){width:100%}'
             '.ikDockerTools{width:100%}}')
patch(vendor/'static/js/index-2yfFesDs.js','market','6f7ca56ef9231c4ae89cc453e66e9a936d7ca35d9f24e0bb11614bee952efda3',
 [
 ('const De=d.memo(',prepare+'const De=d.memo(',1),
 ('const{results:a}=yield pe(),{is_installed:l,is_running:r,upload_path:i,upload_num:o}=a||{};',
  'const ikReply=yield ikPrepare(pe,yield pe(),true);if(!ikReply){ae({isRefresh:!0,isLoading:!1});return}const{results:a}=ikReply,{is_installed:l,is_running:r,upload_path:i,upload_num:o}=a||{};',1),
 (prefix+'P?h.jsx(Ne,',prefix+'h.jsxs("div",{className:"ikDockerTools",children:[h.jsx("style",{children:"'+tools_css+'"}),'+header+',P?h.jsx(Ne,',1),
 ('customCancel:()=>ae({isRefresh:!0,isLoading:!1})}):null})}),H&&','customCancel:()=>ae({isRefresh:!0,isLoading:!1})}):null]})})}),H&&',1)])
patch(vendor/'static/js/index-CbzABIpD.js','install','14e0073903b401b41e1fe6071e0b2fca71191e7791f1262f3c291218211999c9',
 [
 ('const K={card:',prepare+'const K={card:',1),
 ('n("/advancedService/docker")','n("/docker")',2),
 ('const t=yield ae(),{is_installed:s,is_running:i}=t.results||{};',
  'let t;try{t=yield ikPrepare(ae,yield ae())}catch(err){l.error({title:"Docker",content:err.message});return false}if(!t)return false;const{is_installed:s,is_running:i}=t.results||{};',1),
 ('onSuccess:l=>{if(1===(null==a?void 0:a.type)){if(0===l.results.is_installed)',
  'onSuccess:async l=>{if(1===(null==a?void 0:a.type)){try{l=await ikPrepare(ae,l);if(!l){n?.();return}}catch(err){d.error(err.message);n?.();return}if(0===l.results.is_installed)',1)])
patch(custom/'static/js/index-2ztdbKrk.js','engine','bce5518dcdee4555cb7350d2c1a97f8e12fe52edd45ad0297f88f60ac795e1e4',[
 ('export{On as default};','import{directDocker as ikView}from"'+module+'";const ikDockerView=ikView(g,On);export{ikDockerView as default};',1)])
tag='"/static/js/index-2ztdbKrk.js":"/static/js/index-2ztdbKrk.js?v=bce5518dcdee"'
new=','.join('"/static/js/'+src+'":"/static/js/'+dest+'"' for _,src,_,dest,_ in items)
baseline='eb507f70fd71cff58fa004c0c58c7efc3d9534793b456fcce788519e3252b759'
modified=patch(custom/'index.html','map',baseline,[(tag,new,1)])
(here/'restore.sed').write_text('s@'+lit(new)+'@'+tag+'@g\n')
(here/'modules').write_text(''.join(' '.join(v)+'\n' for v in items))
(here/'page').write_text(baseline+' '+modified+'\n')
print(modified)
