"""Restore the exact school Hosting release preceding Darman and installed-app changes.
No Firebase Auth, Firestore, Storage or school records are accessed or changed."""
import os,json,time,urllib.request,urllib.parse,gzip,hashlib
SITE='the-one-school-system-zafarwal'
ROOT='sites/'+SITE
BASE='https://firebasehosting.googleapis.com/v1beta1/'
LIVE='https://'+SITE+'.web.app'
BEFORE=ROOT+'/versions/be16de1616a3b8dc'
CURRENT=ROOT+'/versions/5d9ed7c88cdb55ad'
TOKEN=os.environ['HOSTING_TOKEN']
def api(path,method='GET',body=None,**query):
    url=BASE+path+('?' + urllib.parse.urlencode(query) if query else '')
    req=urllib.request.Request(url,data=None if body is None else json.dumps(body).encode(),method=method,headers={'Authorization':'Bearer '+TOKEN,'Content-Type':'application/json'})
    with urllib.request.urlopen(req,timeout=60) as r:return json.load(r)
def latest():return api(ROOT+'/releases',pageSize=1)['releases'][0]['version']['name']
def inventory(version):
    rows={}; token=''
    while True:
        q={'pageSize':1000}
        if token:q['pageToken']=token
        page=api(version+'/files',**q)
        for item in page.get('files',[]):
            path='/'+item['path'].lstrip('/')
            assert path not in rows
            rows[path]=item['hash']
        token=page.get('nextPageToken','')
        if not token:return rows
def release(version):return api(ROOT+'/releases','POST',{},versionName=version)
def fetch(route):
    req=urllib.request.Request(LIVE+route,headers={'Accept-Encoding':'identity','Cache-Control':'no-cache'})
    with urllib.request.urlopen(req,timeout=30) as r:
        raw=r.read()
        return gzip.decompress(raw) if r.headers.get('Content-Encoding')=='gzip' else raw
assert latest() in (CURRENT,BEFORE), 'Live release changed independently; do not overwrite'
a=api(BEFORE);b=api(CURRENT)
assert a['status']=='FINALIZED' and b['status']=='FINALIZED'
assert a.get('config',{})==b.get('config',{}), 'Hosting configuration differs'
old,new=inventory(BEFORE),inventory(CURRENT)
assert old and old.keys()==new.keys()
if 'fileCount' in a: assert len(old)==int(a['fileCount'])
if 'fileCount' in b: assert len(new)==int(b['fileCount'])
changed={p for p in old if old[p]!=new[p]}
assert changed=={'/index.html','/auth/index.html','/visitor/index.html','/styles.css','/app/index.html','/owner-visitors/index.html'}, changed
print('Verified only six presentation files differ. All other original files and Hosting config match.',flush=True)
assert latest() in (CURRENT,BEFORE)
if latest()==CURRENT: release(BEFORE)
# Release identity and page contents must confirm the rollback.
checks=[('/',b'darman-green-gold-preview'),('/auth/',b'darman-green-gold-preview'),('/visitor/',b'darman-green-gold-preview'),('/app/',b'toss-installed-app-view-v1'),('/app/',b'darman-interior-v3'),('/owner-visitors/',b'darman-full-design-v2'),('/styles.css',b'darman-full-design-v2')]
for attempt in range(15):
    try:
        assert latest()==BEFORE
        for route,marker in checks:
            data=fetch(route)
            assert len(data)>500 and marker not in data, route
        assert len(fetch('/modules/App.js'))>10000
        break
    except Exception as exc:
        print('Live validation retry',attempt+1,str(exc),flush=True)
        if attempt==14:raise
        time.sleep(4)
print('ORIGINAL LIVE RELEASE RESTORED:',BEFORE,flush=True)
print('WEB AND APP THEME ROLLBACK VERIFIED:',LIVE,flush=True)
print('No database or authentication modifications.',flush=True)
