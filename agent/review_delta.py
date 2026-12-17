"""Build the Watch input from the existing public feed. Never export private data."""
from pathlib import Path
from urllib.parse import urlsplit
import hashlib,json

def key(e):
    u=urlsplit(e['url'])
    # Only the IMO press briefing archive has the observed casing aliases.
    if e.get('source_id')=='imo' and u.hostname=='www.imo.org' and '/pressbriefings/pages/' in u.path.lower():
        return ('imo',u.path.casefold(),u.query)
    return ('id',e['id'])

def state(e):
    b=e.get('briefing') or {}
    fields=[e.get('title'),e.get('published'),e.get('revision'),e.get('legal_status'),b.get('body_sha256'),e.get('summary')]
    return hashlib.sha256(json.dumps(fields,ensure_ascii=False).encode()).hexdigest()

def changes(previous,result):
    old={e['id']:state(e) for e in previous.get('entries',[])}
    groups={}
    for e in result['entries']:
        groups.setdefault(key(e),[]).append(e)
    todo=[]; aliases=[]
    for group in groups.values():
        if len(group)>1:aliases.append([e['id'] for e in group])
        seen=set()
        for e in group:
            sig=state(e)
            if old.get(e['id'])!=sig and sig not in seen:
                todo.append(e['id']);seen.add(sig)
    return dict(generated_at=result['generated_at'],review_ids=todo,alias_review=aliases,
        failed=[s['id'] for s in result['sources'] if not s.get('ok')],
        persistent=[s['id'] for s in result['sources'] if s.get('consecutive_failures',0)>=2],
        deferred=[s['id'] for s in result['sources'] if s.get('deferred')],
        publisher_checks=[dict(id=s['id'],at=s.get('last_attempt'),success=s.get('last_success'),
            status=s.get('fetch_status'),next=s.get('next_attempt')) for s in result['sources']])

def atomic(path,data):
    temp=path.with_suffix('.tmp')
    temp.write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n','utf-8')
    temp.replace(path)
    if json.loads(path.read_text('utf-8'))!=data:raise RuntimeError('readback mismatch')
