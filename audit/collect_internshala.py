import re,json,time,urllib.request,os,sys
UA={'User-Agent':'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36','Accept-Language':'en-US,en;q=0.9'}
def get(u,t=30):
    r=urllib.request.Request(u,headers=UA)
    with urllib.request.urlopen(r,timeout=t) as f: return f.read().decode('utf-8','replace')
def clean(s): return re.sub(r'\s+',' ',re.sub(r'<[^>]+>',' ',s)).strip()
rows=[]
seen=set()
pages=int(sys.argv[1]) if len(sys.argv)>1 else 12
for p in range(1,pages+1):
    url='https://internshala.com/internships/' if p==1 else f'https://internshala.com/internships/page-{p}'
    try: h=get(url)
    except Exception as e:
        print('page',p,'ERR',e); continue
    open(f'_raw/internshala/page-{p}.html','w').write(h)
    blocks=re.split(r'(?=<div class="container-fluid individual_internship)',h)[1:]
    n=0
    for b in blocks:
        m=re.search(r'id="individual_internship_(\d+)"',b)
        if not m: continue
        jid=m.group(1)
        if jid in seen: continue
        seen.add(jid)
        href=re.search(r'data-href="([^"]+)"',b)
        title=re.search(r'class="job-title-href"[^>]*>([^<]+)<',b)
        comp=re.search(r'class="company-name">\s*([^<]+?)\s*<',b)
        locs=re.findall(r'<div class="row-1-item locations">(.*?)</div>',b,re.S)
        loc=clean(locs[0]) if locs else ''
        stip=re.search(r"<span class='stipend'>([^<]+)</span>",b)
        dur=re.search(r'<div class="row-1-item">\s*<i class="ic-16-calendar"></i>\s*<span>([^<]+)</span>',b)
        age=re.search(r'status-inactive"><i class="ic-16-reschedule"></i><span>([^<]+)</span>',b)
        active='Actively hiring' in b
        rows.append({'source':'internshala','id':jid,'title':clean(title.group(1)) if title else '','company':clean(comp.group(1)) if comp else '',
          'location':loc,'stipend_text':clean(stip.group(1)) if stip else '','duration':clean(dur.group(1)) if dur else '',
          'posted_age_text':age.group(1).strip() if age else '','actively_hiring':active,
          'url':'https://internshala.com'+(href.group(1) if href else '')})
        n+=1
    print('page',p,'new',n,'total',len(rows),flush=True)
    time.sleep(1.2)
json.dump(rows,open('_raw/internshala/listings.json','w'),indent=1)
print('TOTAL',len(rows))
from collections import Counter
print(Counter(r['posted_age_text'] for r in rows).most_common(12))
print('stipend sample',Counter(r['stipend_text'][:20] for r in rows).most_common(8))
