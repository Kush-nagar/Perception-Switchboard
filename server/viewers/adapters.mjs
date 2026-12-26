// One entry per provider: how to put {text,image,audio} into a request and where the answer is.
// No adapter names a second model to fall back to, and none sets a temperature: repeats should show the model's own noise.
// Changing what is sent here changes the answers, so give the prompt a new version when you do.
import {createHash} from 'node:crypto';
import {answerSchema} from './prompt.mjs';
/** @typedef {{text:string, image:{type:string,data:Buffer}, audio:{type:string,data:Buffer}|null}} Input */
const b64=part=>part.data.toString('base64');
const sees=(v,bad)=>{if(v.audio)bad(v.adapter+' viewers are not sent sound, so audio must be false')};
/** The same model, also when the provider adds a revision or date in digits, or leaves out ":free". */
const same=(got,wanted)=>{
 const base=wanted.replace(/:free$/,''),text=String(got);
 return text.startsWith(base)&&/^(-\d+)*(:free)?$/.test(text.slice(base.length));
};

/** Groq and OpenRouter share the chat completions format. cut: the token limit ended the answer. thought: tokens spent on reasoning, if the provider says so. */
const chat=(url,key,extra)=>({
 key,same,
 request:(v,/** @type {Input} */input,secret)=>({url,headers:{Authorization:'Bearer '+secret},body:{model:v.model,
  messages:[{role:'user',content:[{type:'text',text:input.text},{type:'image_url',image_url:{url:`data:${input.image.type};base64,${b64(input.image)}`}}]}],
  response_format:{type:'json_object'},...extra}}),
 read:body=>({text:body?.choices?.[0]?.message?.content,model:body?.model,cost:Number(body?.usage?.cost)||0,
  cut:body?.choices?.[0]?.finish_reason==='length',thought:body?.usage?.completion_tokens_details?.reasoning_tokens??null})
});
const routed=chat('https://openrouter.ai/api/v1/chat/completions','PS_OPENROUTER_API_KEY',
 // require_parameters: an endpoint that would ignore the reasoning setting or the schema gets nothing.
 {max_tokens:2000,provider:{max_price:{prompt:0,completion:0},require_parameters:true}});

/** @type {Record<string,any>} */
export const adapters={
 gemini:{
  key:'PS_GEMINI_API_KEY',same,
  request:(v,/** @type {Input} */input,secret)=>({
   url:'https://generativelanguage.googleapis.com/v1beta/models/'+encodeURIComponent(v.model)+':generateContent',
   headers:{'x-goog-api-key':secret},
   body:{contents:[{role:'user',parts:[input.image,input.audio].filter(Boolean).map(p=>({inlineData:{mimeType:p.type,data:b64(p)}})).concat(/** @type {any} */({text:input.text}))}],
    generationConfig:{responseMimeType:'application/json',responseJsonSchema:answerSchema,thinkingConfig:{thinkingLevel:'low'}}}
  }),
  // Google routes retired models to newer ones, so modelVersion matters.
  read:body=>({text:body?.candidates?.[0]?.content?.parts?.filter(p=>!p.thought).map(p=>p.text??'').join(''),model:body?.modelVersion,
   cut:body?.candidates?.[0]?.finishReason==='MAX_TOKENS'})
 },
 groq:{...chat('https://api.groq.com/openai/v1/chat/completions','PS_GROQ_API_KEY',{reasoning_effort:'none',max_completion_tokens:600}),check:sees},
 // `shared`: the free calls belong to the account, so all its viewers have one budget. In config.json, `reasoning` is sent as it is,
 // and `structured` says that the model can be held to a schema. Our own check of the answer runs in both cases.
 openrouter:{
  ...routed,shared:true,
  request(v,/** @type {Input} */input,secret){
   const {url,headers,body}=routed.request(v,input,secret),{response_format:_,...rest}=body,[message]=body.messages;
   const sound=input.audio?[{type:'input_audio',input_audio:{data:b64(input.audio),format:input.audio.type.slice('audio/'.length)}}]:[];
   return {url,headers,body:{...rest,messages:[{...message,content:[...message.content,...sound]}],reasoning:v.reasoning,
    ...(v.structured?{response_format:{type:'json_schema',json_schema:{name:'answer',strict:true,schema:answerSchema}}}:{})}};
  },
  check(v,bad){if(!v.reasoning)bad('reasoning is missing: the model would decide, and nobody would know');if(v.audio&&!/omni/.test(v.model))bad(v.model+' does not hear, so audio must be false');if(!v.model.endsWith(':free'))bad(v.model+' is a paid model. Only names ending in ":free" are allowed')}
 },
 ollama:{
  local:'Ollama on this computer',same,
  check(v,bad){sees(v,bad);if(/cloud$/.test(v.model))bad('cloud models leave this computer')},
  request:(v,/** @type {Input} */input)=>({url:'http://127.0.0.1:11434/api/chat',headers:{},body:{model:v.model,stream:false,format:answerSchema,
   options:{num_ctx:8192,num_predict:600},messages:[{role:'user',content:input.text,images:[b64(input.image)]}]}}),
  read:body=>({text:body?.message?.content,model:body?.model,cut:body?.done_reason==='length'})
 },
 // For tests and dry runs of the tools. Its numbers come from the file bytes and mean nothing.
 fake:{
  answer(/** @type {Input} */input){
   const h=createHash('sha256').update(input.text).update(input.image.data).update(input.audio?.data??'').digest(),peak=h[0]%10;
   const dist=Array.from({length:10},(_,i)=>Math.max(0,4-Math.abs(i-peak))),sum=dist.reduce((s,x)=>s+x,0);
   const whole=dist.map(x=>Math.floor(x*100/sum));
   whole[peak]+=100-whole.reduce((s,x)=>s+x,0);
   return JSON.stringify({place_visible:true,reason:'Simulated answer, not from a model.',dist:whole});
  }
 }
};
