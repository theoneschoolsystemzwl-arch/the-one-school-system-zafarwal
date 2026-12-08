"""Deploy Master Classic appearance to the old TOSS only to a verified Hosting preview.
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
MARKER = b'toss-master-appearance-v2'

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
assert files and ('fileCount' not in original or len(files)==int(original['fileCount']))
wanted=dict(files);uploads={};expected={}
def original_bytes(path):
    with tempfile.TemporaryDirectory() as tmp:
        _module.restore(Path(tmp), {'path':path,'hash':files[path]})
        return (Path(tmp)/path.lstrip('/')).read_bytes()
targets={'/app/index.html':'master-classic.css','/auth/index.html':'master-classic-auth.css','/styles.css':'master-classic.css'}
# Establish which actual hosted HTML serves the enrolled user routes, not just /app/.
routes=['/app/','/owner/home','/owner/dashboard','/portal/dashboard']
route_source={}
for route in routes:
    data=fetch(ORIGIN+route)
    for path in ('/app/index.html','/auth/index.html','/index.html'):
        if path in files and data==original_bytes(path):
            route_source[route]=path;break
    else:
        # Find a different actual app-shell page by its exact manifest hash.
        for path in files:
            if path.endswith('.html') and (path.startswith('/owner/') or path.startswith('/portal/') or path.startswith('/app/')):
                if verify(data,files[path]):
                    route_source[route]=path;break
    assert route in route_source, 'Could not prove real route source: '+route
    path=route_source[route]
    print('LIVE ROUTE:',route,'->',path,flush=True)
    if path not in targets:
        assert b'id="root"' in data or b"id='root'" in data,'Unexpected non-app route: '+path
        targets[path]='master-classic.css'
for path, source in targets.items():
    assert path in files,path
    raw=original_bytes(path)
    css=(THEME/source).read_bytes()
    assert css and b'</style' not in css.lower()
    if path.endswith('.html'):
        assert raw.lower().count(b'</head>')==1
        cleaned=re.sub(br'<style id="toss-master-appearance-v[12]">.*?</style>\\s*',b'',raw,flags=re.S)
        m=re.search(br'</head>',cleaned,re.I)
        overlay=b'\n<style id="toss-master-appearance-v2">\n'+css+b'\n</style>\n'
        new=cleaned[:m.start()]+overlay+cleaned[m.start():]
        assert new.replace(overlay,b'',1)==cleaned
    else:
        assert path=='/styles.css'
        assert b'/* TOSS MASTER APPEARANCE V2 SHARED */' not in raw
        new=raw+b'\n/* TOSS MASTER APPEARANCE V2 SHARED */\n'+css
        assert new.startswith(raw)
    zipped=gzip.compress(new,compresslevel=9,mtime=0)
    digest=hashlib.sha256(zipped).hexdigest()
    wanted[path]=digest;uploads[digest]=zipped;expected[path]=new
assert set(wanted)==set(files)
assert {p for p in files if files[p]!=wanted[p]}==set(expected)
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
channel='masterv2-'+os.environ['GITHUB_RUN_ID']
ch=call(SITE_PATH+'/channels','POST',{'ttl':'86400s'},channelId=channel)
preview=ch['url']
assert preview.startswith('https://'+SITE+'--') and preview.endswith('.web.app')
call(SITE_PATH+'/channels/'+channel+'/releases','POST',{},versionName=new_version)
def verify_pages(origin):
    for path, content in expected.items():
        failures=[]
        for route in ((path,path[:-10],path[:-11]) if path.endswith('index.html') else (path,)):
            try:
                if fetch(origin+route)==content:break
                failures.append(route)
            except (OSError,urllib.error.URLError):failures.append(route)
        else:raise RuntimeError('Page bytes differ: '+repr(failures))
    for route,path in route_source.items():
        assert fetch(origin+route)==expected[path],('Real route has stale HTML',route,path)
        print('ROUTE VERIFIED:',route,flush=True)
    assert len(fetch(origin+'/modules/App.js'))>10000
print('Preview:',preview,flush=True)
for attempt in range(20):
    try:
        verify_pages(preview)
        break
    except Exception as e:
        print('Preview retry:',str(e),flush=True)
        if attempt==19:raise
        time.sleep(6)
assert current()==old
print('PREVIEW VERIFIED:',preview,flush=True)
# Chromium synthetic layout tests using the deployed stylesheet without any school records.
import subprocess,shutil
chrome=shutil.which('google-chrome') or shutil.which('chromium') or shutil.which('chromium-browser')
assert chrome
style=fetch(preview+'/styles.css').decode()
for width, theme, accent in [(390,'navy-board','rgb(171, 237, 250)'),(1280,'navy-board','rgb(171, 237, 250)'),(390,'emerald-school','rgb(127, 247, 215)')]:
    fixture='<!doctype html><html data-theme="'+theme+'"><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+style+'</style></head><body><div id="root"><div class="app-shell"><aside class="app-sidebar"><nav class="sidebar-nav"><a href="#" class="active">Home</a></nav></aside><main class="app-main"><header class="app-topbar">TOSS</header><div class="owner-home-hero"><h1>School dashboard</h1></div><div class="owner-home-module-grid" id="grid"><div class="home-module-card"><a class="home-module-link"><span class="home-module-copy"><strong>Admissions</strong></span></a></div><div class="home-module-card">Fees</div><div class="home-module-card">Attendance</div><div class="home-module-card">Exams</div></div><button class="primary-button" id="button" onclick="this.dataset.clicked=1">Save</button></main></div></div><script>const b=document.querySelector("#button"),grid=document.querySelector("#grid");b.click();const columns=getComputedStyle(grid).gridTemplateColumns.split(" ").length;document.body.dataset.layoutTest=getComputedStyle(b).backgroundColor==="'+accent+'"&&b.dataset.clicked==="1"&&getComputedStyle(grid).display==="grid"&&columns>=2&&grid.children[0].getBoundingClientRect().width>80?"PASS":"FAIL";document.body.dataset.columns=columns;document.body.dataset.color=getComputedStyle(b).backgroundColor;</script></body></html>'
    with tempfile.TemporaryDirectory() as tmp:
        test=Path(tmp)/'fixture.html';test.write_text(fixture)
        result=subprocess.run([chrome,'--headless','--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--window-size='+str(width)+',900','--dump-dom',test.as_uri()],capture_output=True,text=True,timeout=60,check=True)
        print('BROWSER RESULT:',width,theme,re.findall(r'data-(?:layout-test|columns|color)="[^"]+"',result.stdout)[-3:],flush=True)
        assert 'data-layout-test="PASS"' in result.stdout,'Browser fixture failed at '+str(width)
    print('BROWSER CHECK PASS:',width,theme,flush=True)
assert current()==old
call(SITE_PATH+'/releases','POST',{},versionName=new_version)
try:
    for attempt in range(12):
        try:
            assert current()==new_version
            verify_pages(ORIGIN)
            break
        except Exception:
            if attempt==11:raise
            time.sleep(5)
except Exception:
    if current()==new_version:
        call(SITE_PATH+'/releases','POST',{},versionName=old)
        assert current()==old
        print('ROLLED BACK',flush=True)
    raise
print('LIVE VERIFIED:',ORIGIN,flush=True)
print('Changed only presentation paths:',sorted(expected),flush=True)
