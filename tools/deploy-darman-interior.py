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

# Undo only the accidental 3D release; never revert unrelated changes.
live=current()
a=call(live)
paths=inventory(live)
css=(THEME/'school-3d-glow.css').read_bytes()
def verified_bytes(path, manifest):
    with tempfile.TemporaryDirectory() as tmp:
        _module.restore(Path(tmp), {'path':path,'hash':manifest[path]})
        return (Path(tmp)/path.lstrip('/')).read_bytes()
app=verified_bytes('/app/index.html',paths)
shared=verified_bytes('/styles.css',paths)
if MARKER not in app and MARKER not in shared:
    print('No accidental design is present on live Hosting; no rollback needed.',flush=True)
else:
    style=b'\n<style id="school-3d-glow-v1">\n'+css+b'\n</style>\n'
    suffix=b'\n'+css+b'\n'
    assert app.count(style)==1 and shared.endswith(suffix), 'Unexpected design content'
    original_app=app.replace(style,b'',1)
    original_css=shared[:-len(suffix)]
    candidates=call(SITE_PATH+'/releases',pageSize=30).get('releases',[])
    for row in candidates:
        prior=row['version']['name']
        if prior==live: continue
        v=call(prior)
        if v.get('status')!='FINALIZED' or v.get('config',{})!=a.get('config',{}):continue
        before=inventory(prior)
        if before.keys()!=paths.keys():continue
        if {p for p in paths if paths[p]!=before[p]}!={'/app/index.html','/styles.css'}:continue
        if not verify(original_app,before['/app/index.html']) or not verify(original_css,before['/styles.css']):continue
        assert current()==live
        call(SITE_PATH+'/releases','POST',{},versionName=prior)
        assert current()==prior
        print('Accidental 3D design reverted to verified prior release:',prior,flush=True)
        break
    else:raise RuntimeError('No exact safe rollback candidate; live unchanged')
