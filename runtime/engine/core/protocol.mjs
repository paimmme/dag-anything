export class DagError extends Error {
  constructor(code,path,message) {
    super(message);
    this.code=code;
    this.path=path||'/';
  }
}

export function requireThat(ok,code,path,message) {
  if (!ok) throw new DagError(code,path,message);
}

export function parseJSON(raw) {
  let value;
  try { value=JSON.parse(raw); }
  catch (err) { throw new DagError('invalid_json','/',err.message); }
  // JSON.parse silently keeps the last duplicate. Scan only keys after syntax validation.
  const stack=[];
  for (const [token] of raw.matchAll(/"(?:\\.|[^"\\])*"\s*:?|[{}]/g)) {
    if (token==='{') stack.push(new Set());
    else if (token==='}') stack.pop();
    else if (token.endsWith(':')) {
      const key=JSON.parse(token.slice(0,-1));
      requireThat(!stack.at(-1).has(key),'duplicate_key','/',key);
      stack.at(-1).add(key);
    }
  }
  return value;
}

const positive=['supports','requires','defines','assumes','uses','reports','computes','prerequisite'];
const side=['contradicts','qualifies','feedback','context','quotes'];
const kinds=['claim','step','definition','formula','observation','evidence','given','assumption','gap'];

function shape(value,path,required,optional=[]) {
  requireThat(value!==null && typeof value==='object' && !Array.isArray(value),
    'object',path,'Expected an object');
  for (const k of required) requireThat(Object.hasOwn(value,k),'missing_key',path+'/'+k,'Required');
  for (const k of Object.keys(value)) requireThat(required.includes(k)||optional.includes(k),
    'unknown_key',path+'/'+k,'Unexpected key');
}
function list(value,path,min=0) {
  requireThat(Array.isArray(value)&&value.length>=min,'array',path,'Expected array with at least '+min+' items');
  return value;
}
function string(value,path) {
  requireThat(typeof value==='string'&&value.trim().length>0&&value.isWellFormed(),
    'text',path,'Expected nonempty well-formed text');
}
function one(value,options,path) {
  requireThat(options.includes(value),'enum',path,'Expected '+options.join(' | '));
}
function unique(id,seen,path) {
  requireThat(typeof id==='string'&&/^[a-zA-Z][a-zA-Z0-9_.-]{0,95}$/.test(id),
    'id',path,'Invalid identifier');
  requireThat(!seen.has(id),'duplicate_id',path,id);
  seen.add(id);
}
function reference(id,ids,path) {
  requireThat(ids.has(id),'unknown_ref',path,'Unknown reference '+String(id));
}
async function digest(text) {
  const bytes=await globalThis.crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));
  return Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('');
}
async function checkedSources(sources,pinned) {
  const seen=new Set();
  return Promise.all(list(sources,'/sources',1).map(async (source,i)=>{
    const path='/sources/'+i;
    shape(source,path,['id','title','role','text',...(pinned?['sha256']:[])]);
    const {id,title,role,text}=source;
    unique(id,seen,path+'/id');
    string(title,path+'/title');
    one(role,['answer','source','generated'],path+'/role');
    string(text,path+'/text');
    const sha256=await digest(text);
    if (pinned) requireThat(sha256===source.sha256,'hash_mismatch',path+'/sha256','Source has changed: '+id);
    return {id,title,role,text,sha256};
  }));
}
function bundleHash(sources) {
  return digest(JSON.stringify(sources.map(s=>[s.id,s.title,s.role,s.sha256])));
}
export async function pack(input) {
  const sources=await checkedSources(input,false);
  return {version:'dag-sources/1',bundleId:await bundleHash(sources),sources};
}
export async function checkBundle(bundle) {
  shape(bundle,'',['version','bundleId','sources']);
  one(bundle.version,['dag-sources/1'],'/version');
  const sources=await checkedSources(bundle.sources,true);
  requireThat(bundle.bundleId===await bundleHash(sources),'bundle_mismatch','/bundleId','Repack the original sources');
  return sources;
}
function anchor(a,path,sources,resolve) {
  shape(a,path,['source','quote'],['start','end']);
  reference(a.source,sources,path+'/source');
  const text=sources.get(a.source).text;
  const {source,quote}=a;
  string(quote,path+'/quote');
  let {start,end}=a;
  if (resolve && !('start' in a) && !('end' in a)) {
    start=text.indexOf(quote);
    requireThat(start!==-1,'quote_absent',path,'Quote not found in '+source);
    requireThat(text.indexOf(quote,start+1)===-1,'quote_ambiguous',path,'Supply exact start and end');
    end=start+quote.length;
  }
  requireThat(Number.isSafeInteger(start)&&Number.isSafeInteger(end)&&start>=0&&end>start&&end<=text.length,
    'span',path,'Expected UTF-16 start and end within source');
  requireThat(text.slice(start,end)===quote,'quote_mismatch',path,'Quote and source span differ');
  return {source,quote,start,end};
}
function expression(e,path,ids,depth=0) {
  requireThat(depth<=64,'nesting',path,'At most 64 nested groups');
  if (e && typeof e==='object' && ('all' in e || 'any' in e)) {
    const op='all' in e?'all':'any';
    shape(e,path,[op]);
    return {[op]:list(e[op],path+'/'+op,2).map((v,i)=>expression(v,path+'/'+op+'/'+i,ids,depth+1))};
  }
  shape(e,path,['ref','rel'],['why']);
  reference(e.ref,ids,path+'/ref');
  one(e.rel,positive,path+'/rel');
  if ('why' in e) string(e.why,path+'/why');
  return {...e};
}
function document(body,sources,resolve) {
  const sourceMap=new Map(sources.map(s=>[s.id,s]));
  string(body.title,'/title');
  shape(body.origin,'/origin',['method','name']);
  one(body.origin.method,['fixture','manual','rules','codex','model','adapter'],'/origin/method');
  string(body.origin.name,'/origin/name');
  const ids=new Set(), targets=new Set();
  list(body.nodes,'/nodes',1).forEach((n,i)=>{
    const path='/nodes/'+i;
    shape(n,path,['id','kind','text'],['needs','anchors','note']);
    unique(n.id,ids,path+'/id');
    string(n.text,path+'/text');
    one(n.kind,kinds,path+'/kind');
    if ('note' in n) string(n.note,path+'/note');
  });
  list(body.targets,'/targets',1).forEach((id,i)=>{
    reference(id,ids,'/targets/'+i);
    unique(id,targets,'/targets/'+i);
  });
  const nodes=body.nodes.map((n,i)=>{
    const path='/nodes/'+i;
    const anchors='anchors' in n?list(n.anchors,path+'/anchors').map((a,j)=>anchor(a,path+'/anchors/'+j,sourceMap,resolve)):[];
    const node={...n,anchors};
    if ('needs' in n) {
      requireThat(!['gap','assumption'].includes(n.kind),'terminal',path+'/needs','Terminal kind cannot have needs');
      node.needs=expression(n.needs,path+'/needs',ids);
    }
    return node;
  });
  const links=list(body.links,'/links').map((link,i)=>{
    const path='/links/'+i;
    shape(link,path,['from','to','rel'],['note']);
    reference(link.from,ids,path+'/from');
    reference(link.to,ids,path+'/to');
    one(link.rel,side,path+'/rel');
    if ('note' in link) string(link.note,path+'/note');
    return {...link};
  });
  return {version:'dag-anything/1',title:body.title,origin:{...body.origin},sources,targets:[...targets],nodes,links};
}
const common=['version','title','origin','targets','nodes','links'];
export async function bind(bundle,plan) {
  const sources=await checkBundle(bundle);
  shape(plan,'',[...common,'bundleId']);
  one(plan.version,['dag-plan/1'],'/version');
  requireThat(plan.bundleId===bundle.bundleId,'bundle_mismatch','/bundleId','Plan and sources differ');
  return document(plan,sources,true);
}
export async function validate(input) {
  shape(input,'',[...common,'sources']);
  one(input.version,['dag-anything/1'],'/version');
  return document(input,await checkedSources(input.sources,true),false);
}
