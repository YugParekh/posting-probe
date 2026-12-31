import json,re,datetime,statistics,os
NOW=datetime.datetime(2026,12,31,15,30,0)   # capture time IST
def days(iso):
    try: d=datetime.datetime.strptime(iso[:19],'%Y-%m-%d %H:%M:%S')
    except Exception: return None
    return (NOW-d).days
nk=json.load(open('_raw/naukri_details.json'))
ext={r['id']:r for r in json.load(open('_raw/naukri_external_checks.json'))}
ins=json.load(open('_raw/internshala/detail_checks.json'))
probe=[json.loads(l) for l in open('_raw/posted_probe.jsonl') if l.strip()]

def sal_kind(label):
    s=(label or '').strip().lower()
    if not s: return 'blank'
    if 'unpaid' in s: return 'unpaid'
    if 'not disclosed' in s: return 'not_disclosed'
    if re.search(r'\d',s): return 'amount'
    return 'other'

rows=[]
for r in nk:
    age=days(r.get('c') or '')
    e=ext.get(r['id'],{})
    rows.append({'source':'naukri','id':r['id'],'title':r.get('t') or r.get('card_title'),'company':r.get('co') or r.get('card_company'),
      'location':r.get('loc') or r.get('card_loc'),'created':(r.get('c') or '')[:10],'age_days':age,
      'mode':'posted' if r.get('m')=='jp' else ('crawled' if r.get('m')=='crawled' else r.get('m')),
      'job_type':r.get('jt'),'salary':r.get('sal'),'salary_kind':sal_kind(r.get('sal')),
      'applicants':r.get('ac'),'views':r.get('vc'),'vacancies':r.get('vac'),
      'external_url':r.get('ar') or '', 'external_http':e.get('ext_http'),
      'external_final':e.get('ext_final',''), 'external_error':e.get('ext_err',''),
      'url':'https://www.naukri.com/job-listings-x-'+r['id'],'page':r.get('card_page'),'query':r.get('card_q')})
ins_rows=[]
for r in ins:
    ins_rows.append({'source':'internshala','id':r['id'],'title':r.get('title'),'company':r.get('company'),'location':r.get('location'),
      'created':'','age_days':None,'posted_label':r.get('posted_age_text',''),'apply_by':r.get('apply_by',''),
      'mode':'posted','job_type':'internship','salary':r.get('stipend_text'),'salary_kind':sal_kind(r.get('stipend_text')),
      'http':r.get('http'),'has_title':r.get('has_title'),'closed_marker':r.get('closed_marker'),'url':r.get('url')})
allrows=rows+ins_rows
def pct(n,d): return round(100.0*n/d,1) if d else 0.0
n=len(rows)
ages=[r['age_days'] for r in rows if r['age_days'] is not None]
buckets=[('0-7 days',0,7),('8-30 days',8,30),('31-90 days',31,90),('91-365 days',91,365),('1-2 years',366,730),('2+ years',731,99999)]
decay=[{'label':l,'count':sum(1 for a in ages if lo<=a<=hi),'share':pct(sum(1 for a in ages if lo<=a<=hi),len(ages))} for l,lo,hi in buckets]
dead_ext=[r for r in rows if r['external_url'] and r['external_http'] in (0,404,410,500,502,503,504)]
blocked_ext=[r for r in rows if r['external_url'] and r['external_http'] in (401,403,429)]
live_ext=[r for r in rows if r['external_url'] and isinstance(r['external_http'],int) and 200<=r['external_http']<400]
summary={
 'naukri_sampled':n,'internshala_sampled':len(ins_rows),'total_listings':len(allrows),
 'naukri_pages':len(set((r.get('query'),r.get('page')) for r in rows)),
 'older_than_30':pct(sum(1 for a in ages if a>30),len(ages)),
 'older_than_90':pct(sum(1 for a in ages if a>90),len(ages)),
 'older_than_365':pct(sum(1 for a in ages if a>365),len(ages)),
 'median_age':statistics.median(ages) if ages else None,
 'crawled_share':pct(sum(1 for r in rows if r['mode']=='crawled'),n),
 'posted_share':pct(sum(1 for r in rows if r['mode']=='posted'),n),
 'unpaid_share_naukri':pct(sum(1 for r in rows if r['salary_kind']=='unpaid'),n),
 'amount_share_naukri':pct(sum(1 for r in rows if r['salary_kind']=='amount'),n),
 'not_disclosed_share_naukri':pct(sum(1 for r in rows if r['salary_kind']=='not_disclosed'),n),
 'internshala_amount_share':pct(sum(1 for r in ins_rows if r['salary_kind']=='amount'),len(ins_rows)),
 'internshala_unpaid_share':pct(sum(1 for r in ins_rows if r['salary_kind']=='unpaid'),len(ins_rows)),
 'internshala_dead_share':pct(sum(1 for r in ins_rows if (r.get('http')!=200) or r.get('closed_marker') or not r.get('has_title')),len(ins_rows)),
 'external_links_checked':sum(1 for r in rows if r['external_url']),
 'external_live':len(live_ext),'external_dead':len(dead_ext),'external_blocked':len(blocked_ext),
 'external_dead_share':pct(len(dead_ext),max(1,len(live_ext)+len(dead_ext)+len(blocked_ext))),
}
# examples: oldest live listings
oldest=sorted([r for r in rows if r['age_days'] is not None],key=lambda r:-r['age_days'])[:8]
audit={'meta':{'captured_at':'2026-12-31T15:24+05:30','captured_note':'Naukri result pages captured 15:24-15:30 IST 31 Dec 2026; Internshala listing+detail pages captured 15:20-15:28 IST',
  'sources':[{'name':'Naukri.com','surface':'internship-jobs + fresher-jobs search result pages 1-24, 30, 35, 40, 45, 50','n':n,'method':'browser (signed out), card + job-detail record per listing'},
             {'name':'Internshala','surface':'/internships/ pages 1-12','n':len(ins_rows),'method':'signed-out HTML, detail page fetch per listing'}],
  'excluded':[{'name':'Wellfound','reason':'public role pages render signed out, but no internship-specific result set was reachable without the logged-in search UI'}]},
 'summary':summary,'decay':decay,'posted_label_probe':probe,'examples':oldest,'listings':allrows}
json.dump(audit,open('data/audit.json','w'),indent=1)
print(json.dumps(summary,indent=1))
print('decay',json.dumps(decay))
print('n rows',len(allrows))
