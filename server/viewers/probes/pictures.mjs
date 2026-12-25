// The pictures of the blindness suite, made from the store photo so that nothing else differs between them.
import {readFileSync} from 'node:fs';
import {crc32,deflateSync,inflateSync} from 'node:zlib';

/** @typedef {{width:number, height:number, rgba:Uint8ClampedArray}} Pixels */
/** Reads the PNG files this project makes: 8 bit RGB or RGBA, not interlaced. @param {Buffer} b @returns {Pixels} */
export function readPng(b){
 let width=0,height=0,n=0;
 const parts=[];
 for(let at=8;at+12<=b.length;){
  const size=b.readUInt32BE(at),type=b.toString('latin1',at+4,at+8),data=b.subarray(at+8,at+8+size);
  if(type==='IHDR'){
   width=data.readUInt32BE(0);height=data.readUInt32BE(4);n={2:3,6:4}[data[9]]??0;
   if(data[8]!==8||!n||data[12])throw Error('Only 8 bit RGB or RGBA PNG files without interlacing can be read');
  }
  if(type==='IDAT')parts.push(data);
  at+=size+12;
 }
 const raw=inflateSync(Buffer.concat(parts)),line=width*n,out=new Uint8Array(line*height);
 if(raw.length!==(line+1)*height)throw Error('The PNG file is damaged');
 for(let y=0;y<height;y++){
  const filter=raw[y*(line+1)];
  for(let i=0;i<line;i++){
   const at=y*line+i,a=i<n?0:out[at-n],up=y?out[at-line]:0,c=y&&i>=n?out[at-line-n]:0;
   const p=a+up-c,pa=Math.abs(p-a),pb=Math.abs(p-up),pc=Math.abs(p-c);
   out[at]=raw[y*(line+1)+1+i]+[0,a,up,(a+up)>>1,pa<=pb&&pa<=pc?a:pb<=pc?up:c][filter];
  }
 }
 const rgba=new Uint8ClampedArray(width*height*4).fill(255);
 for(let i=0;i<width*height;i++)for(let k=0;k<n;k++)rgba[i*4+k]=out[i*n+k];
 return {width,height,rgba};
}
const chunk=(type,data)=>{
 const body=Buffer.concat([Buffer.from(type),data]),out=Buffer.alloc(body.length+8);
 out.writeUInt32BE(data.length);body.copy(out,4);out.writeUInt32BE(crc32(body),body.length+4);
 return out;
};
/** RGB, without alpha. note: a text hidden in the file, for the request inspection. @param {Pixels} p */
export function writePng({width,height,rgba},note=''){
 const head=Buffer.alloc(13),raw=Buffer.alloc((width*3+1)*height);
 head.writeUInt32BE(width,0);head.writeUInt32BE(height,4);head[8]=8;head[9]=2;
 for(let y=0;y<height;y++)for(let x=0;x<width;x++)for(let k=0;k<3;k++)raw[y*(width*3+1)+1+x*3+k]=rgba[(y*width+x)*4+k];
 return Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n','latin1'),chunk('IHDR',head),...(note?[chunk('tEXt',Buffer.from('Title\0'+note))]:[]),
  chunk('IDAT',deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]);
}
/** Half the width and height. Noise hardly compresses: at full size it would be too large for some providers. @param {Pixels} p @returns {Pixels} */
export function halve({width,height,rgba}){
 const w=width>>1,h=height>>1,out=new Uint8ClampedArray(w*h*4);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++)for(let k=0;k<4;k++){
  const at=(y*2*width+x*2)*4+k;
  out[(y*w+x)*4+k]=(rgba[at]+rgba[at+4]+rgba[at+width*4]+rgba[at+width*4+4])/4;
 }
 return {width:w,height:h,rgba:out};
}
/** The same pixels in another order, always the same one. @param {Pixels} p @returns {Pixels} */
export function shuffle({width,height,rgba}){
 const px=new Uint32Array(rgba.slice().buffer);
 let seed=7;
 for(let i=px.length-1;i>0;i--){
  // mulberry32
  let t=seed=(seed+0x6D2B79F5)|0;
  t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);
  const j=((t^(t>>>14))>>>0)%(i+1);
  [px[i],px[j]]=[px[j],px[i]];
 }
 return {width,height,rgba:new Uint8ClampedArray(px.buffer)};
}
/** @param {number} width @param {number} height @returns {Pixels} */
export function blank(width,height,color=[255,225,150]){
 return {width,height,rgba:new Uint8ClampedArray(width*height*4).map((_,i)=>[...color,255][i%4])};
}
let made;
/** The three pictures as PNG files. @returns {{blank:Buffer, shuffled:Buffer, photo:Buffer}} */
export function pictures(){
 if(!made){
  const photo=halve(readPng(readFileSync(new URL('../../../library/scenes/store.png',import.meta.url))));
  made={blank:writePng(blank(photo.width,photo.height)),shuffled:writePng(shuffle(photo)),photo:writePng(photo)};
 }
 return made;
}
