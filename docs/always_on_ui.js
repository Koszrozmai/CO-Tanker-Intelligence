import {RELEASE_REFERENCE} from './release_reference.js';

const STORE='coIntelligenceAlwaysOnV1';
const PUBLIC_DASHBOARD='https://koszrozmai.github.io/CO-Tanker-Intelligence/';
const extension=location.protocol==='chrome-extension:';
const localFile=location.protocol==='file:' || new URLSearchParams(location.search).has('standalone');
const defaultURL=extension?new URL('data/intelligence.json',PUBLIC_DASHBOARD).href:localFile?'':'./data/intelligence.json';
const expectedPublicURL=new URL('./data/intelligence.json',location.href).href;
const $=id=>document.getElementById(id);
function element(tag,css,value) {
  const result=document.createElement(tag);
  if(css) result.className=css;
  if(value!==undefined) result.textContent=String(value);
  return result;
}
function link(url,label) {
  try {
    const target=new URL(url);
    if(target.protocol!=='https:' || target.username || target.password) throw Error();
    const a=element('a','reference-short',label);
    a.href=target.href;a.target='_blank';a.rel='noopener noreferrer';return a;
  } catch {return element('span','micro','Original link unavailable');}
}
const defaults=()=>({url:defaultURL,seen:[],saved:[],answers:{},cached:null,lastRead:'',lastVisit:'',lastError:'',briefingPrefs:{enabled:true,summary:true,requirements:true,comparison:true,actions:true}});
function validateFeed(data) {
  if(data?.schema_version!==1 || !['entries','lessons','sources'].every(k=>Array.isArray(data[k]) && data[k].length<=2000)) throw Error('Unsupported feed format');
  for(const e of data.entries) {
    if(!e || typeof e.id!=='string' || typeof e.title!=='string' || typeof e.url!=='string' || !Array.isArray(e.history||[])) throw Error('Invalid publication record');
  }
  for(const l of data.lessons) if(!l || typeof l.id!=='string' || !Array.isArray(l.questions||[]) || (l.quiz && (!Array.isArray(l.quiz.choices)||l.quiz.choices.length!==3||!Number.isInteger(l.quiz.answer)||l.quiz.answer<0||l.quiz.answer>2))) throw Error('Invalid study record');
  if(data.sources.some(s=>!s || typeof s.id!=='string')) throw Error('Invalid source records');
  return data;
}
function readStore(data) {
  const result=defaults();if(!data || typeof data!=='object'||Array.isArray(data))return result;
  for(const [key,value] of Object.entries(data))if(!Object.hasOwn(result,key))Object.defineProperty(result,key,{value,writable:true,enumerable:true,configurable:true});
  for(const key of ['url','lastRead','lastVisit','lastError']) if(typeof data[key]==='string')result[key]=data[key].slice(0,800);
  // Ignore a saved file: URL when moving from the offline file to the web edition.
  if(!result.url || (!extension && !localFile && result.url.startsWith('file:')))
    result.url=defaultURL;
  for(const key of ['seen','saved']) if(Array.isArray(data[key]))result[key]=data[key].filter(v=>typeof v==='string').slice(-2000);
  if(data.answers && typeof data.answers==='object')result.answers=Object.fromEntries(Object.entries(data.answers).filter(([k,v])=>k.length<=140 && Number.isInteger(v)&&v>=0&&v<=2).slice(-1000));
  if(data.cached)try{result.cached=validateFeed(data.cached);}catch{}
  for(const key of Object.keys(result.briefingPrefs))if(typeof data.briefingPrefs?.[key]==='boolean')result.briefingPrefs[key]=data.briefingPrefs[key];
  return result;
}
let watch=defaults();
try {watch=readStore(JSON.parse(localStorage.getItem(STORE)||'null'));}catch{}
let baseline=watch.lastVisit,requestSerial=0,pending=false,failure='',storageError=false,limit=20;
const dateFormat=new Intl.DateTimeFormat('pl-PL',{day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',timeZone:'UTC'});
const date=value=>value && Number.isFinite(Date.parse(value))?dateFormat.format(new Date(value))+' UTC':'brak potwierdzonego odczytu';
const keyFor=e=>e.id+(e.revision>1?'@'+e.revision:'');
const changedAt=e=>e.changed_at||e.updated_at||e.discovered_at||'';
function save() {
  try{localStorage.setItem(STORE,JSON.stringify(watch));storageError=false;}
  catch{storageError=true;}
  const hint=$('watchStorage');if(hint)hint.textContent=storageError?'Device storage is full or unavailable. Export a backup before leaving.':'';
}
function button(label,click) {
  const b=element('button','button-outline small',label);b.type='button';b.addEventListener('click',click);return b;
}
function articleURL(value) {
  try {
    const u=new URL(value);
    if(u.protocol!=='https:' || u.username || u.password)return '';
    u.hash='';
    for(const k of Array.from(u.searchParams.keys())) {
      if(/^utm_/i.test(k) || ['fbclid','gclid'].includes(k))u.searchParams.delete(k);
    }
    u.searchParams.sort();
    if(u.pathname!=='/')u.pathname=u.pathname.replace(/\/+$/,'');
    return u.href;
  }catch{return '';}
}
const mediaClasses=new Set(['editorial','social']);
const mediaView=value=>value==='unofficial'||mediaClasses.has(value);
const unix=value=>Date.parse(value)||0;
function comparePublications(a,b) {
  // Compare known publication dates first. Keep an unknown date unknown.
  return unix(b.published)-unix(a.published) || unix(changedAt(b))-unix(changedAt(a)) || a.title.localeCompare(b.title,'pl');
}
function combineDeskFeed(primary,release,includeRelease) {
  const sources=new Map(release.sources.map(s=>[s.id,s]));
  for(const source of primary.sources){
    const known=sources.get(source.id);
    sources.set(source.id,{...known,...source,source_class:source.source_class||known?.source_class});
  }
  const aliases=new Map(),byURL=new Map(),ids=new Set(),entries=[];
  let duplicatesMerged=0;
  function add(e) {
    const url=articleURL(e.url);
    if(ids.has(e.id))return;
    ids.add(e.id);
    const old=url && byURL.get(url);
    if(old) {
      const group=aliases.get(old.id)||[];
      group.push(e);aliases.set(old.id,group);
      duplicatesMerged++;
      return;
    }
    const source=sources.get(e.source_id);
    const entry=e.source_class||!source?.source_class?e:{...e,source_class:source.source_class};
    entries.push(entry);
    if(url)byURL.set(url,entry);
  }
  // IDs, revisions and article content from the active feed remain authoritative.
  const releaseById=includeRelease&&release!==primary?new Map(release.entries.map(e=>[e.id,e])):new Map();
  primary.entries.forEach(e=>add(ibMergeReleaseBriefing(e,releaseById.get(e.id))));
  if(includeRelease && release!==primary)release.entries.forEach(add);
  entries.sort(comparePublications);
  const searchIndex = new Map(entries.map(entry => {
    const copies = [entry, ...(aliases.get(entry.id) || [])];
    return [entry.id, copies.map(copy => publicationText(copy, sources.get(copy.source_id))).join(' ')];
  }));
  return {...primary,entries,searchIndex,readable:entries.filter(e=>articleURL(e.url)),aliases,duplicatesMerged};
}
let previousFeed=null,previousURL=null,preparedFeed=null;
function feedData() {
  const primary=watch.cached || RELEASE_REFERENCE;
  if(previousFeed!==primary || previousURL!==watch.url) {
    const standard=!watch.url || watch.url===defaultURL || watch.url===expectedPublicURL;
    preparedFeed=combineDeskFeed(primary,RELEASE_REFERENCE,standard);
    previousFeed=primary;previousURL=watch.url;
  }
  return preparedFeed;
}
function sameArticleKeys(e,field,d=feedData()){
  const articles=[e,...(d.aliases.get(e.id)||[])];
  return articles.map(a=>field==='seen'?keyFor(a):a.id);
}
function marked(e,field,d=feedData()){
  return sameArticleKeys(e,field,d).some(k=>watch[field].includes(k));
}
function toggleArticle(e,field){
  const keys=sameArticleKeys(e,field);
  if(keys.some(k=>watch[field].includes(k)))watch[field]=watch[field].filter(k=>!keys.includes(k));
  else watch[field]=[...watch[field],keys[0]].slice(-2000);
  save();render();
}
function readingStamp(d) {
  const sync=watch.lastRead && watch.cached ? 'Ostatnie pobranie na urządzenie · '+date(watch.lastRead) : '';
  const available=d.generated_at || d.reference_checked;
  const when=available?'Zbiór z '+date(available):'Brak daty zbioru';
  const local=localFile || navigator.onLine===false || !!(failure||watch.lastError);
  return ['Aplikacja 2.10.0 · Briefing RC3',local?'Kopia na urządzeniu':'',sync,when].filter(Boolean).join(' · ');
}
function isReference(d) {return ['REFERENCE_SNAPSHOT','NOT_DEPLOYED'].includes(d.collector_status)||!d.generated_at;}
function statusLine(d) {
  if(isReference(d)) return d.collector_status==='NOT_DEPLOYED'?'Oczekiwanie na pierwszy przegląd':'Wydanie referencyjne · sprawdzenie źródeł: '+(d.reference_checked||'w dniu wydania');
  const age=(Date.now()-Date.parse(d.generated_at))/3600000;
  if(!Number.isFinite(age)||age < -0.1)return 'Czas przeglądu niepotwierdzony';
  const state=({ALL_SOURCES_FAILED:'Nie udało się odczytać żadnego sprawdzanego źródła',PARTIAL:'Część źródeł była niedostępna',RUN_COMPLETED:'Zakończono przegląd źródeł'})[d.collector_status]||'Stan przeglądu nieznany';
  return (age>12?'Starszy odczyt · ':'')+state+' · '+date(d.generated_at);
}
function searchText(value) {
  return String(value || '').toLocaleLowerCase('pl').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/ł/g,'l');
}
function publicationText(entry, publisher) {
  let domain = '';
  try { domain = new URL(entry.url).hostname; } catch {}
  return searchText([entry.title, entry.topic, entry.source_name, entry.summary,
    entry.source_label, domain, publisher?.name, publisher?.url].join(' '));
}
function queryWords(query) {
  return searchText(query).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
}
function matchesQuery(text, words) {
  return words.every(word => text.includes(word));
}
function matchingEntries(d) {
  const view = $('watchFilter')?.value || 'all';
  const words = queryWords($('watchSearch')?.value);
  return d.entries.filter(e => matchesQuery(d.searchIndex.get(e.id), words) && passes(e, d, view));
}
function passes(e,d,view) {
  if(view==='unofficial')return ['editorial','social'].includes(e.source_class);
  if(['regulator','industry_body','editorial','social'].includes(view))return e.source_class===view;
  if(view==='last')return !isReference(d) && !!baseline && changedAt(e)>baseline;
  if(view==='unread')return !marked(e,'seen',d);
  if(view==='saved')return marked(e,'saved',d);
  if(view==='review')return e.scope!=='original';
  if(view==='original')return e.scope==='original';
  if(view==='europe')return ['Europe','Flag'].includes(e.region);
  if(view==='inspection')return /sire|vetting|psc|inspec|cdi/i.test(e.topic+' '+e.title);
  return true;
}
function provenanceLabel(e) {
  const labels={regulator:'OFICJALNE · urząd / administracja',
    industry_body:'ORGANIZACJA BRANŻOWA · nie jest prawem',
    editorial:'MEDIA BRANŻOWE · nieoficjalne',
    social:'SOCIAL / YOUTUBE · nieoficjalne'};
  return e.source_label || labels[e.source_class] || 'POCHODZENIE NIEPOTWIERDZONE';
}
function provenanceChip(e) {
  const node=element('span','watch-chip watch-provenance',provenanceLabel(e));
  if(mediaClasses.has(e.source_class)){
    node.classList.add('watch-media-chip');
    const kind=e.source_class==='social'?'social':'editorial';
    const icon=document.querySelector('#watchMediaControls [data-watch-view="'+kind+'"] svg');
    if(icon)node.prepend(icon.cloneNode(true));
  }
  node.title=e.publisher_review||'Weryfikuj informacje w źródle pierwotnym';
  return node;
}
/* Intelligence Briefing RC1: renderer; injected into always_on_ui.js. */
const IB_DEFAULTS={enabled:true,summary:true,requirements:true,comparison:true,actions:true};
function ibPrefs(data){
  const out={...IB_DEFAULTS};for(const k of Object.keys(out))if(typeof data?.[k]==='boolean')out[k]=data[k];return out;
}
function ibSettings(){
  const root=element('details','ib-settings');root.id='ibSettings';
  root.append(element('summary','','Intelligence Briefing · display settings'));
  const prefs=watch.briefingPrefs=ibPrefs(watch.briefingPrefs);
  const form=element('div','ib-settings-fields');
  const fields=[['enabled','Enable intelligent summaries'],['summary','Short article summary'],['requirements','Key requirements'],['comparison','Before vs. After'],['actions','Practical takeaways']];
  for(const [key,title] of fields){
    const row=element('label','ib-setting');const input=element('input','');input.type='checkbox';input.checked=prefs[key];input.disabled=key!=='enabled'&&!prefs.enabled;
    input.addEventListener('change',()=>{watch.briefingPrefs=ibPrefs({...watch.briefingPrefs,[key]:input.checked});save();ibRefreshSettings();render();});
    row.append(element('span','',title),input);form.append(row);input.dataset.pref=key;
  }
  root.append(form);return root;
}
function ibRefreshSettings(){
  const prefs=ibPrefs(watch.briefingPrefs);
  const existing=$('ibSettings');if(!existing)return;
  for(const input of existing.querySelectorAll('input[data-pref]')){input.checked=prefs[input.dataset.pref];input.disabled=input.dataset.pref!=='enabled'&&!prefs.enabled;}
}
function ibMountSettings(){
  if($('ibSettings'))return;
  const root=$('watchEntries');if(root)root.before(ibSettings());
}
function ibText(value,max=800){return typeof value==='string'?value.trim().slice(0,max):'';}
function ibSection(title,css=''){
  const box=element('section','ib-section '+css);box.append(element('h4','ib-heading',title));return box;
}
function ibTable(items){
  const dl=element('dl','ib-requirements');
  for(const f of items.slice(0,8)){
    const name=ibText(f?.label,80),value=ibText(f?.value,180);if(!name||!value)continue;
    const row=element('div','ib-requirement'),term=element('dt','',name);if(ibText(f.scope,180))term.append(element('small','ib-scope',ibText(f.scope,180)));row.append(term,element('dd','',value));dl.append(row);
  }return dl;
}
function ibComparison(items){
  const root=element('div','ib-comparisons');
  for(const f of items.slice(0,4)){
    const before=ibText(f?.before,80),after=ibText(f?.after,80),delta=ibText(f?.delta,80);if(!before||!after||!delta)continue;
    const card=element('div','ib-change');card.append(element('h5','',ibText(f.label,80)||'Changed requirement'));if(ibText(f.scope,180))card.append(element('p','ib-scope',ibText(f.scope,180)));
    const pair=element('div','ib-pair');
    for(const [i,name,value] of [[0,'PREVIOUS',before],[1,'NEW',after]]){
      if(i)pair.append(element('span','ib-arrow','→'));
      const side=element('div','ib-value');side.append(element('span','ib-caption',name),element('strong','',value));pair.append(side);
    }
    const highlight=element('div','ib-delta');highlight.append(element('strong','',delta),element('span','',f.direction==='increased'?'Value increased':f.direction==='decreased'?'Value decreased':'Change'));
    card.append(pair,highlight);root.append(card);
  }return root;
}
function ibBriefing(e,prefs=ibPrefs(watch.briefingPrefs)){
  const b=e.briefing&&e.briefing.version===1?e.briefing:null;
  const root=element('div','ib-briefing');
  const stale=b&&b.article_revision!==undefined&&b.article_revision!==(e.revision||1);
  const visible={enabled:true,summary:true,requirements:true,comparison:true,actions:true};
  const content=(p)=>{
    const wrap=element('div','ib-content');
    if(stale&&(p.summary||p.requirements||p.comparison||p.actions)){wrap.append(element('p','ib-unavailable','Previous article revision. The current version has not yet been read.'));}
    if(p.summary){
      const summary=ibText(b?.summary||e.summary,1000);
      if(summary){const s=ibSection(b?.method==='publisher_description'?'Publisher description (not full article)':b?.method==='source_excerpt'?'Short source excerpt':'Intelligence Briefing');s.append(element('p','',summary));wrap.append(s);}
      else wrap.append(element('p','ib-unavailable','Briefing not available: the original article has not yet been read.'));
    }
    if(b?.kind==='regulatory'&&!stale){
      if((p.requirements||p.comparison)&&ibText(b.regulatory_note,500))wrap.append(element('p','ib-unavailable',ibText(b.regulatory_note,500)));
      if(p.requirements&&Array.isArray(b.requirements)&&b.requirements.length){const s=ibSection('Key requirements','ib-panel');s.append(ibTable(b.requirements));wrap.append(s);}
      if(p.comparison){const s=ibSection('What has changed?','ib-panel');if(Array.isArray(b.changes)&&b.changes.length)s.append(ibComparison(b.changes));else s.append(element('p','ib-unavailable','Previous requirement not confirmed. Open the original instrument.'));wrap.append(s);}
    }
    if(p.actions&&!stale&&Array.isArray(b?.actions)&&b.actions.length){const s=ibSection(b.kind==='regulatory'?(b.actions_kind==='review_check'?'Chief Officer — review checklist':'Chief Officer — Practical actions'):'Practical takeaway');for(const a of b.actions.slice(0,3)){const value=ibText(a,500);if(value)s.append(element('p','',value));}wrap.append(s);}
    if(b&&wrap.childElementCount){
      const note=element('p','ib-source-note',(b.method==='publisher_description'?'RSS/Atom description only; full article not read. ':(b.method==='ai_summary'?'AI-assisted · ':'')+'Source content read; legal applicability not independently verified. ')+(b.read_at?ibText(b.read_at,10):''));wrap.append(note);
    }
    return wrap;
  };
  const active=prefs.enabled?prefs:{enabled:false};
  const shown=content(active);if(shown.childElementCount)root.append(shown);
  const applicable=['summary',...(b?.kind==='regulatory'?['requirements','comparison']:[]),...(b?.actions?.length?['actions']:[])];
  if((b||e.summary)&&(!prefs.enabled||applicable.some(k=>!prefs[k]))){
    const details=element('details','ib-more');const missing=prefs.enabled?Object.fromEntries(Object.keys(visible).map(k=>[k,k==='enabled'||!prefs[k]])):visible;
    details.append(element('summary','',prefs.enabled?'Show hidden briefing details':'Show full briefing'),content(missing));root.append(details);
  }
  return root;
}
function ibPreviewText(e){
  const p=ibPrefs(watch.briefingPrefs);if(!p.enabled||!p.summary)return '';
  const text=ibText(e.briefing?.summary||e.summary,400);
  return text&&e.briefing?.article_revision!==undefined&&e.briefing.article_revision!==(e.revision||1)?'Previous revision: '+text:text;
}
function ibMergeReleaseBriefing(entry,candidate){
  const b=candidate?.briefing,old=entry.briefing;
  if(!b||b.version!==1||candidate.id!==entry.id||candidate.url!==entry.url||b.source_url!==entry.url||b.article_revision!==(entry.revision||1)||(candidate.revision||1)!==(entry.revision||1))return entry;
  if(old&&old.article_revision===(entry.revision||1)){
    if(old.method!=='publisher_description'&&b.method==='publisher_description')return entry;
    if(Date.parse(b.read_at||'')<=Date.parse(old.read_at||''))return entry;
  }
  return {...entry,briefing:b,summary:entry.summary&&!old?entry.summary:b.summary};
}

function article(e) {
  const card=element('article','watch-card'),head=element('div','watch-card-head');
  head.append(provenanceChip(e),element('span','watch-chip',e.source_name||e.source_id),element('span','watch-chip',e.topic||'General'));
  const title=element('h3','');title.append(link(e.url,e.title));
  card.append(head,title,element('p','micro',e.status_label||'Listing only · original pending'));
  if(e.discovery_channel==='public_media')card.append(element('p','micro','Z publicznego indeksu mediów CO Tanker Intelligence'));
  card.append(ibBriefing(e));
  const dates=[];
  if(e.published)dates.push('Opublikowano '+e.published);
  else if(mediaClasses.has(e.source_class))dates.push('Data publikacji niepodana');
  if(e.updated_at_source)dates.push('Aktualizacja wydawcy '+e.updated_at_source);
  if(e.event_start)dates.push('Event '+e.event_start+(e.event_end?' – '+e.event_end:''));
  if(e.verified_at)dates.push('Sprawdzono oryginał '+e.verified_at.slice(0,10));
  if(e.legal_status)dates.push('Klasyfikacja · '+e.legal_status);
  if(dates.length)card.append(element('p','micro',dates.join(' · ')));
  if(e.history?.length) {
    const detail=element('details','watch-history');detail.append(element('summary','', 'Revision '+e.revision+' · View earlier versions'));
    for(const old of e.history)detail.append(element('p','micro','v'+old.revision+' · '+String(old.at||'').slice(0,10)+' · '+old.title+(old.summary?' — '+old.summary:'')));
    card.append(detail);
  }
  const actions=element('div','watch-actions');
  // The feed provides the original publisher URL. Never guess a missing link.
  const sourceLink=link(e.url,e.link_scope==='publisher_news_index'?'Otwórz zbiorczą stronę komunikatów ↗':e.scope==='listing'?'Otwórz publikację u źródła ↗':'Czytaj pełne źródło ↗');
  if(sourceLink.tagName==='A') {
    sourceLink.classList.add('watch-source-link');
    sourceLink.setAttribute('aria-label','Otwórz oryginalne źródło: '+e.title);
    sourceLink.title='Otwórz oryginalną publikację w nowej karcie';
    card.classList.add('watch-openable');
    // Tapping the summary opens the publisher; review/save buttons keep their own actions.
    card.addEventListener('click',event=>{
      if(event.target?.closest?.('a,button,summary,details,input,select,textarea,.ib-briefing'))return;
      sourceLink.click();
    });
  }
  const read=marked(e,'seen'),saved=marked(e,'saved');
  const readBtn=button(read?'Przeczytane':'Oznacz jako przeczytane',()=>toggleArticle(e,'seen'));
  const saveBtn=button(saved?'Zapisano':'Zapisz',()=>toggleArticle(e,'saved'));
  readBtn.setAttribute('aria-pressed',String(read));saveBtn.setAttribute('aria-pressed',String(saved));
  actions.append(sourceLink,readBtn,saveBtn);card.append(actions);return card;
}
function lesson(l) {
  const card=element('article','watch-card');
  card.append(element('span','watch-chip',l.status||'Guided reading'),element('h3','',l.title),element('p','watch-summary',l.learning_objective||''));
  if(l.quiz) {
    const q=l.quiz,key=l.id+'@'+(l.version||1),selected=watch.answers[key];
    card.append(element('p','watch-question',q.question));
    const choices=element('div','watch-options');
    const result=element('p','micro');result.setAttribute('role','status');
    q.choices.forEach((choice,i)=>{const opt=button(choice,()=>{watch.answers[key]=i;save();renderLessons();});opt.setAttribute('aria-pressed',String(selected===i));choices.append(opt);});
    if(selected!==undefined)result.textContent=(selected===q.answer?'Correct. ':'Review the original. ')+q.explanation;
    card.append(choices,result);
  } else for(const q of (l.questions||[]).slice(0,4))card.append(element('p','micro',q));
  const sourceLink=link(l.source_url,'Otwórz źródło ↗');if(sourceLink.tagName==='A')sourceLink.classList.add('watch-source-link');card.append(sourceLink);return card;
}
let lessonLimit=6;
function renderLessons() {
  const root=$('watchLessons');root.replaceChildren();const list=feedData().lessons;
  for(const l of list.slice(0,lessonLimit))root.append(lesson(l));
  if(!list.length)root.append(element('p','subtle','Brak nowych kart nauki. Akademia CO jest dostępna offline.'));
  if(list.length>lessonLimit)root.append(button('Show more kart nauki',()=>{lessonLimit+=12;renderLessons();}));
}

function renderBriefPreview(d) {
  const root=$('watchPreview');if(!root)return;
  root.replaceChildren();
  const eligible=d.readable;
  const first=eligible.find(e=>e.source_class==='editorial' && e.link_scope!=='publisher_news_index');
  const lead=$('mediaLead'),leadLink=$('leadMediaArticle');
  if(lead && leadLink) {
    lead.hidden=!first;
    if(first) {
      $('leadMediaMeta').textContent=[(first.source_name||first.source_id).split(' · ')[0],'nieoficjalne',first.published?'Opublikowano '+first.published:'Data publikacji niepodana'].join(' · ');
      $('leadMediaTitle').textContent=first.title;leadLink.href=first.url;
      let summary=$('leadMediaSummary');if(!summary){summary=element('p','briefing-preview-summary');summary.id='leadMediaSummary';lead.append(summary);}summary.textContent=ibPreviewText(first);summary.hidden=!summary.textContent;
    } else leadLink.removeAttribute('href');
  }
  const latest=eligible.filter(e=>e!==first).slice(0,3);
  if(!latest.length) {
    root.append(element('p','briefing-preview-empty','Brak publikacji z poprawnym odnośnikiem. Sprawdź połączenie źródeł.'));
    return;
  }
  for(const e of latest) {
    const card=element('article','briefing-preview-item');
    const shortDate=e.published?'Opublikowano '+e.published:e.updated_at_source?'Zaktualizowano '+e.updated_at_source:'';
    const publisher=(e.source_name||e.source_id||'').split(' · ')[0];
    const meta=[publisher,provenanceLabel(e),shortDate].filter(Boolean).join(' · ');
    const heading=element('h3','briefing-preview-headline');
    const sourceLink=link(e.url,e.title);
    heading.append(sourceLink);
    card.append(element('div','briefing-preview-meta',meta),heading);
    const briefingText=ibPreviewText(e);if(briefingText)card.append(element('p','briefing-preview-summary',briefingText));
    if(sourceLink.tagName==='A'){
      card.addEventListener('click',ev=>{if(!ev.target?.closest?.('a,button,input,select,summary'))sourceLink.click();});
      card.title='Otwórz pełną publikację w oryginalnym źródle';
    }
    root.append(card);
  }
}

function render() {
  if(!$('watchStatus'))return;
  const d=feedData(),headline=statusLine(d);
  const status=$('watchStatus');status.textContent=(pending?'Pobieranie… · ':'')+headline;
  $('watchError').textContent=failure || watch.lastError || '';
  $('watchStorage').textContent=storageError?'Pamięć urządzenia jest niedostępna lub pełna. Wyeksportuj kopię przed zamknięciem.':'';
  const unread=d.entries.filter(e=>!marked(e,'seen',d)).length;
  const recent=(!isReference(d)&&baseline)?d.entries.filter(e=>changedAt(e)>baseline).length:null;
  const refreshButton=$('watchRefresh');
  if(refreshButton){
    refreshButton.disabled=pending||!watch.url;
    refreshButton.setAttribute('aria-busy',String(pending));
    const label=refreshButton.querySelector('span') || refreshButton;
    label.textContent=pending?'Pobieranie…':'Odśwież aktualności';
  }
  if($('watchSyncStamp'))$('watchSyncStamp').textContent=readingStamp(d);
  const short=$('watchOverview');if(short)short.textContent=headline+' · '+(recent===null?unread+' nieprzeczytanych':recent+' nowych lub zmienionych od poprzedniej wizyty');
  renderBriefPreview(d);
  $('watchCounts').textContent=(isReference(d)?'Zbiór referencyjny':recent===null?'Pierwsza wizyta na urządzeniu':recent+' nowych lub zmienionych od poprzedniej wizyty')+' · '+unread+' nieprzeczytanych · '+d.lessons.length+' kart nauki';
  const briefing=d.briefing;
  $('watchBrief').textContent=briefing?'Przegląd dnia · '+briefing.day+' UTC · '+briefing.added+' nowych · '+briefing.amended+' zmienionych · '+briefing.checks+' przeglądów':'';
  ibMountSettings();ibRefreshSettings();
  const root=$('watchEntries');root.replaceChildren();const rows=matchingEntries(d);
  const matches=$('watchMatches'),clear=$('watchClear');
  const channel=$('watchMediaControls');
  if(channel)channel.hidden=!mediaView($('watchFilter').value);
  if(matches)matches.textContent='Wyświetlono '+Math.min(rows.length,limit)+' z '+rows.length+' pasujących publikacji'+(d.duplicatesMerged?' · Scalono w zbiorze: '+d.duplicatesMerged:'');
  if(clear)clear.hidden=($('watchFilter').value==='all'&&!$('watchSearch').value);
  document.querySelectorAll('button[data-watch-view]').forEach(control=>{
    const view=$('watchFilter').value;
    const top=channel && !channel.contains(control) && control.dataset.watchView==='unofficial';
    control.setAttribute('aria-pressed',String(top?mediaView(view):control.dataset.watchView===view));
  });
  const mediaDate=$('watchMediaDate');
  if(mediaDate){
    mediaDate.hidden=!d.media_checked;
    if(d.media_checked)mediaDate.textContent='Wspólny indeks mediów i kanałów · '+d.media_checked.slice(0,10);
  }
  rows.slice(0,limit).forEach((e,idx)=>{
    const card=article(e);
    if(idx<8)card.style.setProperty('--card-i',String(idx));
    root.append(card);
  });
  if(!rows.length){
    const activeQuery=($('watchSearch')?.value||'').trim();
    const emptyBox=element('div','watch-empty-state');
    const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');
    svg.setAttribute('viewBox','0 0 64 64');svg.setAttribute('width','52');svg.setAttribute('height','52');svg.setAttribute('aria-hidden','true');svg.setAttribute('fill','none');svg.setAttribute('stroke','currentColor');svg.setAttribute('stroke-width','2.2');svg.setAttribute('stroke-linecap','round');svg.setAttribute('stroke-linejoin','round');
    for(const dPath of ['M28 12a16 16 0 1 0 0 32 16 16 0 0 0 0-32Z','m40 40 12 12','m28 18 3.5 7.5L39 29l-7.5 3.5L28 40l-3.5-7.5L17 29l7.5-3.5Z','M8 54q5-3 10 0t10 0 10 0']){const p=document.createElementNS(ns,'path');p.setAttribute('d',dPath);svg.append(p);}
    emptyBox.append(svg,element('strong','',activeQuery?'Brak wyników dla „'+activeQuery+'”':'Brak publikacji w tym widoku'),
      element('p','subtle',$('watchFilter').value==='last'&&!baseline?'Po następnym otwarciu zobaczysz zmiany od tej wizyty.':activeQuery?'Sprawdź pisownię (PL/EN), domenę wydawcy lub wyczyść aktywne filtry.':'Zmień filtr lub odśwież aktualności, aby zobaczyć inne źródła.'));
    if (activeQuery || $('watchFilter').value !== 'all') {
      const reset = element('button','button-outline','Pokaż wszystkie publikacje');
      reset.type = 'button';
      reset.addEventListener('click', () => $('watchClear').click());
      emptyBox.append(reset);
    }
    root.append(emptyBox);
  }
  $('watchMore').hidden=rows.length<=limit;$('watchMarkAll').disabled=!rows.length;
  const sources=$('watchSources');sources.replaceChildren();
  for(const s of d.sources) {
    const row=element('div','watch-source'),info=element('div','');
    const label=s.deferred?'Ponowna próba później':s.fetch_status==='not_checked'?'Nie sprawdzono':s.ok?'Odczyt OK':'Brak dostępu';
    const heading=element('strong','');
    heading.append(link(s.url,s.name||s.id));
    info.append(heading,element('p','micro',provenanceLabel(s)),
      element('p','micro','Ostatni udany odczyt: '+date(s.last_success)+(s.last_attempt?' | Próba: '+date(s.last_attempt):'')));
    if(s.detail||s.error)info.append(element('p','micro','Problem: '+(s.detail||s.error)));
    if(!s.ok && s.url)info.append(element('p','micro','Możesz otworzyć stronę wydawcy ręcznie. Nie oznacza to poprawnej synchronizacji.'));
    row.append(info,element('span',s.ok?'status-ok':'status-fail',label));sources.append(row);
  }
  renderLessons();
}
async function getFeed(url, signal) {
  const target=new URL(url,location.href);
  if(!['http:','https:'].includes(target.protocol) || target.username || target.password || (target.origin!==location.origin&&target.protocol!=='https:'))throw Error('Enter a valid HTTPS feed');
  const credentials=target.origin===location.origin?'same-origin':'omit';
  const response=await fetch(target.href,{signal,cache:'no-store',credentials,referrerPolicy:'no-referrer'});
  if(!response.ok)throw Error('Feed returned HTTP '+response.status);
  if((response.headers.get('content-type')||'').includes('text/html'))throw Error('Otrzymano stronę HTML. Sprawdź adres kanału JSON.');
  const max=2600000,reader=response.body?.getReader();
  if(!reader || Number(response.headers.get('content-length')||0)>max)throw Error('Feed exceeds the supported size or could not be read');
  const decoder=new TextDecoder();let body='',count=0;
  try{for(;;){const {value,done}=await reader.read();if(done)break;count+=value.length;if(count>max){await reader.cancel();throw Error('Feed exceeds the supported size');}body+=decoder.decode(value,{stream:true});}}
  finally{reader.releaseLock();}
  return validateFeed(JSON.parse(body+decoder.decode()));
}
async function refresh(force=false) {
  if(!watch.url || (pending&&!force)){render();return;}
  const serial=++requestSerial,controller=new AbortController();pending=true;failure='';render();
  const timeout=setTimeout(()=>controller.abort(),15000);
  try {
    const d=await getFeed(watch.url,controller.signal);
    if(serial!==requestSerial)return;
    // A release placeholder or a failed source run may still contain useful older records.
    if((d.collector_status==='NOT_DEPLOYED'||d.collector_status==='ALL_SOURCES_FAILED')&&!d.entries.length) {
      watch.lastError='Brak wyników bieżącego przeglądu. Wyświetlam ostatni dostępny zbiór.';save();return;
    }
    if(watch.cached?.entries.length && !isReference(watch.cached) && isReference(d))throw Error('Dostępna jest wyłącznie migawka wydania');
    if(watch.cached?.generated_at && d.generated_at && Date.parse(d.generated_at)<Date.parse(watch.cached.generated_at))throw Error('Źródło zwróciło starszy zbiór');
    watch.cached=d;watch.lastRead=new Date().toISOString();watch.lastError='';
    // Do not advance the last-visit baseline while merely refreshing the feed.
    // Keep the user's unread/new labels meaningful until the next visit.
    if(d.generated_at && Number.isFinite(Date.parse(d.generated_at)))
      watch.lastVisit=d.generated_at;
    save();
    const trigger=$('watchRefresh');
    if(trigger && force){
      trigger.dataset.synced='true';
      window.clearTimeout(syncConfirmation);
      syncConfirmation=window.setTimeout(()=>{delete trigger.dataset.synced;},1400);
    }
  }catch(e){if(serial===requestSerial){failure='Nie udało się pobrać aktualności. '+(e.name==='AbortError'?'Przekroczono czas oczekiwania.':String(e.message||e))+'. Wyświetlam ostatni dostępny zbiór.';watch.lastError=failure;save();}}
  finally{clearTimeout(timeout);if(serial===requestSerial){pending=false;render();}}
}
export function exportWatchBackup() {return {...watch};}
export function importWatchBackup(data) {
  if(!data||typeof data!=='object')return;
  requestSerial++;pending=false;watch=readStore(data);baseline=watch.lastVisit;failure='';save();render();
  if($('watchFeedUrl'))$('watchFeedUrl').value=watch.url;
}
let lastAttempt=0,syncConfirmation=0;
export function onWatchPage() {
  render();if(watch.url&&!pending&&Date.now()-lastAttempt>20*60*1000){lastAttempt=Date.now();refresh();}
}
function wireReadingNavigation() {
  const dock = document.querySelector('.watch-dock');
  const more = dock?.querySelector('details');
  const trigger = more?.querySelector('summary');
  const filter = $('watchFilter');
  document.querySelectorAll('[data-watch-view]').forEach(control => {
    control.addEventListener('click', () => {
      const choice = control.dataset.watchView;
      if(control.hasAttribute('href')) $('watchSearch').value='';
      filter.value=choice;
      filter.dispatchEvent(new Event('change'));
      // The catalogue is a separate optional disclosure. A media tap shows the list first.
    });
  });
  if(!dock || !more) return;
  function current() {
    const page = location.hash.slice(1) || 'overview';
    let secondary = false;
    for(const a of dock.querySelectorAll('a[href^="#"]')) {
      const selected = a.hash === '#'+page;
      if(selected) a.setAttribute('aria-current','page');
      else a.removeAttribute('aria-current');
      if(selected && more.contains(a)) secondary=true;
    }
    trigger.classList.toggle('is-current',secondary);
  }
  dock.addEventListener('click',ev=>{
    const a=ev.target.closest('a');
    if(!a)return;
    if(more.contains(a))trigger.focus();
    more.open=false;
  });
  document.addEventListener('click',ev=>{if(more.open && !more.contains(ev.target))more.open=false;});
  document.addEventListener('keydown',ev=>{if(ev.key==='Escape' && more.open){more.open=false;trigger.focus();}});
  window.addEventListener('hashchange',()=>{more.open=false;current();});
  current();
}

export function wireWatch() {
  if(!$('watchSaveUrl'))return;
  wireReadingNavigation();
  window.addEventListener('online',render);
  window.addEventListener('offline',render);
  $('watchFeedUrl').value=watch.url;
  $('watchHosted').href=PUBLIC_DASHBOARD+'#watch';
  const reset=$('watchUseGithub');
  if(reset){reset.hidden=localFile||extension;reset.textContent='Przywróć domyślne źródło';}
  if(reset)reset.addEventListener('click',async()=>{
    watch.url='./data/intelligence.json';watch.cached=null;watch.lastVisit='';watch.lastRead='';
    watch.lastError='';baseline='';save();$('watchFeedUrl').value=watch.url;
    lastAttempt=Date.now();await refresh(true);
  });
  $('watchSaveUrl').addEventListener('click',async()=>{
    const value=$('watchFeedUrl').value.trim()||defaultURL;
    try {
      if(value){
        const u=new URL(value,location.href);
        if(u.protocol!=='https:' && !(value===defaultURL && u.origin===location.origin))throw Error('Use an HTTPS feed');
        if(u.username||u.password)throw Error('Remove credentials from the URL');
        if(extension && !await chrome.permissions.request({origins:[u.origin+'/*']}))throw Error('Feed permission was declined');
      }
      if(watch.url!==value){watch.cached=null;watch.lastVisit='';watch.lastRead='';watch.lastError='';baseline='';}
      watch.url=value;save();lastAttempt=Date.now();await refresh(true);
    }catch(e){failure=e.message;render();}
  });
  $('watchClear')?.addEventListener('click',()=>{
    $('watchFilter').value='all';$('watchSearch').value='';limit=20;render();$('watchSearch').focus();
  });
  $('watchRefresh').addEventListener('click',()=>{lastAttempt=Date.now();refresh(true);});
  $('watchMarkAll').addEventListener('click',()=>{
    const data=feedData(),shown=matchingEntries(data).slice(0,limit);
    watch.seen=[...new Set([...watch.seen,...shown.map(keyFor)])].slice(-2000);save();render();
  });
  $('watchMore').addEventListener('click',()=>{limit+=30;render();});
  for(const id of ['watchFilter','watchSearch'])$(id).addEventListener(id==='watchSearch'?'input':'change',()=>{limit=20;render();});
  // The overview and Watch share one refresh, even if both initialise at the same time.
  if(extension && watch.url===defaultURL) {
    render();chrome.permissions.contains({origins:[new URL(PUBLIC_DASHBOARD).origin+'/*']}).then(granted=>{if(granted)onWatchPage();else lastAttempt=Date.now();}).catch(()=>{});
  } else onWatchPage();
}
