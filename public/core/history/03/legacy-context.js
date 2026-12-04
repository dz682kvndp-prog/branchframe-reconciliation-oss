import {current} from './engine.js';

export const CONTEXT_VERSION = 'branchframe-context-1';
export const MAX_CONTEXT_CHARS = 28000;
export const MAX_EXTRA_AREAS = 6;
const own = (o,k) => Object.prototype.hasOwnProperty.call(o,k);
const copy = x => JSON.parse(JSON.stringify(x));

function claimRecord(c,reviews={}) {
  const r=current(c);
  return {id:c.id,revision:r.id,text:r.text,type:r.type,active:c.active,dependencies:copy(r.deps),quantity:copy(r.quantity),assessment:copy(reviews[r.id]??null)};
}
function areaRecord(state,a) {
  return {
    id:a.id,title:a.title,kind:a.kind,status:a.status,
    forkVersion:a.kind==='branch'?state.branches[a.branchId].base:a.snapshot.base,
    messages:a.messages.map(m=>({id:m.id,author:m.author,text:m.text})),
    openQuestions:a.questions.filter(q=>!q.resolved).map(q=>({id:q.id,text:q.text})),
    // A nested fork may contain unaccepted parent proposals. Never label these accepted.
    branchWorkingClaims:a.kind==='branch'?Object.values(state.branches[a.branchId].claims).map(c=>claimRecord(c,state.branches[a.branchId].reviews)):[],
  };
}
export function buildContext(state,areaId,{extraAreas=[],prompt=''}={}) {
  if(!own(state.areas,areaId))throw Error('Conversation area not found.');
  if(typeof prompt!=='string'||!prompt.trim()||prompt.length>8000)throw Error('Write a question of at most 8,000 characters.');
  if(!Array.isArray(extraAreas)||extraAreas.length>MAX_EXTRA_AREAS||new Set(extraAreas).size!==extraAreas.length)throw Error('Choose up to six distinct additional areas.');
  for(const id of extraAreas)if(id===areaId||!own(state.areas,id))throw Error('Invalid additional context area.');
  const context={
    version:CONTEXT_VERSION,
    accepted:{version:state.trunkVersion,claims:Object.values(state.branches.trunk.claims).filter(c=>c.active).map(c=>claimRecord(c,state.branches.trunk.reviews))},
    conversation:areaRecord(state,state.areas[areaId]),
    additionalAreas:extraAreas.map(id=>areaRecord(state,state.areas[id])),
    prompt:prompt.trim(),
  };
  if(JSON.stringify(context).length>MAX_CONTEXT_CHARS)throw Error('Selected context exceeds the prototype limit. Open a smaller area or select fewer additional areas. Nothing was silently omitted.');
  return context;
}
export function contextCounts(context) {
  return {areas:1+context.additionalAreas.length,messages:context.conversation.messages.length+context.additionalAreas.reduce((n,a)=>n+a.messages.length,0),accepted:context.accepted.claims.length,characters:JSON.stringify(context).length};
}
