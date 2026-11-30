import json, os, time, urllib.request, urllib.parse, gzip
SITE='the-one-school-system-zafarwal'
ROOT='sites/'+SITE
OLD=ROOT+'/versions/77deb97cc89e6772'
NEW=ROOT+'/versions/79900d375e7cf12a'
PREVIEW='https://the-one-school-system-zafarwal--darman-46484418767-jfpru8ny.web.app'
LIVE='https://'+SITE+'.web.app'
TOKEN=os.environ['HOSTING_TOKEN']
def call(path,method='GET',body=None,**query):
    url='https://firebasehosting.googleapis.com/v1beta1/'+path+('?' + urllib.parse.urlencode(query) if query else '')
    req=urllib.request.Request(url,data=None if body is None else json.dumps(body).encode(),method=method,headers={'Authorization':'Bearer '+TOKEN,'Content-Type':'application/json'})
    with urllib.request.urlopen(req,timeout=90) as resp:return json.load(resp)
def latest():return call(ROOT+'/releases',pageSize=1)['releases'][0]['version']['name']
def manifest(version):
    result={}; token=''
    while True:
        q={'pageSize':1000}
        if token:q['pageToken']=token
        p=call(version+'/files',**q)
        for x in p.get('files',[]):
            key='/'+x['path'].lstrip('/')
            assert key not in result
            result[key]=x['hash']
        token=p.get('nextPageToken','')
        if not token:return result
def fetch(url):
    req=urllib.request.Request(url,headers={'Accept-Encoding':'identity','Cache-Control':'no-cache'})
    with urllib.request.urlopen(req,timeout=45) as r:
        data=r.read()
        return gzip.decompress(data) if r.headers.get('Content-Encoding')=='gzip' else data
def release(version):
    return call(ROOT+'/releases','POST',{},versionName=version)
assert latest()==OLD,'Live release changed; rebase preview instead'
old=call(OLD);new=call(NEW)
assert new['status']=='FINALIZED' and old['config']==new['config']
a=manifest(OLD);b=manifest(NEW)
assert len(a)==int(old['fileCount']) and len(a)==len(b) and len(b)>0
if 'fileCount' in new: assert len(b)==int(new['fileCount'])
assert a.keys()==b.keys()
assert {p for p in a if a[p]!=b[p]}=={'/app/index.html','/owner-visitors/index.html','/styles.css'}
assert call(ROOT+'/channels/darman-46484418767/releases',pageSize=1)['releases'][0]['version']['name']==NEW
routes=['/app/','/owner-visitors/','/styles.css']
expected={p:fetch(PREVIEW+p) for p in routes}
for p in routes[:2]:assert b'darman-full-design-v2' in expected[p]
assert b'darman-full-design-v2' in expected['/styles.css']
for p in ['/app/index.html','/modules/App.js']:
    assert len(fetch(PREVIEW+p))>1000
assert latest()==OLD
release(NEW)
try:
    for attempt in range(12):
        try:
            assert latest()==NEW
            for p in routes:assert fetch(LIVE+p)==expected[p],p
            assert len(fetch(LIVE+'/app/index.html'))>1000
            assert len(fetch(LIVE+'/modules/App.js'))>10000
            break
        except Exception:
            if attempt==11:raise
            time.sleep(5)
except Exception:
    if latest()==NEW:
        release(OLD)
        assert latest()==OLD
        print('ROLLED BACK to prior live version',flush=True)
    raise
print('LIVE VERIFIED:',LIVE,flush=True)
print('Live version:',NEW,flush=True)
print('All non-theme files and Hosting config unchanged. No database writes.',flush=True)
