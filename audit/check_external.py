import json,urllib.request,urllib.error,concurrent.futures as cf,ssl,time
UA={'User-Agent':'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36'}
rows=json.load(open('/tmp/nk2/naukri_details.json'))
targets=[r for r in rows if r.get('ar')]
print('external targets',len(targets))
ctx=ssl.create_default_context(); ctx.check_hostname=False; ctx.verify_mode=ssl.CERT_NONE
def chk(r):
    u=r['ar']; out=dict(r)
    try:
        req=urllib.request.Request(u,headers=UA)
        t0=time.time()
        with urllib.request.urlopen(req,timeout=20,context=ctx) as f:
            body=f.read(4000).decode('utf-8','replace')
            out['ext_http']=f.getcode(); out['ext_final']=f.geturl(); out['ext_ms']=int((time.time()-t0)*1000)
            out['ext_bytes_sample']=len(body)
    except urllib.error.HTTPError as e:
        out['ext_http']=e.code; out['ext_final']=u
    except Exception as e:
        out['ext_http']=0; out['ext_err']=type(e).__name__+':'+str(e)[:70]; out['ext_final']=u
    return out
res=[]
with cf.ThreadPoolExecutor(max_workers=12) as ex:
    for o in ex.map(chk,targets): res.append(o)
json.dump(res,open('_raw/naukri_external_checks.json','w'),indent=1)
from collections import Counter
print('ext http',Counter(r.get('ext_http') for r in res))
print('errs',Counter(r.get('ext_err','')[:40] for r in res if r.get('ext_http')==0).most_common(6))
