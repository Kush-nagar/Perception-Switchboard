// What the renderer applies. Version 2 is contracts/recipe.schema.json; version 1 is the plain grade of build 0.1.
export const axes = ['light','heat','color','contrast'];
export const neutral = { light:0, heat:0, color:0, contrast:0 };
export const legal = g=>!!g && axes.every(k=>Number.isInteger(g[k]) && Math.abs(g[k])<=100)
  && Object.keys(g).length===4;

const level=x=>Number.isInteger(x)&&Math.abs(x)<=100;
const only=(o,keys)=>!!o&&typeof o==='object'&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
/** The browser cannot load the schema files, so this repeats the Recipe schema. A test checks that both agree. */
export const legalRecipe=r=>only(r,['version','global','regions'])&&r.version===2&&legal(r.global)
  &&Array.isArray(r.regions)&&r.regions.length<=3
  &&r.regions.every(m=>only(m,['mask','light','heat'])&&typeof m.mask==='string'&&m.mask.length<=64&&/^[a-z0-9][a-z0-9-]*$/.test(m.mask)&&level(m.light)&&level(m.heat));
/** Version 1 grade to version 2 recipe. Renders identical pixels. */
export function toRecipe(g){
  if(!legal(g))throw new Error('Invalid grade');
  return {version:2,global:{...g},regions:[]};
}
