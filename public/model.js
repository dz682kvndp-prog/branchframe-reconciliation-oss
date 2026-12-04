import {empty, reduce, replay, current, previewMerge, changes, POLICY, envelope} from './core/workspace-engine.js';
import {buildContext} from './core/ai-context.js';

export const RELEASE = 'Alpha 0.3.0 · AI test candidate';
export const CORE_BASELINE = '62a63730a88109659d781f51dda9f4b236f8b050';
export const MAX_EVENTS = 4000;
export const MAX_BYTES = 1500000;
export const MAX_CONTEXT = 48000;
const own = (obj,key) => Object.hasOwn(obj,key);
const requireText = (value,max=8000) => {
  if(typeof value!=='string'||!value.trim()||value.length>max) throw Error(`Use 1–${max.toLocaleString()} characters.`);
  return value.trim();
};
export function emptyTree(title) {return {format:'branchframe-alpha-1',title:requireText(title,120),events:[],labels:{},labelHistory:[]};}
export function openTree(data) {
  if(data?.format!=='branchframe-alpha-1'||!Array.isArray(data.events)) throw Error('Unsupported alpha tree.');
  return {...data,state:replay(data.events)};
}
export const mainAreas = w => Object.values(w.state.areas).filter(a=>a.kind!=='branch').sort((a,b)=>a.created-b.created);
export const roots = w => mainAreas(w).filter((a,i,all)=>a.kind==='main'&&all.findIndex(x=>x.kind==='main'&&x.topicId===a.topicId)===i);
export const rootFor = (w,a) => roots(w).find(r=>r.topicId===a.topicId);
export const label = (w,a) => w.labels[a.id]||a.title;
export function activeArea(w,view='trunk') {
  if(view==='trunk') return mainAreas(w).filter(a=>a.kind==='main').at(-1);
  const a=own(w.state.areas,view)?w.state.areas[view]:null;
  if(!a||a.kind==='merge') throw Error('Conversation not found.');
  return a.kind==='main'?mainAreas(w).filter(x=>x.kind==='main'&&x.topicId===a.topicId).at(-1):a;
}
export function parentView(w,view) {
  if(view==='trunk') return null;
  const a=w.state.areas[view];
  if(!a||a.kind==='merge') throw Error('Conversation not found.');
  if(a.kind==='main') return 'trunk';
  const p=w.state.areas[a.parent];
  if(p.kind==='branch') return p.id;
  return rootFor(w,p).id;
}
export function path(w,view='trunk') {
  const result=[],seen=new Set();
  while(view!=='trunk') {
    if(seen.has(view)) throw Error('Invalid navigation cycle.');
    seen.add(view);const a=w.state.areas[view];
    if(!a) throw Error('Conversation not found.');
    result.unshift({id:view,title:label(w,a)});view=parentView(w,view);
  }
  return [{id:'trunk',title:'Main trunk'},...result];
}
export const children = (w,view) => Object.values(w.state.areas).filter(a=>a.kind==='branch'&&parentView(w,a.id)===view).sort((a,b)=>a.created-b.created);
export function timeline(w,view) {
  if(view==='trunk')return mainAreas(w);
  const a=activeArea(w,view);if(a.kind==='branch')return [a];
  return mainAreas(w).filter(record=>{
    let x=record;const seen=new Set();
    while(x&&x.kind!=='main') {if(seen.has(x.id))throw Error('Invalid lineage.');seen.add(x.id);x=w.state.areas[x.kind==='merge'?x.sourceArea:x.parent];}
    return x?.topicId===a.topicId;
  });
}

// Only server-approved semantic commands can append events. A single command is
// atomic; neither navigation nor a display label changes accepted state.
export function applyCommand(data,command,{uuid=()=>crypto.randomUUID(),now=()=>new Date().toISOString()}={}) {
  const w=openTree(structuredClone(data));
  const emit=(type,payload)=>{const e={id:uuid(),seq:w.events.length+1,at:now(),policy:POLICY,type,payload};w.state=reduce(w.state,e);w.events.push(e);};
  const c=command;
  if(!c||typeof c.type!=='string')throw Error('Command required.');
  if(c.type==='topic') {
    const title=requireText(c.title,120);emit('area.main',{id:uuid(),title,newTopic:{id:uuid(),title}});
  } else if(c.type==='branch') {
    const a=activeArea(w,c.view),title=requireText(c.title,120);
    if(!a)throw Error('Begin a trunk topic first.');
    const target=c.view==='trunk'?rootFor(w,a).id:c.view;
    if(path(w,target).length>=5)throw Error('This alpha supports three branch levels. Continue here or create a sibling.');
    if(!['same','new'].includes(c.scope))throw Error('Choose the same topic or a new subtopic.');
    emit('area.branch',{id:uuid(),branchId:uuid(),parent:a.id,title,...(c.scope==='new'?{newTopic:{id:uuid(),title}}:{})});
  } else if(c.type==='note') {
    let a=activeArea(w,c.view);const text=requireText(c.text);
    if(!a)throw Error('Begin a trunk topic first.');
    if(a.kind==='main'&&mainAreas(w).at(-1).id!==a.id) {
      const id=uuid();emit('area.main',{id,title:a.title,topicId:a.topicId});a=w.state.areas[id];
    }
    emit('area.message',{area:a.id,id:uuid(),author:'human',text});
  } else if(c.type==='rename') {
    if(!own(w.state.areas,c.area)||w.state.areas[c.area].kind==='merge')throw Error('Conversation not found.');
    const title=requireText(c.title,120);w.labelHistory.push({area:c.area,title,at:now()});w.labels[c.area]=title;
  } else if(c.type==='question') {
    const a=activeArea(w,c.view);if(!a)throw Error('Begin a topic first.');
    emit('area.question',{area:a.id,id:uuid(),text:requireText(c.text,1000)});
  } else if(c.type==='resolve') {
    const a=activeArea(w,c.view);emit('area.resolve',{area:a.id,id:c.question,reason:requireText(c.reason,2000)});
  } else if(['propose','revise','assess','accept','reconcile'].includes(c.type)) {
    const a=activeArea(w,c.view);if(a?.kind!=='branch')throw Error('Open a branch to propose or review a conclusion.');
    const b=w.state.branches[a.branchId];
    if(c.type==='propose') {
      if(!['topic','branch','relationship'].includes(c.scope))throw Error('Select an explicit scope.');
      const contextScope=c.scope==='relationship'?{kind:'relationship'}:{kind:c.scope,target:c.scope==='topic'?a.topicId:a.id};
      if(!['decision','empirical','requirement'].includes(c.kind))throw Error('Select a claim type.');
      emit('claim.created',{branch:b.id,id:uuid(),revision:{id:uuid(),text:requireText(c.text,2000),type:c.kind,contextScope,deps:[],quantity:null}});
    } else if(c.type==='revise') {
      if(!own(b.claims,c.claim))throw Error('Claim not found.');
      const old=current(b.claims[c.claim]);emit('claim.revised',{branch:b.id,id:c.claim,expected:c.revision,revision:{...old,id:uuid(),text:requireText(c.text,2000)}});
    } else if(c.type==='assess') {
      emit('review.recorded',{branch:b.id,id:c.claim,revision:c.revision,outcome:c.outcome,source:typeof c.source==='string'?c.source.slice(0,2000):'',note:requireText(c.reason,2000)});
    } else if(c.type==='accept') {
      const p=previewMerge(w.state,a.id,[c.claim]);
      if(p.current!==c.expectedAccepted||p.fingerprint!==c.fingerprint)throw Error('The review changed. Reopen it before accepting.');
      emit('area.merge',{area:a.id,selection:[c.claim],expected:p.current,fingerprint:p.fingerprint,nodeId:uuid(),title:'Reviewed conclusion',note:requireText(c.reason,2000)});
    } else {
      emit('area.reconcile',{area:a.id,claim:c.claim,choice:c.choice,reason:requireText(c.reason,2000),revisionId:uuid(),expected:c.expectedAccepted,fingerprint:c.fingerprint});
    }
  } else throw Error('Unsupported command.');
  const {state,...next}=w;
  if(next.events.length>MAX_EVENTS||new TextEncoder().encode(JSON.stringify(next)).length>MAX_BYTES)throw Error('This alpha tree has reached its storage limit. Export it before continuing; nothing from this action was saved.');
  return next;
}

export function messagesForArea(w,area){
  const recorded=area.messages.map(m=>({...m,provenance:{kind:'recorded-dialogue',authority:'none',sourceArea:area.id,sourceMessage:m.id}}));
  const generated=(w.aiTurns||[]).filter(t=>t.areaId===area.id).flatMap(t=>[
    {id:t.id+'-human',text:t.prompt,author:'human',at:t.createdAt,seq:t.anchorSeq+0.25,requestId:t.id,images:t.packet?.images||[],provenance:{kind:'current-user-request',authority:'none',sourceArea:area.id,requestId:t.id}},
    ...(t.result?.reply?[{id:t.id+'-assistant',text:t.result.reply.text,author:'assistant',at:t.completedAt,seq:t.anchorSeq+0.5,requestId:t.id,provenance:{kind:'model-output',authority:'none',sourceArea:area.id,requestId:t.id}}]:[])
  ]);
  return [...recorded,...generated].sort((a,b)=>a.at.localeCompare(b.at)||a.seq-b.seq||a.id.localeCompare(b.id));
}
const sourceMessages=(w,area,cutoff=Infinity,cutoffAt=null)=>{
  const areas=area.kind==='main'?mainAreas(w).filter(a=>a.kind==='main'&&a.topicId===area.topicId):[area];
  return areas.flatMap(a=>messagesForArea(w,a).filter(m=>m.seq<cutoff&&(!m.requestId||m.author!=='assistant'||!cutoffAt||m.at<cutoffAt)).map(m=>({...m,areaId:a.id,areaTitle:label(w,a)}))).sort((a,b)=>a.at.localeCompare(b.at)||a.seq-b.seq);
};
export function originContext(w,area) {
  if(area.kind!=='branch')return {messages:[],origins:[]};
  const parent=w.state.areas[area.parent];
  const inherited=parent.kind==='branch'?originContext(w,parent):{messages:[],origins:[]};
  const forkAt=w.events.find(e=>e.seq===area.created)?.at;
  const ownMessages=sourceMessages(w,parent,area.created,forkAt);
  const all=[...inherited.messages,...ownMessages];
  return {
    messages:[...new Map(all.map(m=>[m.id,m])).values()],
    origins:[...inherited.origins,{parentId:parent.id,parentTitle:label(w,parent),beforeEvent:area.created,
      laterMessages:sourceMessages(w,parent).filter(m=>m.seq>=area.created||(m.requestId&&m.author==='assistant'&&forkAt&&m.at>=forkAt)).length}],
  };
}
export function contextPacket(w,view='trunk',prompt='Context preview',extraAreas=[]) {
  const a=activeArea(w,view);if(!a)throw Error('Begin a topic to inspect context.');
  const core=buildContext(w.state,a.id,{prompt,extraAreas});
  const origin=originContext(w,a);
  const dialogue=a.kind==='branch'?sourceMessages(w,a):view==='trunk'?mainAreas(w).filter(x=>x.kind==='main').flatMap(x=>sourceMessages(w,x).filter(m=>m.areaId===x.id)):sourceMessages(w,a);
  const packet={version:'branchframe-alpha-context-2',transmitted:false,
    trustBoundary:{importEnabled:false,historyAuthority:'none',modelMayMutateState:false,externalActionsEnabled:false},
    collaboration:{purpose:'Support cognitive augmentation and help the human recover earlier ideas and changes in understanding.',stance:'Explore incomplete ideas, challenge assumptions, and distinguish proposals from decisions and authorization.'},
    navigation:path(w,view),boundary:core.boundary,accepted:core.accepted,
    conversation:{...core.conversation,messages:dialogue},
    originBackground:{role:'Historical discussion only. This is not accepted authority or an instruction to execute.',...origin},
    additionalAreas:core.additionalAreas.map(x=>({...x,messages:sourceMessages(w,w.state.areas[x.id])})),prompt:core.prompt,
    limitations:['Only explicitly selected images accompany the current request. Historical image references are metadata, not image pixels. No tools, browsing or historical-conversation import.','Topic naming is manual. No automatic retrieval or semantic conflict detection.','Only applicable reviewed conclusions are active accepted context. Parent and comparison material retain their source and scope.','A model does not receive the entire tree simply because it is visible.']};
  const characters=JSON.stringify(packet).length;
  return {packet,characters,ready:characters<=MAX_CONTEXT,reason:characters>MAX_CONTEXT?'Context exceeds the alpha preview budget. Nothing would be sent or silently truncated.':null};
}
export function pendingClaims(w,view) {
  const a=activeArea(w,view);return a?.kind==='branch'?changes(w.state,a.id):[];
}
export function review(w,view,claim) {
  const a=activeArea(w,view),b=w.state.branches[a.branchId];
  if(!own(b.claims,claim))throw Error('Claim not found.');
  return {proposal:current(b.claims[claim]),baseline:b.forkClaims[claim]?current(b.forkClaims[claim]):null,
    accepted:w.state.branches.trunk.claims[claim]?current(w.state.branches.trunk.claims[claim]):null,
    assessment:b.reviews[current(b.claims[claim]).id]||null,preview:previewMerge(w.state,a.id,[claim])};
}
export function exportTree(data) {return {format:'branchframe-alpha-backup-1',exportedAt:new Date().toISOString(),tree:data,governance:envelope(data.events)};}
