import {current} from './engine.js';
import {decimalBudget} from './decimal-budget.js';
import {scopeOf,covers} from './context-scope.js';
import {scopeOriginIssue} from './scope-integrity.js';

export const validResourceId=id=>typeof id==='string'&&/^[a-z0-9][a-z0-9._-]{0,79}$/.test(id);
export function validateResourceQuantity(q){
  if(q&&q.resourceId!==undefined&&!validResourceId(q.resourceId))throw Error('Resource ID must use 1–80 lowercase letters, digits, dots, underscores or hyphens, starting with a letter or digit.');
}

// Only the candidate accepted state is counted. Unmerged alternatives do not
// consume capacity, and inherited copies of the same claim are counted once.
// Identity is explicit and independent of conversation scope and display labels.
export function resourceBudgets(state,active){
  const groups=new Map(),issues=[];
  for(const c of active){
    const q=current(c).quantity;if(!q)continue;
    if(!validResourceId(q.resourceId)){
      issues.push({claim:c.id,message:`${current(c).text}: assign a shared resource ID, then revise and assess this numeric claim before accepting work. Old circuit labels do not establish resource identity.`});continue;
    }
    if(!groups.has(q.resourceId))groups.set(q.resourceId,{loads:[],capacities:[]});
    groups.get(q.resourceId)[q.kind==='load'?'loads':'capacities'].push({claim:c,value:q.value});
  }
  const budgets=[];
  for(const [resourceId,g] of groups){
    const budget=decimalBudget(g.loads.map(x=>x.value),g.capacities.map(x=>x.value));
    const uncovered=g.loads.filter(load=>!g.capacities.some(cap=>!scopeOriginIssue(state,cap.claim)&&covers(state,scopeOf(state,cap.claim),scopeOf(state,load.claim))));
    for(const load of uncovered)issues.push({claim:load.claim.id,message:`Resource ${resourceId}: no capacity claim covers the applicability of “${current(load.claim).text}”. Explicitly revise and assess the capacity scope or the load scope.`});
    if(!budget.ok)issues.push({message:budget.limit===null?`Resource ${resourceId}: no capacity claim is represented.`:`Resource ${resourceId}: combined demand ${budget.demandText} A exceeds the ${budget.limitText} A limit.`});
    budgets.push({scope:resourceId,resourceId,...budget,ok:budget.ok&&!uncovered.length,loads:g.loads.map(x=>x.claim.id),capacities:g.capacities.map(x=>x.claim.id)});
  }
  return {issues,budgets};
}
