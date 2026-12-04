import {ownEntry} from './record-map.js';
import {current,claimStatus} from './engine.js';
import {scopeOf,applies,scopeLabel} from './context-scope.js';
import {scopeSupportIssue} from './scope-integrity.js';
export const CONTEXT_VERSION='branchframe-context-3';
export const MAX_CONTEXT_CHARS=28000;
export const MAX_EXTRA_AREAS=6;
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const copy=x=>JSON.parse(JSON.stringify(x));
function claimRecord(s,c,reviews={}){const r=current(c),scope=scopeOf(s,c);return {id:c.id,revision:r.id,text:r.text,type:r.type,active:c.active,scope:copy(scope),scopeLabel:scopeLabel(s,scope),dependencies:copy(r.deps),quantity:copy(r.quantity??null),assessment:copy(ownEntry(reviews,r.id)??null)};}
function acceptedFor(s,a){const b=s.branches.trunk;return Object.values(b.claims).filter(c=>c.active&&applies(s,scopeOf(s,c),a)&&claimStatus(b,c.id,new Set(),s.revisionRegistry).kind==='ready'&&!scopeSupportIssue(s,b,c.id));}
function areaRecord(s,a){
 const b=a.kind==='branch'?s.branches[a.branchId]:null;
 return {id:a.id,title:a.title,topic:{id:a.topicId,title:s.topics[a.topicId].title},kind:a.kind,status:a.status,forkVersion:b?b.base:a.snapshot.base,
 messages:a.messages.map(m=>({id:m.id,author:m.author,text:m.text})),
 openQuestions:a.questions.filter(q=>!q.resolved).map(q=>({id:q.id,text:q.text})),
 branchWorkingClaims:b?Object.values(b.claims).filter(c=>applies(s,scopeOf(s,c),a)).map(c=>({...claimRecord(s,c,b.reviews),reviewStatus:claimStatus(b,c.id,new Set(),s.revisionRegistry).kind,scopeIssue:scopeSupportIssue(s,b,c.id)})):[]};
}
export function buildContext(s,areaId,{extraAreas=[],prompt=''}={}){
 if(!own(s.areas,areaId))throw Error('Conversation area not found.');
 if(typeof prompt!=='string'||!prompt.trim()||prompt.length>8000)throw Error('Write a question of at most 8,000 characters.');
 if(!Array.isArray(extraAreas)||extraAreas.length>MAX_EXTRA_AREAS||new Set(extraAreas).size!==extraAreas.length)throw Error('Choose up to six distinct additional areas.');
 for(const id of extraAreas)if(id===areaId||!own(s.areas,id))throw Error('Invalid additional context area.');
 const a=s.areas[areaId],accepted=acceptedFor(s,a),included=new Set(accepted.map(c=>c.id)),warnings=[];
 for(const c of Object.values(s.branches.trunk.claims))if(c.active&&applies(s,scopeOf(s,c),a)&&!included.has(c.id))warnings.push({area:areaId,claim:c.id,reason:'Accepted history has stale, unresolved or insufficiently scoped support/review; excluded from active accepted context.'});
 for(const c of accepted)if(current(c).deps.some(d=>!included.has(d.claim)))warnings.push({area:areaId,claim:c.id,reason:'Supporting evidence is outside this active scope; do not generalize this conclusion.'});
 for(const id of [areaId,...extraAreas]){
  const x=s.areas[id];if(id!==areaId){const extraIncluded=new Set(acceptedFor(s,x).map(c=>c.id));for(const c of Object.values(s.branches.trunk.claims))if(c.active&&applies(s,scopeOf(s,c),x)&&!extraIncluded.has(c.id))warnings.push({area:id,claim:c.id,reason:'Historical accepted record excluded from comparison authority: unresolved review or dependency scope.'});}if(x.summaries.length&&x.summaries.at(-1).lastMessage!==x.messages.at(-1)?.id)warnings.push({area:id,reason:'Recall summary is outdated and is not included.'});
  if(x.kind==='branch')for(const c of Object.values(s.branches[x.branchId].claims).filter(c=>applies(s,scopeOf(s,c),x))){const t=ownEntry(s.branches.trunk.claims,c.id);if(t&&(current(t).id!==current(c).id||t.active!==c.active))warnings.push({area:id,claim:c.id,reason:'Branch working version differs from the current accepted record; reconciliation is required.'});}
 }
 const context={version:CONTEXT_VERSION,
  boundary:{mode:'explicit',activeArea:areaId,activeTopic:a.topicId,acceptedRule:'Only reviewed active claims applicable to this area. Additional-area claims retain their own scope and are comparison material only.',excludedAccepted:Object.values(s.branches.trunk.claims).filter(c=>c.active&&!included.has(c.id)).length,omissions:'Unselected dialogue, summaries, links, other trees and out-of-scope branch claims are not included. Selected dialogue is included verbatim; topic labels do not classify or isolate its meaning. No automatic retrieval or semantic conflict detection.',warnings},
  accepted:{version:s.trunkVersion,claims:accepted.map(c=>claimRecord(s,c,s.branches.trunk.reviews))},
  conversation:areaRecord(s,a),
  additionalAreas:extraAreas.map(id=>({...areaRecord(s,s.areas[id]),inclusionReason:'Explicitly selected for comparison; does not broaden active-task authority.',scopedAcceptedClaims:acceptedFor(s,s.areas[id]).map(c=>claimRecord(s,c,s.branches.trunk.reviews))})),prompt:prompt.trim()};
 if(JSON.stringify(context).length>MAX_CONTEXT_CHARS)throw Error('Selected context exceeds the prototype limit. Select fewer areas or continue in a smaller area within this tree. Nothing was silently truncated.');
 return context;
}
export function contextCounts(c){return {areas:1+c.additionalAreas.length,messages:c.conversation.messages.length+c.additionalAreas.reduce((n,a)=>n+a.messages.length,0),accepted:c.accepted.claims.length,characters:JSON.stringify(c).length};}
