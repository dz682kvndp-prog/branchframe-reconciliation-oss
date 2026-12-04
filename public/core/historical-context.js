// Replay-only evaluators. Frozen modules never import current eligibility logic.
// These views are ephemeral: never serialized, promoted, or used for new requests.
import {buildContext as context03} from './history/03/legacy-context.js';
import {buildContext as context04} from './history/04/legacy-context-04.js';
import {buildContext as context041} from './history/041/ai-context.js';
import {buildContext as context042} from './history/042/ai-context.js';
import {buildContext as context043} from './history/043/ai-context.js';
import {scopeOf as scope04} from './history/04/context-scope.js';
import {scopeOf as scope041} from './history/041/context-scope.js';
import {scopeOf as scope042} from './history/042/context-scope.js';
import {scopeOf as scope043} from './history/043/context-scope.js';
import {ambiguitySources as ambiguity042} from './history/042/scope-integrity.js';
import {ambiguitySources as ambiguity043,ownEntry} from './history/043/scope-integrity.js';
const copy=x=>JSON.parse(JSON.stringify(x));
const current=c=>c.revisions.at(-1);
const pre041=new Set(['prototype-0.1','prototype-0.2','prototype-0.2.1','prototype-0.3','prototype-0.4']);
const profiles={
 'prototype-0.4':{build:context04,scope:scope04},
 'prototype-0.4.1':{build:context041,scope:scope041},
 'prototype-0.4.2':{build:context042,scope:scope042,ambiguity:ambiguity042,inheritedException:true},
 // 0.4.4 used byte-identical context/engine/scope dependencies to 0.4.3.
 'prototype-0.4.4':{build:context043,scope:scope043,ambiguity:ambiguity043,inheritedException:false},
 'prototype-0.4.3':{build:context043,scope:scope043,ambiguity:ambiguity043,inheritedException:false}
};
export function historicalViews(events){
 const views=new Map();
 for(const e of events)if(e.type==='area.ai.requested'&&Object.hasOwn(profiles,e.policy)&&!views.has(e.policy))views.set(e.policy,{claimOrigins:{},scopeExceptions:{},scopeAmbiguities:{},failure:null});
 return views;
}
export function historicalContext(views,state,event){
 const {policy,payload:p}=event,options={extraAreas:p.extraAreas,prompt:p.prompt};
 if(policy==null||(pre041.has(policy)&&policy!=='prototype-0.4'))return context03(state,p.area,options);
 const profile=Object.hasOwn(profiles,policy)?profiles[policy]:null;
 if(!profile)return undefined; // Current policy is validated by the current builder.
 const view=views.get(policy);
 if(!view||view.failure)throw Error('Historical policy metadata could not be reconstructed: '+(view?.failure||policy));
 return profile.build({...state,...view},p.area,options);
}
// Project each policy-era metadata algorithm over validated historical transitions.
// Branches, revision bytes and snapshots come from the common event replay; each
// view owns its origins/exceptions/ambiguities. A later fix cannot replace them.
export function advanceHistoricalViews(views,before,after,e){
 for(const [policy,view] of views){
  if(view.failure)continue;
  const profile=profiles[policy],p=e.payload;
  try{
   const prior={...before,...view};
   if(e.type==='claim.created'){
    const owner=Object.values(before.areas).find(a=>a.branchId===p.branch);
    if(owner)view.claimOrigins[p.revision.id]=owner.id;
   }
   if(e.type==='area.reconcile'&&p.choice==='keep-branch'){
    const branch=before.areas[p.area].branchId,incoming=before.branches[branch].claims[p.claim];
    const scope=profile.scope(prior,incoming),nextClaim=after.branches[branch].claims[p.claim];
    if((e.policy==null||pre041.has(e.policy))&&!current(incoming).contextScope){
     const target=profile.scope({...after,...view},nextClaim);
     if(JSON.stringify(scope)!==JSON.stringify(target))view.scopeExceptions[p.revisionId]={from:copy(scope),to:copy(target)};
    }
    if(profile.ambiguity){
     const sources=profile.ambiguity(prior,incoming);
     // 0.4.2's inherited-property behavior is intentionally retained ONLY here.
     const marker=profile.inheritedException?view.scopeExceptions[p.revisionId]:ownEntry(view.scopeExceptions,p.revisionId);
     if(marker)sources.push(p.revisionId);
     if(sources.length)view.scopeAmbiguities[p.revisionId]=[...new Set(sources)];
    }
   }else if(e.type==='claim.revised'&&!p.revision.contextScope&&profile.ambiguity){
    const sources=profile.ambiguity(prior,before.branches[p.branch].claims[p.id]);
    if(sources.length)view.scopeAmbiguities[p.revision.id]=sources;
   }
  }catch(error){
   // A policy that could not evaluate this prefix cannot validate its requests.
   // It must not block unrelated policies or the corrected current projection.
   view.failure=String(error.message||error);
  }
 }
}
