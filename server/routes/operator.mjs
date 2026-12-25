// Local operator only: which studies exist and whether they are open. A public server must leave this file out.
// Creating, importing, freezing, closing and exporting are done with tools/study.mjs and have no address on purpose:
// a participant may sit at this computer, and an export holds the conditions, the predictions and everyone's codes.
/** @param {import('../http.mjs').Context} context @returns {import('../http.mjs').Handler} */
export default ({study})=>async({method,url,send})=>{
 if(method==='GET'&&url==='/api/operator/studies')return send(200,(await study.list()).map(({id,status})=>({id,status})));
};
