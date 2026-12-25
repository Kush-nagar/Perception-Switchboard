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

/** Groq and OpenRouter share the chat completions format. */
const chat=(url,key,extra)=>({
 key,same,
 request:(v,/** @type {Input} */input,secret)=>({url,headers:{Authorization:'Bearer '+secret},body:{model:v.model,
  messages:[{role:'user',content:[{type:'text',text:input.text},{type:'image_url',image_url:{url:`data:${input.image.type};base64,${b64(input.image)}`}}]}],
  response_format:{type:'json_object'},...extra}}),
 read:body=>({text:body?.choices?.[0]?.message?.content,model:body?.model,cost:Number(body?.usage?.cost)||0})
});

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
  read:body=>({text:body?.candidates?.[0]?.content?.parts?.filter(p=>!p.thought).map(p=>p.text??'').join(''),model:body?.modelVersion})
 },
 groq:{...chat('https://api.groq.com/openai/v1/chat/completions','PS_GROQ_API_KEY',{reasoning_effort:'none',max_completion_tokens:600}),check:sees},
 openrouter:{
  ...chat('https://openrouter.ai/api/v1/chat/completions','PS_OPENROUTER_API_KEY',{max_tokens:2000,provider:{max_price:{prompt:0,completion:0}}}),
  check(v,bad){sees(v,bad);if(!v.model.endsWith(':free'))bad(v.model+' is a paid model. Only names ending in ":free" are allowed')}
 },
 ollama:{
  local:'Ollama on this computer',same,
  check(v,bad){sees(v,bad);if(/cloud$/.test(v.model))bad('cloud models leave this computer')},
  request:(v,/** @type {Input} */input)=>({url:'http://127.0.0.1:11434/api/chat',headers:{},body:{model:v.model,stream:false,format:answerSchema,
   options:{num_ctx:8192,num_predict:600},messages:[{role:'user',content:input.text,images:[b64(input.image)]}]}}),
  read:body=>({text:body?.message?.content,model:body?.model})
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
