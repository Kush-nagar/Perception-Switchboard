// Page helpers shared by the Studio, the results and the participant pages.
export const $=id=>document.getElementById(id), all=q=>[...document.querySelectorAll(q)];
export const fmt=x=>x>0?'+'+x:String(x);
let notice;
export function el(kind,value,parent){
  const n=document.createElement(kind);n.textContent=value;if(parent)parent.append(n);return n;
}
export function tell(msg){$('toast').textContent=msg;$('toast').hidden=false;clearTimeout(notice);notice=setTimeout(()=>$('toast').hidden=true,4800)}
export function saveFile(name,data,type){
 const url=URL.createObjectURL(new Blob([data],{type}));
 const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
}
export function saveJSON(name,data){saveFile(name+'.json',JSON.stringify(data,null,2),'application/json')}
export async function fingerprint(file){
 const b=await crypto.subtle.digest('SHA-256',await file.arrayBuffer());
 return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('');
}
export function table(root,heads,rows){
 const wrap=el('div','',root);wrap.className='scroll';const t=el('table','',wrap);
 const head=t.createTHead().insertRow();for(const h of heads)el('th',h,head);
 const body=t.createTBody();
 for(const row of rows){const tr=body.insertRow();for(const v of row){const c=tr.insertCell();if(v instanceof Node)c.append(v);else c.textContent=v}}
}
