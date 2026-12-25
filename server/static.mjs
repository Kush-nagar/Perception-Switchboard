// Serves one folder. The list of files is fixed at start, so a request can never reach anything else.
import {readdirSync,readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
const types={html:'text/html',mjs:'text/javascript',css:'text/css',json:'application/json',
 webp:'image/webp',png:'image/png',jpg:'image/jpeg',wav:'audio/wav',mp3:'audio/mpeg'};
/** @param {URL} dir @param {string} prefix address of the folder, with slashes at both ends @param {string[]} [only] served file endings @returns {import('./http.mjs').Handler} */
export function folder(dir,prefix,only=Object.keys(types)){
 const files=new Map();
 for(const entry of readdirSync(dir,{recursive:true,withFileTypes:true})){
  if(!entry.isFile()||!only.includes(entry.name.split('.').pop()))continue;
  const path=entry.parentPath+'/'+entry.name;
  const url=prefix+path.slice(fileURLToPath(dir).length).replaceAll('\\','/').replace(/^\//,'');
  files.set(url,path);
  if(entry.name==='index.html')files.set(url.slice(0,-10),path);
 }
 return ({method,url,send})=>{
  if(method!=='GET'||!files.has(url))return;
  const file=files.get(url),data=readFileSync(file),type=types[file.split('.').pop()];
  return send(200,type==='application/json'?JSON.parse(data.toString()):data,type);
 };
}
