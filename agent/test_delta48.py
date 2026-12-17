import copy
from datetime import timedelta
import json
from pathlib import Path
import unittest
from unittest.mock import patch
from collector import run
from briefing import enrich_entries
from review_delta import changes
from source_discovery import discover
from window import eligible,utc
from test_collector import FakeSession,FakeResponse,SRC

class DeltaTest(unittest.TestCase):
    def test_strict_window_and_private_input(self):
        for d in ['2026-12-31','2028-02-28','2027-03-27','2027-10-30']:
            t=utc(d+'T11:00:00Z')
            feed={'generated_at':t.isoformat()}
            for h in (24,47,48,49):
                clock=t+timedelta(hours=h)
                self.assertEqual(eligible({'slot_utc':clock.isoformat()},feed,clock),h>=48)
            with self.assertRaises(ValueError):eligible({'slot_utc':t.isoformat(),'extra':1},feed,t)
    def test_hash_and_revision(self):
        one=run([SRC],{},FakeSession())
        with patch('collector.parse_html',side_effect=AssertionError):
            two=run([SRC],one,FakeSession())
        self.assertEqual(two['sources'][0]['fetch_status'],'hash_hit')
        self.assertEqual(changes(one,two)['review_ids'],[])
        self.assertEqual(two['entries'],one['entries'])
        class Other(FakeResponse):
            def iter_content(self,chunk_size):
                yield next(super().iter_content(chunk_size)).replace(b'guidance',b'guidance revision 2')
        sess=FakeSession();sess.get=lambda *a,**k:Other()
        third=run([SRC],two,sess)
        self.assertEqual(len(changes(two,third)['review_ids']),1)
        self.assertEqual(third['entries'][0]['revision'],2)
    def test_validators_errors(self):
        class Conditional(FakeSession):
            def get(self,*a,**kw):
                r=FakeResponse();r.status_code=304;return r
        first=run([SRC],{},FakeSession())
        self.assertFalse(run([SRC],first,Conditional())['sources'][0]['ok'])
        first['sources'][0]['etag']='"match"'
        b=run([SRC],first,Conditional())
        self.assertEqual(b['sources'][0]['fetch_status'],'unchanged')
        self.assertEqual(len(b['sources'][0]['history']),2)
        self.assertFalse(run([{**SRC,'path_rule':'/changed/'}],first,Conditional())['sources'][0]['ok'])
    def test_discovery_shared(self):
        session=FakeSession()
        session.get=lambda *a,**kw:self.fail('duplicate read')
        d=discover(['https://a.org/','https://b.org/'],session,{'https://a.org/':None},{'https://a.org/','https://b.org/'})
        self.assertEqual([x['status'] for x in d['checks']],['unchanged','collector_unavailable'])
    def test_body_ttl_does_not_repeat_ai(self):
        item=run([SRC],{},FakeSession())['entries'][0]
        with patch('briefing.fetch_public',return_value=['A public release about the chemical tanker and updated port guidance.']),patch('briefing.analyse',return_value={'version':1,'kind':'article','summary':'s','method':'source_excerpt'}) as analyse:
            for i in range(2):enrich_entries([item],{SRC['id']:SRC},session=FakeSession())
            self.assertEqual(analyse.call_count,1)
    def test_imo_casing(self):
        first=run([SRC],{},FakeSession())
        first['entries'][0]['url']=first['entries'][0]['url'].replace('pages','Pages')
        first['entries'][0]['id']='old'
        self.assertEqual(len(run([SRC],first,FakeSession())['entries']),1)
    def test_real_snapshot(self):
        p=Path(__file__).parent.parent/'docs/data/intelligence.json'
        if not p.exists():self.skipTest('no bundle')
        prior=json.loads(p.read_text())
        delta=changes(prior,copy.deepcopy(prior))
        self.assertFalse(delta['review_ids'])
        self.assertEqual(len(prior['sources']),len(delta['publisher_checks']))
