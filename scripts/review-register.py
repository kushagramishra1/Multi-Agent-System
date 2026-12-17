"""Build a blind review sheet or validate a completed private copy. No network."""
import csv
import json
import re
import sys
from pathlib import Path
from datetime import date
from urllib.parse import urlparse

root = Path(__file__).resolve().parents[1]
items = json.loads((root/'benchmark/candidates.json').read_text(encoding='utf8'))
keys = ('id','company','title','market','url','excerpt','published','deadline','expectedRelevant',
        'expectedPriority','reviewer','reviewDate','rationale','eligibility','identity','sourceChecked','status')
def safe(v):
    text = ' '.join(str(v or '').split())
    return "'" + text if re.match(r'^\s*[=+@-]', text) else text

if len(sys.argv)>1:
    with open(sys.argv[1],encoding='utf-8-sig',newline='') as stream:
        rows = list(csv.DictReader(stream))
    labels = {row['id']:row for row in rows}
    if len(rows)!=len(items) or len(labels)!=len(items):
        raise ValueError('Duplicate or missing review')
    for item in items:
        row=labels[item['id']]
        if any(row[k]!=safe(item[k]) for k in ('company','title','url','excerpt','published','deadline')):
            raise ValueError('Changed locked evidence for '+item['id'])
        if (row['expectedRelevant'].lower() not in ('true','false') or
            row['expectedPriority'] not in ('High priority','Medium priority','Low priority','Not relevant') or
            not row['reviewer'].strip() or len(row['rationale'].strip())<8 or not row['excerpt'].strip() or
            row['identity']!='confirmed' or row['sourceChecked']!='yes' or
            row['eligibility'] not in ('eligible','ineligible','unknown') or
            row['status'] not in ('open','closed','cancelled','unknown') or
            date.fromisoformat(row['reviewDate'])>date.today() or
            (row['expectedRelevant'].lower()=='true' and
             (row['eligibility']!='eligible' or row['status']!='open'))):
            raise ValueError('Independent review incomplete for '+item['id'])
        item.update({k:row[k] for k in keys[9:]})
        item['expectedRelevant']=row['expectedRelevant'].lower()=='true'
    (root/'.benchmark').mkdir(exist_ok=True)
    with (root/'.benchmark/review-validated.json').open('x',encoding='utf8') as out:
        json.dump(items,out,ensure_ascii=False,indent=2)
else:
    seen=set()
    with (root/'benchmark/independent-review.csv').open('w',encoding='utf-8-sig',newline='') as stream, \
         (root/'benchmark/evidence-audit.csv').open('w',encoding='utf8',newline='') as audit:
        sheet=csv.writer(stream,lineterminator='\n')
        checks=csv.writer(audit,lineterminator='\n')
        sheet.writerow(keys)
        checks.writerow(['id','repeated_fields','valid_notice_url','has_excerpt','name_in_excerpt',
                         'deadline_before_2026-12-17','possible_vendor_language','possible_restrictions'])
        for item in items:
            item['market']='United Kingdom'
            sheet.writerow([safe(item.get(k)) for k in keys])
            repeated=[]
            for k in ['id','buyerId','company','title','ocid','url']:
                pair=(k,re.sub(r'\W','',item[k].lower()))
                if pair in seen: repeated.append(k)
                seen.add(pair)
            url=urlparse(item['url'])
            text=item['excerpt'].lower()
            checks.writerow([item['id'],' '.join(repeated),url.scheme=='https' and
              url.hostname=='www.find-tender.service.gov.uk' and url.path.endswith('/'+item['id']),
              bool(text.strip()),item['company'].lower() in text,item['deadline'][:10]<'2026-12-17',
              bool(re.search(r'we provide|we offer|our services|suppliers? offer',text)),
              bool(re.search(r'restrict|eligib|must have|only open|framework',text))])
