// Writes public/results/sample.mjs, what the Results page shows before there is a real report:
//
//   node tools/results-sample.mjs
//
// The people and the AI viewers in it are simulated by the lab. The scorecard of the rules baseline is a real run. No key, no network.
import {execFileSync} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadViewers} from '../server/viewers/index.mjs';
import {createPanel,pictureScores} from '../server/viewers/panel.mjs';
import {run} from '../server/viewers/probes/index.mjs';
import {pictures} from '../server/viewers/probes/pictures.mjs';
import {rulesViewer} from '../server/viewers/probes/rules.mjs';

const root=fileURLToPath(new URL('../',import.meta.url)),file=join(root,'public/results/sample.mjs');
const dir=mkdtempSync(join(tmpdir(),'ps-sample-'));
const png=data=>'data:image/png;base64,'+data.toString('base64');
try{
 // The route imports the sample, so there has to be one before it can be loaded.
 try{readFileSync(file)}catch{writeFileSync(file,'export default {};\n')}
 const {pickReport,viewerRows}=await import('../server/routes/results.mjs');
 const lab=(...args)=>execFileSync('uv',['run','--quiet','python','-m','switchlab',...args],{cwd:root,stdio:'inherit'});
 lab('simulate','--out',join(dir,'sim'));
 lab('report',join(dir,'sim','export.json'),'--out',join(dir,'report'));
 const report=pickReport(JSON.parse(readFileSync(join(dir,'report','summary.json'),'utf8')));
 for(const q of Object.values(report.questions))for(const s of q.failure?.stimuli??[])s.image=png(readFileSync(join(dir,'sim','media',s.render_sha+'.png')));
 const {card}=await run(rulesViewer,{load:loadViewers,folder:join(dir,'cards')});
 const panel=createPanel(loadViewers({env:{}}),{cards:()=>[]});
 const viewers=viewerRows(pictureScores(card),panel.scores().map(({today,...v})=>v),panel.heldOut);
 writeFileSync(file,'// Written by tools/results-sample.mjs, never by hand. The people and the AI viewers in `report` are SIMULATED.\nexport default '
  +JSON.stringify({report,viewers,blank:png(pictures().blank),problems:[]},null,1)+';\n');
 console.log('Wrote '+file);
}finally{rmSync(dir,{recursive:true,force:true})}
