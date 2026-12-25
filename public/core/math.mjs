// Small number helpers shared by the browser, the server and the tests.
export const clamp = (x,lo,hi)=>Math.min(hi,Math.max(lo,x));
export const avg = a=>a.reduce((s,x)=>s+x,0)/a.length;
export const round = x=>Math.round(x*100)/100;
