// What a participant may call: ask what a study is like, claim a place, get the next trial, answer, pass the attention check, say whether a scene was recognized,
// choose between two pictures, report a pair that did not load, get the credits, withdraw.
// Answers contain the number of scenes, whether there is sound and which questions are asked, or an opaque id, the image, the audio and the questions, or the instruction of the attention check, or the image and the recognition question.
// In a study of pairs: an opaque id, two images and the question (contracts/pair-view.schema.json). Never a condition, prediction or name.
// Only someone who has finished gets the credits: titles, authors and licenses of everything in the study, never which of it they got.
import {HttpError} from '../http.mjs';
/** @param {import('../http.mjs').Context} context @returns {import('../http.mjs').Handler} */
export default ({study})=>async({method,url,send,json})=>{
 if(method==='GET'){
  const match=url.match(/^\/api\/study\/media\/([^/]+)\/(image|audio|left|right)$/);
  if(!match)return;
  const {type,data}=await study.media(match[1],match[2]);
  return send(200,data,type);
 }
 const match=url.match(/^\/api\/study\/(about|claim|next|answer|attention|recognize|choose|failed|credits|withdraw)$/);
 if(method!=='POST'||!match)return;
 const action=match[1],body=await json(),field=['about','claim'].includes(action)?'study':'code';
 if(!body||Object.getPrototypeOf(body)!==Object.prototype||typeof body[field]!=='string'||
  (['answer','recognize','choose','failed'].includes(action)?typeof body.id!=='string':action!=='attention'&&Object.keys(body).length!==1))
  throw new HttpError(400,'Invalid request');
 if(action==='answer')return send(200,{saved:await study.answer(body)});
 // Never says whether the check was passed.
 if(action==='attention')return send(200,{saved:await study.attention(body)});
 if(action==='recognize')return send(200,{saved:await study.recognize(body)});
 if(action==='choose')return send(200,{saved:await study.choose(body)});
 if(action==='failed')return send(200,{saved:await study.failed(body)});
 if(action==='withdraw')return send(200,{removed:await study.withdraw(body.code)});
 return send(200,await study[action](body[field]));
};
