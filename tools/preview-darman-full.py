"""Deploy only the approved Darman CSS overlays to a temporary Hosting preview.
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
MARKER = b'darman-full-design-v2'
from darman_full_palette import generate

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
assert old==SITE_PATH+'/versions/77deb97cc89e6772', 'Unexpected live version'
assert old.startswith(SITE_PATH+'/versions/')
original=call(old)
files=inventory(old)
assert len(files)==int(original['fileCount'])
wanted=dict(files); uploads={}; expected={}
for path, source in [('/app/index.html','app-full.css'),('/owner-visitors/index.html','owner-full.css'),('/styles.css','full-system.css')]:
    assert path in files, path
    with tempfile.TemporaryDirectory() as tmp:
        _module.restore(Path(tmp), {'path':path,'hash':files[path]})
        raw=(Path(tmp)/path.lstrip('/')).read_bytes()
    css=(THEME/source).read_bytes()
    assert css and MARKER not in raw
    if path.endswith('.html'):
        assert MARKER not in raw and raw.lower().count(b'</head>')==1
        m=re.search(br'</head>',raw,re.I)
        style=b'\n<style id="darman-full-design-v2">\n@media screen {\n'+css+b'\n}\n</style>\n'
        new=raw[:m.start()]+style+raw[m.start():]
        assert new.replace(style,b'',1)==raw
    else:
        new=raw+b'\n/* darman-full-design-v2 */\n@media screen {\n'+generate(raw)+b'\n'+css+b'\n}\n'
        assert new[:len(raw)]==raw
    zipped=gzip.compress(new,compresslevel=9,mtime=0)
    digest=hashlib.sha256(zipped).hexdigest()
    wanted[path]=digest;uploads[digest]=zipped;expected[path]=new
assert set(wanted)==set(files)
assert sum(wanted[k]!=files[k] for k in wanted)==3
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
channel='darman-'+os.environ['GITHUB_RUN_ID']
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
        break
    except Exception:
        if attempt==7:raise
        time.sleep(5)
assert current()==old
print('PREVIEW VERIFIED:',preview,flush=True)
print('Prior live version:',old,flush=True)
print('New preview version:',new_version,flush=True)
with open(os.environ['GITHUB_STEP_SUMMARY'],'a') as f:
    f.write('### Darman CSS preview verified\\n\\n'+preview+'\\n\\nLive unchanged. Three CSS/HTML paths changed; all other file hashes retained.\\n')
