"""One reviewed 48-hour pulse from Watch. Never schedule day-of-month */2."""
from datetime import datetime,timezone,timedelta
from pathlib import Path
import json
import sys

def utc(v):
    d=datetime.fromisoformat(v.replace('Z','+00:00'))
    if d.tzinfo is None:raise ValueError('missing zone')
    return d.astimezone(timezone.utc)

def eligible(pulse,feed,now):
    if set(pulse)!={'slot_utc'}:raise ValueError('public timestamp only')
    slot=utc(pulse['slot_utc'])
    if slot>now or now-slot>=timedelta(hours=12):raise ValueError('invalid slot')
    prev=utc(feed['generated_at'])
    return now>=prev+timedelta(hours=48) and slot>prev

if __name__=='__main__':
    root=Path(__file__).resolve().parents[1]
    if sys.argv[1]=='workflow_dispatch':
        # The workflow requires a specific, audited technical reason.
        import os
        if not os.getenv('EXCEPTION_REASON','').strip():sys.exit('missing reason')
        print('due=true')
    else:
        load=lambda p: json.loads((root/p).read_text('utf-8'))
        ok=eligible(load('agent/window.json'),load('docs/data/intelligence.json'),datetime.now(timezone.utc))
        print('due='+str(ok).lower())
