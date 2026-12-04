import {resourceBudgets,validateResourceQuantity} from './resource-budget.js';
import {historicalViews,historicalContext,advanceHistoricalViews} from './historical-context.js';
import {buildContext} from './ai-context.js';
import {scopeSupportIssue,scopeOriginIssue,ambiguitySources,ownEntry} from './scope-integrity.js';
import {validateScope,scopeOf,covers} from './context-scope.js';
import {empty as coreEmpty,reduce as coreReduce,replay as coreReplay,clone,current,assess,claimStatus,dependents,reserveRevision} from './engine.js';
export {clone,current,claimStatus,dependents};
export const POLICY='prototype-0.4.11';
const STORAGE_POLICY='prototype-0.4.5';
const PREVIOUS_POLICY='prototype-0.4.1';
const PATCH_POLICY='prototype-0.4.2';
const FROZEN_POLICY='prototype-0.4.4';
const REPAIRED_POLICY='prototype-0.4.3';
const HISTORICAL_POLICIES=new Set(['prototype-0.1','prototype-0.2','prototype-0.2.1','prototype-0.3','prototype-0.4']);
const LEGACY_POLICY='prototype-0.2';
export function empty(){return {...coreEmpty(),policy:POLICY,areas:{},links:{},topics:{},claimOrigins:{},scopeExceptions:{},scopeAmbiguities:{}};}
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
function id(x){if(typeof x!=='string'||!x.trim()||['__proto__','constructor','prototype'].includes(x))throw Error('Invalid identifier.');}
function text(x,max=8000){if(typeof x!=='string'||!x.trim()||x.length>max)throw Error('Text is required and must fit the field limit.');}
function area(s,key){id(key);if(!own(s.areas,key))throw Error('Conversation area not found.');return s.areas[key];}
function editable(a){if(a.status!=='open')throw Error('Reopen this area before changing its contents.');}
const snap=s=>({claims:clone(s.branches.trunk.claims),reviews:clone(s.branches.trunk.reviews),base:s.trunkVersion});
export function latestMain(s){return Object.values(s.areas).filter(a=>a.kind!=='branch').at(-1);}
function topicFor(s,p,kind){
 const fallback=kind==='branch'?s.areas[p.parent]?.topicId:latestMain(s)?.topicId;
 if(p.newTopic){id(p.newTopic.id);text(p.newTopic.title,120);if(own(s.topics,p.newTopic.id))throw Error('Topic ID already exists.');if(p.topicId)throw Error('Choose an existing topic or a new topic.');s.topics[p.newTopic.id]={id:p.newTopic.id,title:p.newTopic.title};return p.newTopic.id;}
 if(p.topicId){id(p.topicId);if(!own(s.topics,p.topicId))throw Error('Topic not found.');return p.topicId;}
 if(fallback)return fallback;
 s.topics[p.id]={id:p.id,title:p.title};return p.id;
}
function makeArea(s,e,kind){const p=e.payload;if(kind!=='branch'&&p.parent!=null)throw Error('Main conversation parent must be null.');id(p.id);text(p.title,120);if(own(s.areas,p.id))throw Error('Area ID already exists.');return {id:p.id,title:p.title,topicId:topicFor(s,p,kind),kind,parent:p.parent??null,created:e.seq,at:e.at,status:'open',messages:[],questions:[],summaries:[],merges:[],snapshot:snap(s)};}
function signature(c,r){return JSON.stringify(c?{active:c.active,revision:current(c),review:ownEntry(r,current(c).id)??null}:null);}
export function changes(s,key){const a=area(s,key);if(a.kind!=='branch')return [];const b=s.branches[a.branchId];return Object.values(b.claims).filter(c=>signature(c,b.reviews)!==signature(ownEntry(b.forkClaims,c.id),b.forkReviews)).map(c=>({id:c.id,text:current(c).text,revision:current(c).id,kind:!ownEntry(b.forkClaims,c.id)?'Added':!c.active?'Withdrawn':current(c).id!==current(b.forkClaims[c.id]).id?'Revised':'Assessment'}));}
export function previewMerge(s,key,selection){return previewMergeAtPolicy(s,key,selection,false);}
function previewMergeAtPolicy(s,key,selection,historical,legacyNumeric=false){const a=area(s,key);if(a.kind!=='branch')throw Error('Only branch contributions can be merged.');const b=s.branches[a.branchId],t=s.branches.trunk,issues=[],conflicts=[];const pending=changes(s,key);if(a.status!=='open')issues.push({message:'Reopen this branch before merging.'});if(!Array.isArray(selection)||!selection.length)issues.push({message:'Select at least one contribution.'});const selected=[...new Set(selection||[])];const candidate={...clone(t),id:'merge-preview',closed:false,base:s.trunkVersion};
 for(const key of selected){if(!pending.some(x=>x.id===key)){issues.push({message:'Selected contribution is no longer pending.'});continue;}const incoming=b.claims[key],baseline=ownEntry(b.forkClaims,key),now=ownEntry(t.claims,key);const incomingSig=signature(incoming,b.reviews),nowSig=signature(now,t.reviews),baseSig=signature(baseline,b.forkReviews);if(nowSig!==baseSig&&nowSig!==incomingSig){conflicts.push(key);issues.push({claim:key,message:`Concurrent change: “${current(incoming).text}” differs from the current accepted revision or assessment. Reconcile it explicitly before merging.`});continue;}
  candidate.claims[key]=clone(incoming);for(const r of incoming.revisions){if(ownEntry(b.reviews,r.id))candidate.reviews[r.id]=clone(b.reviews[r.id]);}
 }
 const check=assess({...s,branches:{...s.branches,'merge-preview':candidate}},'merge-preview',legacyNumeric?{}:{budgetCheck:resourceBudgets});issues.push(...check.issues);
 if(historical){
  // Exact pre-0.4.1 enforcement is used only while replaying recorded history.
  for(const key of selected){const c=candidate.claims[key];if(!c?.active)continue;for(const d of current(c).deps){const support=candidate.claims[d.claim];if(current(c).contextScope&&support&&!covers(s,scopeOf(s,support),scopeOf(s,c)))issues.push({claim:key,message:'Supporting claim scope is narrower or unrelated. Narrow this contribution or explicitly revise and assess its support.'});}}
 }else for(const c of Object.values(candidate.claims)){
  if(!c.active||(!selected.includes(c.id)&&!current(c).deps.length))continue;
  const problem=scopeSupportIssue(s,candidate,c.id);if(problem)issues.push({claim:c.id,message:problem});
 }
 return {ok:issues.length===0,issues,conflicts,candidate,selected,budgets:check.budgets,base:b.base,current:s.trunkVersion,rebased:b.base!==s.trunkVersion,fingerprint:JSON.stringify(b)};
}
export function reduce(previous,e){return applyEvent(previous,e,false);}
// Derived provenance survives replacement of the carried revision list. Historical
// snapshots, immutable revision bindings and event bytes remain untouched.
function applyEvent(previous,e,historical,compat041=false,compat042=false,recordedContext,legacyNumeric=false){
 const input=compat041?{...previous,scopeAmbiguities:{}}:previous;
 const next=applyEventBody(input,e,historical,compat041||compat042,recordedContext,legacyNumeric);
 next.scopeAmbiguities=clone(previous.scopeAmbiguities??{});
 const p=e.payload;
 if(e.type==='area.reconcile'&&p.choice==='keep-branch'){
  const branch=previous.areas[p.area].branchId;
  const sources=ambiguitySources(previous,previous.branches[branch].claims[p.claim]);
  if(ownEntry(next.scopeExceptions,p.revisionId))sources.push(p.revisionId);
  if(sources.length)next.scopeAmbiguities[p.revisionId]=[...new Set(sources)];
 }else if(e.type==='claim.revised'&&!p.revision.contextScope){
  const sources=ambiguitySources(previous,previous.branches[p.branch].claims[p.id]);
  if(sources.length)next.scopeAmbiguities[p.revision.id]=sources;
 }
 return next;
}
function applyEventBody(previous,e,historical,replayCurrentPolicy,recordedContext,legacyNumeric){if(e.policy!=null&&e.policy!==POLICY&&e.policy!==PREVIOUS_POLICY&&e.policy!==PATCH_POLICY&&e.policy!==REPAIRED_POLICY&&e.policy!==FROZEN_POLICY&&e.policy!==STORAGE_POLICY&&!HISTORICAL_POLICIES.has(e.policy))throw Error('Unsupported event policy.');const p=e.payload;if(!p||!e.id||!e.at||typeof e.type!=='string')throw Error('Invalid event.');if(!e.type.startsWith('area.')&&!e.type.startsWith('link.')){if(e.type==='merge.committed'&&Object.keys(previous.areas).length)throw Error('Use a selective conversation merge.');const owner=Object.values(previous.areas).find(a=>a.branchId===p.branch);if(owner)editable(owner);if(p.revision?.contextScope)validateScope(previous,p.revision.contextScope);
 if(!legacyNumeric&&['claim.created','claim.revised'].includes(e.type))validateResourceQuantity(p.revision?.quantity);
 if(!legacyNumeric&&e.type==='merge.committed'){const check=assess(previous,p.branch,{budgetCheck:resourceBudgets});if(!check.ok)throw Error(check.issues[0].message);}
 const next={...coreReduce(previous,e),policy:POLICY};
 if(e.type==='claim.created'&&owner)next.claimOrigins[p.revision.id]=owner.id;
 return next;}const s=clone(previous);
 if(e.type==='area.main'){const a=makeArea(s,e,'main');a.after=latestMain(s)?.id??null;s.areas[a.id]=a;}
 else if(e.type==='area.branch'){const origin=area(s,p.parent);const a=makeArea(s,e,'branch');id(p.branchId);if(own(s.branches,p.branchId))throw Error('Branch ID already exists.');const basis=origin.kind==='branch'?s.branches[origin.branchId]:origin.snapshot;s.branches[p.branchId]={id:p.branchId,name:p.title,base:basis.base,claims:clone(basis.claims),reviews:clone(basis.reviews),forkClaims:clone(basis.claims),forkReviews:clone(basis.reviews)};a.branchId=p.branchId;a.snapshot={claims:clone(basis.claims),reviews:clone(basis.reviews),base:basis.base};s.areas[a.id]=a;}
 else if(e.type==='area.attach'){const a=makeArea(s,e,'branch');area(s,p.parent);id(p.branchId);const b=ownEntry(s.branches,p.branchId);if(!b||b.closed||p.branchId==='trunk')throw Error('Cannot attach this branch.');if(Object.values(s.areas).some(x=>x.branchId===p.branchId))throw Error('Branch is already attached.');b.forkClaims=clone(p.forkClaims??s.branches.trunk.claims);b.forkReviews=clone(p.forkReviews??s.branches.trunk.reviews);a.branchId=p.branchId;s.areas[a.id]=a;}
 else if(e.type==='area.message'){const a=area(s,p.area);editable(a);id(p.id);text(p.text);if(!['human','sample'].includes(p.author))throw Error('Unsupported author.');if(Object.values(s.areas).some(x=>x.messages.some(m=>m.id===p.id)))throw Error('Message ID reused.');a.messages.push({id:p.id,text:p.text,author:p.author,at:e.at,seq:e.seq});}
 else if(e.type==='area.ai.requested'){
  if(!historical&&!replayCurrentPolicy&&e.policy!==POLICY)throw Error('New AI requests require the current event policy.');
  const a=area(s,p.area);editable(a);id(p.id);id(p.messageId);text(p.prompt);
  if(Object.values(s.areas).some(x=>(x.aiRequests||[]).some(r=>r.id===p.id)))throw Error('AI request ID reused.');
  if(Object.values(s.areas).some(x=>x.messages.some(m=>m.id===p.messageId)))throw Error('Message ID reused.');
  const context=recordedContext??buildContext(previous,p.area,{extraAreas:p.extraAreas,prompt:p.prompt});
  if(JSON.stringify(context)!==JSON.stringify(p.context))throw Error('AI context changed; reopen the preview.');
  a.aiRequests??=[];a.aiRequests.push({id:p.id,status:'pending',context,at:e.at,seq:e.seq,messageId:p.messageId});
  a.messages.push({id:p.messageId,text:p.prompt.trim(),author:'human',at:e.at,seq:e.seq,requestId:p.id});
 }
 else if(e.type==='area.ai.completed'){
  const a=area(s,p.area),r=(a.aiRequests||[]).find(x=>x.id===p.requestId);id(p.messageId);
  if(!r||r.status==='completed')throw Error('AI request is missing or already completed.');
  if(Object.values(s.areas).some(x=>x.messages.some(m=>m.id===p.messageId)))throw Error('Message ID reused.');
  text(p.reply?.text,24000);text(p.reply.model,120);text(p.reply.responseId,160);
  if(!['completed','incomplete'].includes(p.reply.status))throw Error('Unsupported AI response status.');
  const usage=p.reply.usage;
  if(!usage||['input_tokens','output_tokens','total_tokens'].some(k=>!Number.isSafeInteger(usage[k])||usage[k]<0))throw Error('Invalid token usage.');
  r.status='completed';r.completedAt=e.at;r.responseId=p.reply.responseId;
  a.messages.push({id:p.messageId,text:p.reply.text,author:'assistant',at:e.at,seq:e.seq,requestId:r.id,model:p.reply.model,responseId:p.reply.responseId,responseStatus:p.reply.status,usage:clone(usage)});
 }
 else if(e.type==='area.ai.failed'){
  const a=area(s,p.area),r=(a.aiRequests||[]).find(x=>x.id===p.requestId);
  if(!r||r.status!=='pending')throw Error('Pending AI request not found.');text(p.reason,1000);r.status='failed';r.failure=p.reason;r.failedAt=e.at;
 }
 else if(e.type==='area.summary'){const a=area(s,p.area);editable(a);text(p.text,2000);if(!Array.isArray(p.sources)||!p.sources.length||p.sources.some(x=>!a.messages.some(m=>m.id===x)))throw Error('Summary must cite messages in this area.');a.summaries.push({text:p.text,sources:clone(p.sources),at:e.at,seq:e.seq,lastMessage:a.messages.at(-1)?.id});}
 else if(e.type==='area.question'){const a=area(s,p.area);editable(a);text(p.text,1000);id(p.id);if(a.questions.some(q=>q.id===p.id))throw Error('Question ID reused.');a.questions.push({id:p.id,text:p.text,resolved:false,seq:e.seq});}
 else if(e.type==='area.resolve'){const a=area(s,p.area);editable(a);const q=a.questions.find(x=>x.id===p.id);if(!q||q.resolved)throw Error('Open question not found.');text(p.reason,2000);q.resolved=true;q.resolution=p.reason;q.resolvedAt=e.at;}
 else if(e.type==='area.status'){const a=area(s,p.area);if(!['open','deferred','abandoned'].includes(p.status))throw Error('Invalid area status.');text(p.reason,2000);a.status=p.status;a.statusReason=p.reason;}
 else if(e.type==='area.reconcile'){const a=area(s,p.area);editable(a);if(a.kind!=='branch')throw Error('Branch required.');const b=s.branches[a.branchId],t=s.branches.trunk;if(p.expected!==s.trunkVersion||p.fingerprint!==JSON.stringify(b))throw Error('State changed; reopen reconciliation.');if(!['keep-branch','use-accepted'].includes(p.choice))throw Error('Choose a resolution.');id(p.claim);text(p.reason,2000);if(!ownEntry(b.claims,p.claim)||!ownEntry(t.claims,p.claim))throw Error('Both records must exist.');
  const next=clone(t.claims[p.claim]);if(p.choice==='keep-branch'){id(p.revisionId);const incoming=b.claims[p.claim],scope=scopeOf(s,incoming);if(!historical){const originIssue=scopeOriginIssue(s,incoming);if(originIssue)throw Error(originIssue);if(!current(incoming).contextScope&&e.policy!==POLICY&&!replayCurrentPolicy)throw Error('Use the current event policy when reconciling legacy applicability.');}const revision={...clone(current(incoming)),...(!historical?{contextScope:clone(scope)}:{}),id:p.revisionId};reserveRevision(s,p.claim,revision);next.revisions.push(revision);next.active=b.claims[p.claim].active;if(historical&&!current(incoming).contextScope&&JSON.stringify(scope)!==JSON.stringify(scopeOf(s,next))){s.scopeExceptions??={};s.scopeExceptions[revision.id]={from:clone(scope),to:clone(scopeOf(s,next))};}}
  b.claims[p.claim]=next;b.forkClaims[p.claim]=clone(t.claims[p.claim]);for(const r of t.claims[p.claim].revisions){if(ownEntry(t.reviews,r.id)){b.reviews[r.id]=clone(t.reviews[r.id]);b.forkReviews[r.id]=clone(t.reviews[r.id]);}else delete b.forkReviews[r.id];}a.reconciliations??=[];a.reconciliations.push({claim:p.claim,choice:p.choice,reason:p.reason,at:e.at});
 }
 else if(e.type==='area.merge'){if(p.parent!=null)throw Error('Merge node parent must be null.');const a=area(s,p.area);editable(a);id(p.nodeId);text(p.title,120);text(p.note,2000);if(own(s.areas,p.nodeId))throw Error('Merge node already exists.');if(p.expected!==s.trunkVersion)throw Error('Accepted work changed; reopen the preview.');const check=previewMergeAtPolicy(s,p.area,p.selection,historical,legacyNumeric);if(p.fingerprint!==check.fingerprint)throw Error('Branch changed; reopen the preview.');if(!check.ok)throw Error(check.issues[0].message);const prior=latestMain(s)?.id??null;s.trunkVersion++;s.branches.trunk={id:'trunk',name:'Accepted work',base:s.trunkVersion,claims:check.candidate.claims,reviews:check.candidate.reviews};const accepted=check.selected.map(key=>({id:key,revision:current(s.branches.trunk.claims[key]).id,text:current(s.branches.trunk.claims[key]).text,active:s.branches.trunk.claims[key].active}));const node={id:p.nodeId,title:p.title,topicId:a.topicId,kind:'merge',parent:null,after:prior,sourceArea:a.id,policy:e.policy??LEGACY_POLICY,created:e.seq,at:e.at,status:'open',messages:[],questions:[],summaries:[],merges:[],accepted,note:p.note,snapshot:snap(s)};s.areas[node.id]=node;a.merges.push({node:node.id,accepted,seq:e.seq});const b=s.branches[a.branchId];for(const key of check.selected){b.forkClaims[key]=clone(b.claims[key]);for(const r of b.claims[key].revisions){if(ownEntry(b.reviews,r.id))b.forkReviews[r.id]=clone(b.reviews[r.id]);}}}
 else if(e.type==='link.created'){id(p.id);if(own(s.links,p.id))throw Error('Link already exists.');area(s,p.from);area(s,p.to);if(p.from===p.to)throw Error('Choose two different areas.');if(!['related','shared-question','possible-conflict'].includes(p.kind))throw Error('Unsupported relationship.');text(p.reason,2000);s.links[p.id]={id:p.id,from:p.from,to:p.to,kind:p.kind,reason:p.reason,status:'suggested',at:e.at};}
 else if(e.type==='link.reviewed'){id(p.id);const l=ownEntry(s.links,p.id);if(!l||!['confirmed','dismissed'].includes(p.status))throw Error('Link not found or invalid outcome.');text(p.reason,2000);l.status=p.status;l.reviewReason=p.reason;}
 else throw Error('Unknown conversation operation.');return s;
}
export function replay(events){
 let s=empty();const seen=new Set(),views=historicalViews(events);
 for(let i=0;i<events.length;i++){
  const e=events[i];if(e.seq!==i+1||seen.has(e.id))throw Error('Invalid or duplicate event ordering.');seen.add(e.id);
  const recorded=e.type==='area.ai.requested'?historicalContext(views,s,e):undefined;
  const next=applyEvent(s,e,e.policy==null||HISTORICAL_POLICIES.has(e.policy),e.policy===PREVIOUS_POLICY,[PATCH_POLICY,REPAIRED_POLICY,FROZEN_POLICY,STORAGE_POLICY].includes(e.policy),recorded,e.policy!==POLICY);
  advanceHistoricalViews(views,s,next,e);s=next;
 }
 return s;
}
export function decode(raw){const d=JSON.parse(raw);if(d.format!=='nfc-prototype'||!Array.isArray(d.events)||d.events.length>10000)throw Error('Unsupported workspace file.');if(d.rules==='prototype-0.1'&&d.schema===1){coreReplay(d.events);return attachLegacy(d.events);}if(!((d.schema===6&&d.rules===POLICY)||(d.schema===5&&[STORAGE_POLICY,PREVIOUS_POLICY,PATCH_POLICY,REPAIRED_POLICY,FROZEN_POLICY].includes(d.rules))||(d.schema===4&&d.rules==='prototype-0.4')||(d.schema===3&&d.rules==='prototype-0.3')||(d.schema===2&&[LEGACY_POLICY,'prototype-0.2.1'].includes(d.rules))))throw Error('Unsupported workspace version.');replay(d.events);return d.events;}
export const envelope=events=>({format:'nfc-prototype',schema:6,rules:POLICY,events});
export function attachLegacy(log){let events=clone(log),s=replay(events);if(Object.keys(s.areas).length)return events;const bases={0:coreEmpty().branches.trunk};let prior=coreEmpty();for(const e of log){prior=coreReduce(prior,e);bases[prior.trunkVersion]=clone(prior.branches.trunk);}let n=0;const ids=new Set(events.map(e=>e.id));const add=(type,payload)=>{let eventId;do{eventId='migration-'+(++n);}while(ids.has(eventId));const e={id:eventId,seq:events.length+1,at:new Date().toISOString(),type,payload};s=reduce(s,e);events.push(e);};add('area.main',{id:'imported-root',title:'Imported workbench'});add('area.message',{area:'imported-root',id:'import-note',author:'sample',text:'These are the claims and assessments from Workbench 0.1. That version did not record conversations; no historical dialogue has been invented.'});for(const b of Object.values(s.branches).filter(b=>b.id!=='trunk'&&!b.closed)){const base=bases[b.base];if(!base)throw Error('Cannot reconstruct the original branch base.');add('area.attach',{id:'imported-'+b.id,title:b.name,parent:'imported-root',branchId:b.id,forkClaims:base.claims,forkReviews:base.reviews});}return events;}
export function demo(){let events=[],s=empty(),n=0;const add=(type,payload)=>{const e={id:'demo-'+(++n),seq:events.length+1,policy:POLICY,at:new Date(Date.UTC(2026,9,14,15,0,n*30)).toISOString(),type,payload};s=reduce(s,e);events.push(e);};
 add('area.main',{id:'goal',title:'A quieter bench controller'});add('area.message',{area:'goal',id:'m1',author:'sample',text:'Sample scenario: design a motor controller that can run quietly inside a compact enclosure. Keep the power budget explicit and preserve alternative cooling ideas.'});
 add('area.branch',{id:'power',branchId:'power-b',parent:'goal',title:'Power budget'});
 for(const [key,txt,kind,value]of [['supply','Supply supports 10 A continuous','capacity',10],['motor','Motor requires 4 A','load',4],['fan','Cooling fan requires 1 A','load',1]]){add('claim.created',{branch:'power-b',id:key,revision:{id:key+'-r1',text:txt,type:'empirical',contextScope:{kind:'topic',target:'goal'},deps:[],quantity:{kind,value,scope:'Bench controller',resourceId:'sample-bench-supply'}}});add('review.recorded',{branch:'power-b',id:key,revision:key+'-r1',outcome:'pass',source:'Simulated test record',note:'Illustrative data only; not measured hardware.'});}
 add('area.message',{area:'power',id:'m2',author:'sample',text:'The illustrative motor and fan draw 5 A together. The sample supply is rated for 10 A. Record these assumptions so a later rating change is visible.'});add('area.question',{area:'power',id:'q1',text:'What is the motor startup current?'});
 let p=previewMerge(s,'power',['supply','motor','fan']);add('area.merge',{area:'power',selection:p.selected,expected:s.trunkVersion,fingerprint:p.fingerprint,nodeId:'baseline',title:'Baseline: 5 A on a 10 A supply',note:'Accepted the simulated steady-state budget only. Motor startup demand remains an open question.'});
 add('area.branch',{id:'cooling',branchId:'cooling-b',parent:'baseline',title:'Passive cooling alternative'});add('area.message',{area:'cooling',id:'m3',author:'sample',text:'Could a larger heat sink eliminate fan noise? That would change the current budget, but enclosure temperature still needs a test. Do not treat “fanless” as accepted yet.'});add('area.question',{area:'cooling',id:'q2',text:'Does passive cooling hold temperature at sustained load?'});
 add('claim.created',{branch:'cooling-b',id:'passive',revision:{id:'passive-r1',text:'Use passive cooling without a fan',type:'decision',quantity:null,deps:[{claim:'motor',revision:'motor-r1'}]}});
 add('area.branch',{id:'material',branchId:'material-b',parent:'baseline',title:'Printed enclosure deformation'});add('area.message',{area:'material',id:'m4',author:'sample',text:'A separate materials discussion raises a possible enclosure-deformation problem. Temperature, material choice and mounting loads might interact. There are no observations establishing the cause yet.'});add('area.question',{area:'material',id:'q3',text:'Is deformation thermal, mechanical, or a combination?'});
 add('link.created',{id:'thermal-link',from:'cooling',to:'material',kind:'shared-question',reason:'Both areas depend on enclosure temperature. This is a manually authored sample connection, not a measured correlation or AI discovery.'});
 add('area.main',{id:'direction',title:'Keep the design moving'});add('area.message',{area:'direction',id:'m5',author:'sample',text:'Continue the main discussion while cooling and material questions remain open. The accepted budget has not changed merely because an alternative is visible.'});
 add('area.branch',{id:'recheck',branchId:'recheck-b',parent:'baseline',title:'Supply rating recheck'});add('area.message',{area:'recheck',id:'m6',author:'sample',text:'Try the changed-assumption experiment here: reduce the supply rating to 4 A. The 5 A combined demand should then block promotion until the design is reconciled.'});
 add('area.branch',{id:'larger',branchId:'larger-b',parent:'material',title:'Larger enclosure'});add('area.message',{area:'larger',id:'m7',author:'sample',text:'A larger enclosure was considered, then set aside to preserve the compact footprint. The idea remains recoverable.'});add('area.status',{area:'larger',status:'deferred',reason:'Preserve compact footprint while thermal testing remains open.'});return events;
}
