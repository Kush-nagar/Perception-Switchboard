// Reads the scenes of the library and writes graded pictures that carry nothing but pixels.
import {crc32,inflateSync,deflateSync} from 'node:zlib';
const signature=Buffer.from('89504e470d0a1a0a','hex');
function chunk(name,data){
 const out=Buffer.alloc(data.length+12);
 out.writeUInt32BE(data.length);
 out.write(name,4);
 out.set(data,8);
 out.writeUInt32BE(crc32(out.subarray(4,-4)),out.length-4);
 return out;
}
/** @param {{width:number,height:number,rgba:ArrayLike<number>}} image */
export function encode({width,height,rgba}){
 if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||rgba.length!==width*height*4)throw Error('Invalid PNG pixels');
 const header=Buffer.alloc(13),rows=Buffer.alloc(height*(width*3+1));
 header.writeUInt32BE(width);
 header.writeUInt32BE(height,4);
 header.set([8,2],8);
 for(let i=0,j=0;i<rgba.length;i+=4){
  if(i%(width*4)===0)j++;
  rows[j++]=rgba[i];
  rows[j++]=rgba[i+1];
  rows[j++]=rgba[i+2];
 }
 return Buffer.concat([signature,chunk('IHDR',header),chunk('IDAT',deflateSync(rows)),chunk('IEND',Buffer.alloc(0))]);
}
function paeth(a,b,c){
 const x=Math.abs(b-c),y=Math.abs(a-c),z=Math.abs(a+b-2*c);
 return x<=y&&x<=z?a:y<=z?b:c;
}
/** @param {Buffer} buffer */
export function decode(buffer){
 const invalid=Error('Invalid PNG'),parts=[];
 if(!buffer.subarray(0,8).equals(signature))throw invalid;
 let width,height,n,end=false;
 for(let i=8;i<buffer.length;){
  if(i+12>buffer.length||end)throw invalid;
  const size=buffer.readUInt32BE(i),name=buffer.toString('ascii',i+4,i+8),stop=i+8+size;
  if(stop+4>buffer.length||crc32(buffer.subarray(i+4,stop))!==buffer.readUInt32BE(stop))throw invalid;
  const data=buffer.subarray(i+8,stop);
  if(name==='IHDR'){
   if(i!==8||size!==13)throw invalid;
   width=data.readUInt32BE();
   height=data.readUInt32BE(4);
   if(!width||!height||data[8]!==8||![2,6].includes(data[9])||data.slice(10).some(Boolean))throw Error('Expected 8-bit non-interlaced RGB or RGBA PNG');
   n=data[9]===2?3:4;
  }else if(!n)throw invalid;
  else if(name==='IDAT')parts.push(data);
  else if(name==='IEND')end=size===0;
  else if(name!=='PLTE'&&name[0]<'a')throw invalid;
  i=stop+4;
 }
 if(!end||!parts.length)throw invalid;
 const stride=width*n+1,length=stride*height;
 const rows=inflateSync(Buffer.concat(parts),{maxOutputLength:length});
 if(rows.length!==length)throw invalid;
 const rgba=new Uint8ClampedArray(width*height*4);
 for(let y=0,k=0;y<height;y++){
  const start=y*stride,filter=rows[start];
  if(filter>4)throw invalid;
  for(let x=1;x<stride;x++){
   const i=start+x,a=x>n?rows[i-n]:0,b=y?rows[i-stride]:0,c=y&&x>n?rows[i-stride-n]:0;
   rows[i]+=filter===0?0:filter===1?a:filter===2?b:filter===3?(a+b)>>1:paeth(a,b,c);
   rgba[k++]=rows[i];
   if(n===3&&x%3===0)rgba[k++]=255;
  }
 }
 return {width,height,rgba};
}
