// Checks data against the JSON Schemas in this folder. lab/switchlab/contracts.py does the same in Python.
// Server and tools only: the browser gets nothing from this folder.
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
export const names=['recipe','stimulus','viewer-result','study','response','attention','pair','pair-view','choice','pair-study'];
const read=file=>JSON.parse(readFileSync(new URL(file,import.meta.url),'utf8'));
export const schemas=Object.fromEntries(names.map(n=>[n+'.schema.json',read(n+'.schema.json')]));

const kind=v=>v===null?'null':Array.isArray(v)?'array':typeof v;
const is=(v,type)=>type==='integer'?Number.isInteger(v):kind(v)===type;
const same=(a,b)=>canonical(a)===canonical(b);
// ponytail: only the keywords our schemas use. An unknown one throws, so a schema can never be half checked.
const rules={
 $schema(){},$id(){},title(){},description(){},then(){},else(){},
 $ref:(s,v,at,out)=>visit(schemas[s.$ref],v,at,out),
 type:(s,v,at,out)=>[s.type].flat().some(t=>is(v,t))||out.push(at+' must be '+[s.type].flat().join(' or ')),
 const:(s,v,at,out)=>same(v,s.const)||out.push(at+' must be '+JSON.stringify(s.const)),
 enum:(s,v,at,out)=>s.enum.some(x=>same(v,x))||out.push(at+' must be one of '+s.enum.join(', ')),
 minimum:(s,v,at,out)=>typeof v==='number'&&v<s.minimum&&out.push(at+' is below '+s.minimum),
 maximum:(s,v,at,out)=>typeof v==='number'&&v>s.maximum&&out.push(at+' is above '+s.maximum),
 minLength:(s,v,at,out)=>typeof v==='string'&&[...v].length<s.minLength&&out.push(at+' is too short'),
 maxLength:(s,v,at,out)=>typeof v==='string'&&[...v].length>s.maxLength&&out.push(at+' is too long'),
 pattern:(s,v,at,out)=>typeof v==='string'&&!new RegExp(s.pattern,'u').test(v)&&out.push(at+' has the wrong form'),
 minItems:(s,v,at,out)=>Array.isArray(v)&&v.length<s.minItems&&out.push(at+' has too few items'),
 maxItems:(s,v,at,out)=>Array.isArray(v)&&v.length>s.maxItems&&out.push(at+' has too many items'),
 uniqueItems:(s,v,at,out)=>s.uniqueItems&&Array.isArray(v)&&new Set(v.map(canonical)).size<v.length&&out.push(at+' repeats an item'),
 items:(s,v,at,out)=>Array.isArray(v)&&v.forEach((x,i)=>visit(s.items,x,at+'['+i+']',out)),
 minProperties:(s,v,at,out)=>kind(v)==='object'&&Object.keys(v).length<s.minProperties&&out.push(at+' has too few fields'),
 required:(s,v,at,out)=>kind(v)==='object'&&s.required.forEach(k=>Object.hasOwn(v,k)||out.push(at+'.'+k+' is missing')),
 properties:(s,v,at,out)=>{if(kind(v)==='object')for(const k in s.properties)if(Object.hasOwn(v,k))visit(s.properties[k],v[k],at+'.'+k,out)},
 additionalProperties(s,v,at,out){
  if(s.additionalProperties!==false)throw Error('Only additionalProperties:false is supported');
  if(kind(v)==='object')for(const k in v)if(!Object.hasOwn(s.properties??{},k))out.push(at+'.'+k+' is not allowed');
 },
 if(s,v,at,out){const branch=visit(s.if,v,at,[]).length?s.else:s.then;if(branch)visit(branch,v,at,out)}
};
function visit(schema,value,at,out){
 for(const key in schema){
  if(!Object.hasOwn(rules,key))throw Error('Unsupported schema keyword: '+key);
  rules[key](schema,value,at,out);
 }
 return out;
}

/** JSON with sorted keys and no spaces: the text that ids and hashes are made of. */
export function canonical(value){
 return JSON.stringify(value,(_,v)=>kind(v)==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
}
export const sha256=data=>createHash('sha256').update(data).digest('hex');
/** The id of a Stimulus, and of a Pair: the hash of all its other fields. */
export function stimulusId({id,...fields}){return sha256(canonical(fields))}
/** Mean and population standard deviation of a rating distribution, rounded to 2 decimals. */
export function spread(dist){
 const n=dist.reduce((s,x)=>s+x,0),mean=dist.reduce((s,x,i)=>s+x*(i+1),0)/n;
 const sd=Math.sqrt(dist.reduce((s,x,i)=>s+x*(i+1-mean)**2,0)/n);
 return {mean:Math.round(mean*100)/100,sd:Math.round(sd*100)/100};
}
/** @param {number|null} answer null if a technical error prevented one */
export const attentionOutcome=(answer,expected)=>answer===null?'missing':answer===expected?'passed':'failed';
// What JSON Schema cannot say.
const extra={
 stimulus:v=>v.id===stimulusId(v)?[]:['id does not match the fields'],
 'viewer-result'(v){
  if(Math.abs(v.dist.reduce((s,x)=>s+x,0)-100)>1e-6)return ['dist does not sum to 100'];
  const {mean,sd}=spread(v.dist);
  // Half-cent rounding may differ between languages.
  return Math.abs(mean-v.mean)>.0101||Math.abs(sd-v.sd)>.0101?['mean or sd does not follow from dist']:[];
 },
 study:v=>v.lists.flat().every(id=>v.stimuli.includes(id))?[]:['lists name an unknown stimulus'],
 attention:v=>v.outcome===attentionOutcome(v.answer,v.expected)?[]:['outcome does not follow from answer'],
 pair(v){
  const {source,edit}=v;
  if([source,edit].some(s=>s.id!==stimulusId(s))||v.id!==stimulusId(v))return ['id does not match the fields'];
  if(['scene','source_sha','renderer'].some(k=>source[k]!==edit[k]))return ['source and edit are not the same scene'];
  if(v.viewers.some(x=>(x==='rules:baseline')!==(v.optimizer==='rules')))return ['viewers do not match the optimizer'];
  return source.render_sha===edit.render_sha?['source and edit are the same picture']:[];
 },
 'pair-view':v=>['left','right'].every(side=>v[side]===`/api/study/media/${v.id}/${side}`)?[]:['an address does not match its trial and side'],
 'pair-study':v=>v.lists.flat().every(id=>v.pairs.includes(id))?[]:['lists name an unknown pair']
};
/**
 * Every problem in words. An empty list means the value keeps the contract.
 * @param {string} name one of `names` @param {any} value @returns {string[]}
 */
export function problems(name,value){
 const found=visit(schemas[name+'.schema.json'],value,name,[]);
 return found.length?found:extra[name]?.(value)??[];
}
