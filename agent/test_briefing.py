import unittest
from briefing import analyse
class BriefingRegression(unittest.TestCase):
 def test_change(self):
  r=analyse('SOLAS amendment to equipment testing',['The amendment extends the mandatory equipment testing interval from three to five years.'],'https://example.org/a')
  self.assertEqual(r['changes'][0]['delta'],'+2 years')
 def test_proposal(self):
  r=analyse('SOLAS amendment to equipment testing',['The draft amendment proposes that the mandatory testing interval would change from 3 years to 5 years.'],'https://example.org/a')
  self.assertFalse(r['changes']);self.assertFalse(r['requirements'])
 def test_current_only(self):
  r=analyse('SOLAS amendment to equipment testing',['The regulation requires load testing at least every 5 years.'],'https://example.org/a')
  self.assertFalse(r['changes']);self.assertEqual(r['requirements'][0]['value'],'at least every 5 years')
 def test_plain_article(self):
  r=analyse('Cargo pump cavitation and vibration',['Cargo pumps may be affected by low suction pressure and vapor bubbles, which can increase vibration.'],'https://example.org/a')
  self.assertEqual(r['kind'],'article');self.assertFalse(r['requirements'])
if __name__=='__main__':unittest.main()
