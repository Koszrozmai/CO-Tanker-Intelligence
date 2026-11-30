import json,unittest
from datetime import datetime,timezone
from pathlib import Path
from briefing import briefing_queue
from collector import parse_html

class ProductionRegression(unittest.TestCase):
 def test_official_priority_and_publisher_rotation(self):
  registry={k:{'host':k+'.example','source_class':c} for k,c in [('news','editorial'),('a','regulator'),('b','regulator')]}
  def entry(k,i,title='Maritime news'):
   return {'source_id':k,'url':f'https://{k}.example/{i}','title':title}
  entries=[entry('news',i) for i in range(10)]+[entry('a',1),entry('a',2,'SOLAS amendment'),entry('b',1)]
  q=list(briefing_queue(entries,registry));self.assertEqual([e['source_id'] for e in q[:3]],['a','b','news']);self.assertEqual(q[0]['title'],'SOLAS amendment');self.assertEqual(len(q),len(entries))
 def test_backoff_and_fresh_reads_skipped(self):
  registry={'a':{'host':'a.example','source_class':'regulator'}}
  e={'source_id':'a','url':'https://a.example/one','title':'SOLAS amendment'}
  fresh={**e,'briefing':{'version':1,'method':'source_excerpt','article_revision':1,'read_at':'2099-01-01T00:00:00Z'}}
  self.assertFalse(list(briefing_queue([fresh,{**e,'briefing_retry_after':'2099-01-01T00:00:00Z'}],registry)))
 def test_meeting_table_short_titles_and_dates(self):
  src=next(s for s in json.loads(Path(__file__).with_name('sources.json').read_text()) if s['id']=='imo_meetings')
  year=datetime.now(timezone.utc).year
  raw=f'<table><tr><td><a href="/en/mediacentre/meetingsummaries/pages/msc-session.aspx">MSC 111th session</a></td><td>01/01/{year}</td></tr><tr><td><a href="/en/mediacentre/meetingsummaries/pages/old.aspx">MSC old session</a></td><td>01/01/2020</td></tr></table>'
  r=parse_html(src,raw);self.assertEqual(len(r),1);self.assertEqual(r[0]['published'],f'{year}-01-01');self.assertEqual(r[0]['title'],'MSC 111th session')
 def test_paris_current_slug_and_dated_card(self):
  src=next(s for s in json.loads(Path(__file__).with_name('sources.json').read_text()) if s['id']=='paris')
  year=datetime.now(timezone.utc).year
  raw=f'<a href="/performance-lists/">1 January {year} Paris MoU publishes performance lists Read more</a><a href="/contact/">Read more</a><a href="https://evil.example/">1 January {year} Wrong outside source Read more</a>'
  r=parse_html(src,raw);self.assertEqual(len(r),1);self.assertEqual(r[0]['published'],f'{year}-01-01');self.assertEqual(r[0]['title'],'Paris MoU publishes performance lists')
