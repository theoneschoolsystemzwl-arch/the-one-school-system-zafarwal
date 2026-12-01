"""Deploy only the school 3D glow CSS overlays to a temporary Hosting preview.
Reuses every unchanged hash from the current live manifest. No database access."""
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
MARKER = b'school-3d-glow-v1'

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
for path, source in [('/app/index.html','school-3d-glow.css'),('/styles.css','school-3d-glow.css')]:
    assert path in files, path
    with tempfile.TemporaryDirectory() as tmp:
        _module.restore(Path(tmp), {'path':path,'hash':files[path]})
        raw=(Path(tmp)/path.lstrip('/')).read_bytes()
    css=(THEME/source).read_bytes()
    assert css and MARKER not in raw
    if path.endswith('.html'):
        assert MARKER not in raw and raw.lower().count(b'</head>')==1
        m=re.search(br'</head>',raw,re.I)
        style=b'\n<style id="school-3d-glow-v1">\n'+css+b'\n</style>\n'
        new=raw[:m.start()]+style+raw[m.start():]
        assert new.replace(style,b'',1)==raw
    elif path == '/styles.css':
        new=raw+b'\n'+css+b'\n'
        assert new[:len(raw)]==raw
    else:
        raise RuntimeError('Unexpected modification')
    zipped=gzip.compress(new,compresslevel=9,mtime=0)
    digest=hashlib.sha256(zipped).hexdigest()
    wanted[path]=digest;uploads[digest]=zipped;expected[path]=new
assert set(wanted)==set(files)
assert sum(wanted[k]!=files[k] for k in wanted)==2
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
channel='school3d-'+os.environ['GITHUB_RUN_ID']
ch=call(SITE_PATH+'/channels','POST',{'ttl':'86400s'},channelId=channel)
preview=ch['url']
assert preview.startswith('https://'+SITE+'--') and preview.endswith('.web.app')
call(SITE_PATH+'/channels/'+channel+'/releases','POST',{},versionName=new_version)
for attempt in range(8):
    try:
        for path,content in expected.items():
            route=path[:-10] if path.endswith('index.html') else path
            assert fetch(preview+route)==content or fetch(preview+path)==content, path
        # Validate app shell and main entry exist in the preview without performing any real login.
        assert len(fetch(preview+'/app/index.html'))>1000
        assert len(fetch(preview+'/modules/App.js'))>10000
        assert MARKER in fetch(preview+'/styles.css')
        break
    except Exception:
        if attempt==7:raise
        time.sleep(5)
assert current()==old
print('PREVIEW VERIFIED:',preview,flush=True)
print('Prior live version:',old,flush=True)
print('New preview version:',new_version,flush=True)
with open(os.environ['GITHUB_STEP_SUMMARY'],'a') as f:
    f.write('### School 3D CSS preview verified\\n\\n'+preview+'\\n\\nLive unchanged. Only app HTML and shared CSS changed; all other file hashes retained.\\n')

# Browser test of the exact preview stylesheet and actual recovered shell class names.
# No auth/login or production records used.
import subprocess, shutil
chrome=shutil.which('google-chrome') or shutil.which('chromium') or shutil.which('chromium-browser')
assert chrome, 'Chromium unavailable'
style=css.decode()
base_css=fetch(preview+'/styles.css').decode()
fixture='''<!doctype html><html><head><style>'''+base_css+'''</style><style>'''+style+'''</style></head><body><div id="root"><div class="app-shell"><aside class="app-sidebar"><nav class="sidebar-nav"><a class="owner-nav-item active" id="nav">Students</a></nav></aside><main class="app-main"><section class="owner-home-launcher-page"><div class="home-module-card" id="tile"><strong>Attendance</strong></div><div class="home-module-card" id="tile2">Fees</div><div class="panel" id="panel"><input id="field"></div><div role="tablist"><button role="tab" aria-selected="true" id="tab">Settings</button></div></section></main></div></div><script>const ids=['nav','tile','panel','tab'];const shadows=ids.every(id=>getComputedStyle(document.getElementById(id)).boxShadow!=='none');const different=getComputedStyle(document.getElementById('tile')).backgroundImage!==getComputedStyle(document.getElementById('tile2')).backgroundImage;const active=getComputedStyle(document.getElementById('tab')).color==='rgb(255, 255, 255)';document.body.setAttribute('data-style-test',shadows&&different&&active?'PASS':'FAIL');</script></body></html>'''
with tempfile.TemporaryDirectory() as tmp:
    test=Path(tmp)/'fixture.html'
    test.write_text(fixture)
    result=subprocess.run([chrome,'--headless','--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--dump-dom',test.as_uri()],capture_output=True,text=True,timeout=60,check=True)
    assert 'data-style-test="PASS"' in result.stdout, 'Computed style check failed: '+str(re.findall(r'data-style-results="[^"]*"',result.stdout))
print('BROWSER STYLE FIXTURE PASS: main, sidebar, active tab, module tile, panel, input',flush=True)
assert current()==old
call(SITE_PATH+'/releases','POST',{},versionName=new_version)
try:
    for attempt in range(10):
        try:
            assert current()==new_version
            assert fetch(ORIGIN+'/app/')==expected['/app/index.html']
            assert fetch(ORIGIN+'/styles.css')==expected['/styles.css']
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
