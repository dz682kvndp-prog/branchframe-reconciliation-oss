import {current} from './engine.js';
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o||{},k);
export function validateScope(s,scope){
 if(!scope||!['relationship','topic','branch'].includes(scope.kind))throw Error('Choose a relationship, topic or branch context scope.');
 if(scope.kind==='relationship'){if(scope.target!=null)throw Error('Relationship scope has no target.');}
 else if(scope.kind==='topic'?!own(s.topics,scope.target):!own(s.areas,scope.target)||s.areas[scope.target].kind!=='branch')throw Error('Context scope target does not exist.');
}
export function scopeOf(s,c){
 const r=current(c);if(r.contextScope)return r.contextScope;
 const origin=own(s.claimOrigins,c.revisions[0].id)?s.claimOrigins[c.revisions[0].id]:undefined;
 // Legacy absence is never interpreted as relationship-wide permission.
 return origin&&s.areas[origin]?{kind:'branch',target:origin}:{kind:'unscoped'};
}
function descendant(s,id,ancestor){const seen=new Set();while(id&&!seen.has(id)){if(id===ancestor)return true;seen.add(id);id=s.areas[id]?.parent;}return false;}
export function applies(s,scope,a){
 return scope.kind==='relationship'||scope.kind==='topic'&&scope.target===a.topicId||scope.kind==='branch'&&s.areas[scope.target]?.topicId===a.topicId&&descendant(s,a.id,scope.target);
}
export function covers(s,support,consumer){
 if(support.kind==='relationship')return true;
 if(consumer.kind==='relationship'||support.kind==='unscoped'||consumer.kind==='unscoped')return false;
 if(support.kind==='topic')return consumer.kind==='topic'?support.target===consumer.target:s.areas[consumer.target]?.topicId===support.target;
 return consumer.kind==='branch'&&s.areas[consumer.target]?.topicId===s.areas[support.target]?.topicId&&descendant(s,consumer.target,support.target);
}
export function scopeLabel(s,scope){return scope.kind==='relationship'?'Relationship · all topics':scope.kind==='topic'?'Topic · '+(s.topics?.[scope.target]?.title||scope.target):scope.kind==='branch'?'Branch · '+(s.areas[scope.target]?.title||scope.target):'Legacy scope unknown · excluded from automatic context';}
