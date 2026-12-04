import {current} from './engine.js';
import {scopeOf,covers} from './context-scope.js';

export const ownEntry=(map,key)=>map&&Object.hasOwn(map,key)?map[key]:undefined;

export function ambiguitySources(state,claim){
 const revision=current(claim);
 // Explicit scope supplied by an old automatic reconciliation is still tainted.
 const carried=ownEntry(state.scopeAmbiguities,revision.id)??[];
 if(revision.contextScope)return [...carried];
 return [...new Set([...carried,...claim.revisions.flatMap(r=>[
  ...(ownEntry(state.scopeExceptions,r.id)?[r.id]:[]),
  ...(ownEntry(state.scopeAmbiguities,r.id)??[])
 ])])];
}

export function scopeOriginIssue(state,claim){
  if(ambiguitySources(state,claim).length)return 'Historical reconciliation changed implicit applicability. Explicitly revise scope and reassess.';
  if(scopeOf(state,claim).kind==='unscoped')return 'Claim scope is unknown. Explicitly revise its applicability and reassess.';
  return null;
}

// Applicability belongs to the complete dependency chain, not just its leaf.
// Historical workflow acceptance is retained separately from current eligibility.
export function scopeSupportIssue(state,branch,id,seen=new Set()){
  const claim=branch.claims[id];
  if(!claim?.active)return 'Supporting claim is missing or withdrawn.';
  if(seen.has(id))return 'Circular support dependency.';
  const scope=scopeOf(state,claim);
  const originIssue=scopeOriginIssue(state,claim);if(originIssue)return originIssue;
  const next=new Set(seen);next.add(id);
  for(const dependency of current(claim).deps){
    const support=branch.claims[dependency.claim];
    if(!support?.active||current(support).id!==dependency.revision)return 'A supporting claim changed or was withdrawn.';
    const supportScope=scopeOf(state,support);
    if(supportScope.kind==='unscoped'||!covers(state,supportScope,scope))return 'Supporting claim scope is narrower or unrelated. Narrow this contribution or explicitly revise and assess its support.';
    const issue=scopeSupportIssue(state,branch,dependency.claim,next);
    if(issue)return issue;
  }
  return null;
}
