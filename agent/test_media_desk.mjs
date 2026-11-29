import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

// Exercise the same Watch module that is embedded in the offline reading edition.
const script=readFileSync(new URL('../docs/always_on_ui.js',import.meta.url),'utf8')
  .replace(/^import[^\n]*\n/,'').replace(/^export (?=function)/gm,'');
const source=(id,source_class)=>({id,source_class});
function entry(id,source_id,published,path){
  return {id,source_id,title:id,url:'https://example.org/'+path,published};
}
const paper=source('paper','editorial');
const video=source('video','social');
const release={sources:[paper,video],entries:[
  entry('issue-one','paper','2026-11-25','one?utm_source=local'),
  entry('training','video','2026-11-26','clip')
]};
const old={sources:[{id:'paper',source_class:null}],entries:[
  {...entry('private-id','paper','2026-11-25','one#saved'),summary:'Verified by reader',revision:3},
  {...entry('old','paper','2026-06-01','old'),changed_at:'2026-11-28T09:00:00Z'},
  {...entry('undated','paper',null,'unknown'),discovered_at:'2026-11-28T09:01:00Z'}
]};
const ctx=vm.createContext({RELEASE_REFERENCE:release,URL,URLSearchParams,
  location:new URL('https://example.org/'),localStorage:{getItem:()=>null},navigator:{onLine:false}});
vm.runInContext(script,ctx);
test('mixed archive keeps private entries and aliases while recovering the bundled sources',()=>{
  const view=ctx.combineDeskFeed(old,release,true);
  assert.deepEqual(Array.from(view.entries,e=>e.id),['training','private-id','old','undated']);
  assert.equal(view.entries[1].summary,'Verified by reader');
  assert.equal(view.entries[1].source_class,'editorial');
  assert.equal(view.aliases.get('private-id')[0].id,'issue-one');
  assert.equal(view.duplicatesMerged,1);
  assert.equal(view.readable.length,4);
  assert.deepEqual(Array.from(ctx.sameArticleKeys(view.entries[1],'seen',view)),['private-id@3','issue-one']);
  assert.deepEqual(Array.from(ctx.sameArticleKeys(view.entries[1],'saved',view)),['private-id','issue-one']);
  assert.equal(old.entries[0].source_class,undefined);
});
test('custom sources stay isolated and ordered by publication date',()=>{
  const view=ctx.combineDeskFeed(old,release,false);
  assert.deepEqual(Array.from(view.entries,e=>e.id),['private-id','old','undated']);
});
test('normalization retains meaningful parameters and rejects non-HTTPS publisher links',()=>{
  assert.equal(ctx.articleURL('https://example.org/news/?utm_medium=rss&item=2#chapter'),'https://example.org/news?item=2');
  assert.notEqual(ctx.articleURL('https://example.org/news?item=1'),ctx.articleURL('https://example.org/news?item=2'));
  assert.equal(ctx.articleURL('http://example.org/feed'),'');
  assert.equal(ctx.articleURL('https://username@example.org/'),'');
  assert.equal(ctx.articleURL('javascript:void(0)'),'');
});

test('source search combines unordered PL/EN words, folds Polish accents and matches article domain',()=>{
 const publications=[{id:'psc',name:'Paris MoU',url:'https://parismou.org/'}];
 const item={source_id:'psc',title:'Przegląd załogi — inspection',url:'https://cdn.parismou.org/news/psc-2026'};
 const index=ctx.publicationText(item,publications[0]);
 assert.equal(ctx.matchesQuery(index,ctx.queryWords('zalogi, parismou')),true);
 assert.equal(ctx.matchesQuery(index,ctx.queryWords('inspection cdn.parismou.org')),true);
 assert.equal(ctx.matchesQuery(index,ctx.queryWords('zalogi EMSA')),false);
});
