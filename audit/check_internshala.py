import json,re,time,urllib.request,urllib.error,concurrent.futures as cf,os
UA={'User-Agent':'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36','Accept-Language':'en-US,en;q=0.9'}
rows=json.load(open('_raw/internshala/listings.json'))
os.makedirs('_raw/internshala/detail',exist_ok=True)
def check(r):
    u=r['url']; out=dict(r)
    try:
        req=urllib.request.Request(u,headers=UA)
        t0=time.time()
        with urllib.request.urlopen(req,timeout=30) as f:
            code=f.getcode(); final=f.geturl(); h=f.read().decode('utf-8','replace')
        out['http']=code; out['final_url']=final; out['bytes']=len(h); out['ms']=int((time.time()-t0)*1000)
        txt=re.sub(r'<script[\s\S]*?</script>',' ',h); txt=re.sub(r'<[^>]+>',' ',txt); txt=re.sub(r'\s+',' ',txt)
        title=(r['title'] or '').strip().lower()
        out['has_title']= bool(title) and (title in txt.lower())
        m=re.search(r"APPLY BY\s*([0-9]{1,2} [A-Za-z]{3}'? ?[0-9]{2,4})",txt)
        out['apply_by']=m.group(1) if m else ''
        m2=re.search(r'(Posted|posting)[^.]{0,40}?(\d+ (?:day|week|month)s? ago)',txt,re.I)
        out['posted_text']=(m2.group(2) if m2 else '')
        low=txt.lower()
        out['closed_marker']= any(s in low for s in ['no longer accepting','applications are closed','internship is closed','this internship has been','position is filled','hiring closed','expired'])
        out['is_404']= ('page not found' in low) or ('404' in low and 'not found' in low)
        # keep a small text sample for evidence
        out['snippet']=txt[:300]
    except urllib.error.HTTPError as e:
        out['http']=e.code; out['error']='HTTPError'
    except Exception as e:
        out['http']=0; out['error']=type(e).__name__+':'+str(e)[:60]
    return out
res=[]
with cf.ThreadPoolExecutor(max_workers=8) as ex:
    for i,o in enumerate(ex.map(check,rows)):
        res.append(o)
        if (i+1)%100==0: print('done',i+1,flush=True)
json.dump(res,open('_raw/internshala/detail_checks.json','w'),indent=1)
from collections import Counter
print('http codes',Counter(r.get('http') for r in res))
print('has_title',Counter(r.get('has_title') for r in res))
print('closed_marker',Counter(r.get('closed_marker') for r in res))
print('apply_by sample',Counter(r.get('apply_by','') for r in res).most_common(6))
