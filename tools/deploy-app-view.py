"""Deploy the mobile-only school app presentation to a verified Hosting preview.
Reuses every unchanged hash from the current live manifest. No database access."""
import os, json, runpy
from pathlib import Path
_event = Path(os.environ.get('GITHUB_EVENT_PATH','/nonexistent'))
if _event.is_file() and '[master-appearance]' in (json.loads(_event.read_text()).get('head_commit') or {}).get('message',''):
    runpy.run_path(str(Path(__file__).with_name('deploy-master-appearance.py')), run_name='__main__')
    raise SystemExit(0)
import gzip, hashlib, json, os, re, time, tempfile, urllib.request, urllib.parse, urllib.error
from pathlib import Path
import importlib.util
_spec = importlib.util.spec_from_file_location('school_import_hosting', Path(__file__).with_name('import-hosting.py'))
_module = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_module)
verify = _module.verify
SITE = 'the-one-school-system-zafarwal'
SITE_PATH = 'sites/' + SITE
BASE = 'https://firebasehosting.googleapis.com/v1beta1/'
ORIGIN = 'https://' + SITE + '.web.app'
TOKEN = os.environ['HOSTING_TOKEN']
THEME = Path(__file__).parent / 'darman-theme'
MARKER = b'toss-installed-app-view-v2'

def call(path, method='GET', body=None, **query):
    url = BASE + path + ('?' + urllib.parse.urlencode(query) if query else '')
    data = None if body is None else json.dumps(body).encode()
    req = urllib.request.Request(url, data=data, method=method, headers={'Authorization':'Bearer '+TOKEN,'Content-Type':'application/json'})
    with urllib.request.urlopen(req, timeout=90) as resp:
        return json.load(resp)

def fetch(url):
    req = urllib.request.Request(url, headers={'Accept-Encoding':'identity','Cache-Control':'no-cache'})
    with urllib.request.urlopen(req,timeout=45) as r:
        raw=r.read()
        return gzip.decompress(raw) if r.headers.get('Content-Encoding')=='gzip' else raw

def current():
    return call(SITE_PATH+'/releases',pageSize=1)['releases'][0]['version']['name']

def inventory(version):
    found={}; token=''
    while True:
        q={'pageSize':1000}
        if token:q['pageToken']=token
        result=call(version+'/files',**q)
        for item in result.get('files',[]):
            path='/'+item['path'].lstrip('/')
            if path in found: raise RuntimeError('Duplicate manifest path')
            found[path]=item['hash']
        token=result.get('nextPageToken','')
        if not token:return found

old=current()
assert old.startswith(SITE_PATH+'/versions/')
original=call(old)
files=inventory(old)
assert len(files)>0
if 'fileCount' in original: assert len(files)==int(original['fileCount'])
wanted=dict(files); uploads={}; expected={}
for path, source in [('/app/index.html','installed-app.css')]:
    assert path in files, path
    with tempfile.TemporaryDirectory() as tmp:
        _module.restore(Path(tmp), {'path':path,'hash':files[path]})
        raw=(Path(tmp)/path.lstrip('/')).read_bytes()
    css=(THEME/source).read_bytes()
    assert css and MARKER not in raw
    if path.endswith('.html'):
        assert MARKER not in raw and raw.lower().count(b'</head>')==1
        # Replace only our previously installed presentation overlay if present.
        for tag, ident in [(b'style',b'toss-installed-app-view-v1'),(b'script',b'toss-installed-app-mode')]:
            raw=re.sub(br'<'+tag+br' id="'+ident+br'">.*?</'+tag+br'>',b'',raw,count=1,flags=re.S)
        m=re.search(br'</head>',raw,re.I)
        style=b'\n<style id="toss-installed-app-view-v2">\n'+css+b'\n</style>\n<script id="toss-installed-app-mode">\n'+(THEME/'installed-app.js').read_bytes()+b'\n</script>\n'
        new=raw[:m.start()]+style+raw[m.start():]
        assert new.replace(style,b'',1)==raw
    else:
        raise RuntimeError('Unexpected non-HTML modification')
    zipped=gzip.compress(new,compresslevel=9,mtime=0)
    digest=hashlib.sha256(zipped).hexdigest()
    wanted[path]=digest;uploads[digest]=zipped;expected[path]=new
assert set(wanted)==set(files)
assert sum(wanted[k]!=files[k] for k in wanted)==1
assert current()==old
new_version=call(SITE_PATH+'/versions','POST',{'config':original.get('config',{})})['name']
assert new_version.startswith(SITE_PATH+'/versions/')
for i in range(0,len(wanted),1000):
    part=dict(list(wanted.items())[i:i+1000])
    result=call(new_version+':populateFiles','POST',{'files':part})
    for digest in result.get('uploadRequiredHashes',[]):
        if digest not in uploads:raise RuntimeError('Existing file hash unavailable; refusing incomplete release')
        upload_url=result['uploadUrl']
        assert upload_url.startswith('https://upload-firebasehosting.googleapis.com/upload/'+new_version+'/files')
        req=urllib.request.Request(upload_url+'/'+digest,data=uploads[digest],method='POST',headers={'Authorization':'Bearer '+TOKEN,'Content-Type':'application/octet-stream'})
        with urllib.request.urlopen(req,timeout=90) as resp: assert 200<=resp.status<300
final=call(new_version,'PATCH',{'status':'FINALIZED'},updateMask='status')
assert final['status']=='FINALIZED'
assert inventory(new_version)==wanted, 'New release manifest differs'
assert current()==old, 'Live changed during staging'
channel='appview-'+os.environ['GITHUB_RUN_ID']
ch=call(SITE_PATH+'/channels','POST',{'ttl':'86400s'},channelId=channel)
preview=ch['url']
assert preview.startswith('https://'+SITE+'--') and preview.endswith('.web.app')
call(SITE_PATH+'/channels/'+channel+'/releases','POST',{},versionName=new_version)
def verify_app(origin,content):
    failures=[]
    for route in ('/app/','/app/index.html','/app'):
        try:
            data=fetch(origin+route)
            if data==content:return
            failures.append((route,'content mismatch',len(data)))
        except (OSError,urllib.error.URLError) as error:
            failures.append((route,str(error)))
    raise RuntimeError('App route check failed: '+repr(failures))
print('Preview channel created:',preview,'version',new_version,flush=True)
assert call(SITE_PATH+'/channels/'+channel+'/releases',pageSize=1)['releases'][0]['version']['name']==new_version
for attempt in range(20):
    try:
        verify_app(preview,expected['/app/index.html'])
        assert len(fetch(preview+'/modules/App.js'))>10000
        break
    except Exception as exc:
        print('Preview route retry',attempt+1,str(exc),flush=True)
        if attempt==19:raise
        time.sleep(6)
assert current()==old
print('PREVIEW VERIFIED:',preview,flush=True)
print('Prior live version:',old,flush=True)
print('New preview version:',new_version,flush=True)
with open(os.environ['GITHUB_STEP_SUMMARY'],'a') as f:
    f.write('### TOSS Master-style app view preview verified\\n\\n'+preview+'\\n\\nLive unchanged. Only app-specific HTML style and presentation script added; all other file hashes retained.\\n')

# Check installed-app and ordinary-browser layout independently in Chromium; no real accounts.
import subprocess, shutil
chrome=shutil.which('google-chrome') or shutil.which('chromium') or shutil.which('chromium-browser')
assert chrome, 'Chromium unavailable'
style=css.decode()
appjs=(THEME/'installed-app.js').read_text()
base_css=fetch(preview+'/styles.css').decode()
prior_style=''
for appmode in (False,True):
    fixture='<!doctype html><html data-theme="navy-board"><head><meta name="viewport" content="width=device-width, initial-scale=1"><style>'+base_css+'</style><style>'+prior_style+'</style><style>'+style+'</style></head><body><div id="root"><div class="app-shell"><aside class="app-sidebar" id="sidebar"><nav class="sidebar-nav"><a href="/owner/home" class="active">Home</a><a href="/owner/settings">Settings</a></nav></aside><main class="app-main" id="main"><header class="app-topbar"><button class="sidebar-toggle" onclick="document.getElementById(\'sidebar\').classList.add(\'open\')">Menu</button></header><div class="owner-home-module-grid" id="grid"><div class="home-module-card">One</div><div class="home-module-card">Two</div></div></main></div></div><script>'+appjs+'</script></body></html>'
    # file URLs cannot carry a real authenticated app session; explicitly simulate its mode.
    
    testjs="""<script>window.addEventListener('DOMContentLoaded',()=>{let mode=document.documentElement.hasAttribute('data-toss-app-view');let nav=document.querySelector('#toss-app-bottom-nav');let ok=mode===MODE && (!!nav===MODE);if(MODE){ok=ok&&getComputedStyle(nav).position==='fixed'&&getComputedStyle(document.querySelector('#sidebar')).visibility==='hidden'&&getComputedStyle(document.querySelector('#grid')).gridTemplateColumns.split(' ').length===2;nav.lastElementChild.click();ok=ok&&document.querySelector('#sidebar').classList.contains('open')}document.body.setAttribute('data-layout-test',ok?'PASS':'FAIL')})</script>""".replace('MODE','true' if appmode else 'false')
    fixture=fixture.replace('</body>',testjs+'</body>')
    with tempfile.TemporaryDirectory() as tmp:
        test=Path(tmp)/'fixture.html'
        test.write_text(fixture)
        result=subprocess.run([chrome,'--headless','--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--window-size='+('390,844' if appmode else '1280,900'),'--dump-dom',test.as_uri()+('?source=installed-app' if appmode else '')],capture_output=True,text=True,timeout=60,check=True)
        assert 'data-layout-test="PASS"' in result.stdout, 'App/web layout isolation check failed: '+str(appmode)
    print('BROWSER LAYOUT TEST PASS:', 'installed app' if appmode else 'normal web',flush=True)
assert current()==old
call(SITE_PATH+'/releases','POST',{},versionName=new_version)
try:
    for attempt in range(10):
        try:
            assert current()==new_version
            verify_app(ORIGIN,expected['/app/index.html'])
            assert len(fetch(ORIGIN+'/modules/App.js'))>10000
            break
        except Exception:
            if attempt==9:raise
            time.sleep(5)
except Exception:
    if current()==new_version:
        call(SITE_PATH+'/releases','POST',{},versionName=old)
        assert current()==old
        print('ROLLED BACK',flush=True)
    raise
print('LIVE VERIFIED:',ORIGIN,'version',new_version,flush=True)
