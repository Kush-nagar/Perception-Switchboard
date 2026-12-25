// Global image statistics. They describe average color, not what the picture shows.
export function inspect(src) {
  let sum=0,sq=0,w=0,s=0,clipped=0;
  for(let i=0;i<src.length;i+=4){
    const r=src[i],g=src[i+1],b=src[i+2],y=(.2126*r+.7152*g+.0722*b)/255;
    sum+=y; sq+=y*y; w+=(r-b)/255;
    s+=(Math.max(r,g,b)-Math.min(r,g,b))/255;
    if(y<.016||y>.984)clipped++;
  }
  const n=src.length/4;
  return {value:sum/n,warm:w/n,chroma:s/n,spread:Math.sqrt(Math.max(0,sq/n-(sum/n)**2)),clip:clipped/n};
}
export function features(f,sound){
  return [1, (f.value-.4)*3, f.warm*4, (f.chroma-.14)*4, (f.spread-.23)*5, sound, sound ? sound*f.warm*4 : 0];
}
