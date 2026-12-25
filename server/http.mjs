// Request and response helpers shared by every route group.
//
// A route group is one file in server/routes/. Its default export takes the app context and returns a handler:
//   context => async ({method,url,send,json}) => send(...) when it answered, nothing when the request is not its own.
/**
 * @typedef {{model:string, sessions:any, study:any, viewers:any, panel:any}} Context
 * @typedef {(status:number, data:any, type?:string)=>true} Send
 * @typedef {{method:string, url:string, send:Send, json:(limit?:number)=>Promise<any>}} Call
 * @typedef {(call:Call)=>Promise<true|void>|true|void} Handler
 */
/** An error whose message may be shown to the client. */
export class HttpError extends Error{
 constructor(status,message){super(message);this.status=status}
}
/** @returns {Send} */
export const sender=res=>(status,data,type='application/json')=>{
 res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',
  'Content-Security-Policy':"default-src 'self'; img-src 'self' blob: data:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; object-src 'none'"});
 res.end(type==='application/json'?JSON.stringify(data):data);
 return true;
};
export async function readJson(req,limit=100000){
 if(req.headers['content-type']!=='application/json')throw new HttpError(415,'JSON required');
 const chunks=[];let size=0;
 for await (const chunk of req){
  size+=chunk.length;
  if(size>limit)throw new HttpError(413,'Payload too large');
  chunks.push(chunk);
 }
 return JSON.parse(Buffer.concat(chunks).toString());
}
