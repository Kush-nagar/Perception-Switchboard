// Pictures and sounds as they may leave this computer: known formats only, without embedded titles, comments or EXIF.
// A track titled "Tense drone" in its own tags would otherwise tell the model what we test.
const ascii=(b,from,to)=>b.toString('latin1',from,to);

function png(b){
 const keep=[b.subarray(0,8)];
 for(let at=8;at+12<=b.length;){
  const end=at+12+b.readUInt32BE(at),type=ascii(b,at+4,at+8);
  if(end>b.length)throw Error('The PNG file is cut off');
  if(['IHDR','PLTE','tRNS','gAMA','cHRM','sRGB','IDAT','IEND'].includes(type))keep.push(b.subarray(at,end));
  if(type==='IEND')return Buffer.concat(keep);
  at=end;
 }
 throw Error('The PNG file is cut off');
}
/** WebP and WAV are both RIFF files. */
function riff(b,wanted){
 const keep=[],stop=Math.min(b.length,8+b.readUInt32LE(4));
 for(let at=12;at+8<=stop;){
  const size=b.readUInt32LE(at+4),end=at+8+size;
  if(end>b.length)throw Error('The media file is cut off');
  if(wanted.includes(ascii(b,at,at+4))){
   const part=Buffer.concat([b.subarray(at,end),Buffer.alloc(size%2)]);
   if(ascii(b,at,at+4)==='VP8X')part[8]&=~0x0c; // says "EXIF and XMP follow"
   keep.push(part);
  }
  at=end+size%2;
 }
 const body=Buffer.concat(keep),head=Buffer.from(b.subarray(0,12));
 head.writeUInt32LE(body.length+4,4);
 return Buffer.concat([head,body]);
}
function mp3(b){
 let from=0,to=b.length;
 // ID3v2 in front: the size is four 7-bit bytes, plus the 10-byte header and an optional footer.
 while(ascii(b,from,from+3)==='ID3'&&from+10<=to)from+=10+((b[from+6]<<21)|(b[from+7]<<14)|(b[from+8]<<7)|b[from+9])+(b[from+5]&0x10?10:0);
 if(to-from>=128&&ascii(b,to-128,to-125)==='TAG')to-=128;
 const out=b.subarray(from,to);
 if(out[0]!==0xff||(out[1]&0xe0)!==0xe0)throw Error('No MP3 sound found after the tags');
 if(/APETAGEX|LYRICSBEGIN|TAG\+/.test(ascii(out,0,out.length)))throw Error('This MP3 has tags we cannot remove. Save it as WAV');
 return out;
}
/** @param {Buffer} b @returns {{type:string, data:Buffer}} */
export function cleanImage(b){
 if(ascii(b,0,8)==='\x89PNG\r\n\x1a\n')return {type:'image/png',data:png(b)};
 if(ascii(b,0,4)==='RIFF'&&ascii(b,8,12)==='WEBP')return {type:'image/webp',data:riff(b,['VP8 ','VP8L','VP8X','ALPH'])};
 throw Error('Pictures must be PNG or WebP');
}
/** @param {Buffer} b @returns {{type:string, data:Buffer}} */
export function cleanAudio(b){
 if(ascii(b,0,4)==='RIFF'&&ascii(b,8,12)==='WAVE')return {type:'audio/wav',data:riff(b,['fmt ','fact','data'])};
 if(ascii(b,0,3)==='ID3'||(b[0]===0xff&&(b[1]&0xe0)===0xe0))return {type:'audio/mp3',data:mp3(b)};
 throw Error('Sounds must be WAV or MP3');
}
