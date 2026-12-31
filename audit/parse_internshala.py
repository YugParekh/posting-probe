import re,json,glob,html
rows={}
for f in sorted(glob.glob('_raw/internshala/page-*.html')):
    h=open(f,encoding='utf-8',errors='replace').read()
    for b in re.split(r'(?=<div class="container-fluid individual_internship)',h)[1:]:
        m=re.search(r'id="individual_internship_(\d+)"',b)
        if not m: continue
        jid=m.group(1)
        href=re.search(r'class="job-title-href"[^>]*href="([^"]+)"',b) or re.search(r'data-href="([^"]+)"',b)
        title=re.search(r'class="job-title-href"[^>]*>([^<]+)<',b)
        comp=re.search(r'class="company-name">\s*([^<]+?)\s*<',b)
        locs=re.findall(r'<div class="row-1-item locations">(.*?)</div>',b,re.S)
        stip=re.search(r"<span class='stipend'>([^<]+)</span>",b)
        dur=re.search(r'<div class="row-1-item">\s*<i class="ic-16-calendar"></i>\s*<span>([^<]+)</span>',b)
        age=re.search(r'status-inactive"><i class="ic-16-reschedule"></i><span>([^<]+)</span>',b)
        clean=lambda s: html.unescape(re.sub(r'\s+',' ',re.sub(r'<[^>]+>',' ',s))).strip()
        rows[jid]={'source':'internshala','id':jid,
          'title':clean(title.group(1)) if title else '','company':clean(comp.group(1)) if comp else '',
          'location':clean(locs[0]) if locs else '','stipend_text':clean(stip.group(1)) if stip else '',
          'duration':clean(dur.group(1)) if dur else '','posted_age_text':(age.group(1).strip() if age else ''),
          'actively_hiring':'Actively hiring' in b,
          'url':('https://internshala.com'+href.group(1)) if href else ''}
good=[r for r in rows.values() if r['url'].startswith('https://internshala.com/internship/detail/')]
json.dump(good,open('_raw/internshala/listings.json','w'),indent=1)
print('total',len(rows),'with valid detail url',len(good))
from collections import Counter
print('age',Counter(r['posted_age_text'] for r in good).most_common(8))
print('stipend kind',Counter('unpaid' if 'unpaid' in r['stipend_text'].lower() else ('amount' if '₹' in r['stipend_text'] else ('blank' if not r['stipend_text'] else 'other')) for r in good))
