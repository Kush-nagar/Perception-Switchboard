// Builds the portable edition: one HTML file that works without a server.
import {readFileSync as read,writeFileSync as write} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {buildSync} from 'esbuild';
import {blindness,committed,readFolder} from './server/routes/results.mjs';
import {loadViewers} from './server/viewers/index.mjs';
import {createPanel} from './server/viewers/panel.mjs';
const root=fileURLToPath(new URL('.',import.meta.url));
const src=name=>read(root+'public/'+name,'utf8');
// The committed results of the blindness suite, never the ones in data/: the file may be shared.
const viewers=JSON.stringify(blindness(createPanel(loadViewers({env:{}}),{cards:()=>[]}),readFolder(committed)));
// The portable file always uses browser storage, wherever it is opened from.
const script=buildSync({entryPoints:[root+'public/app.mjs'],bundle:true,write:false,format:'esm',charset:'utf8',
 define:{'location.protocol':'"file:"','globalThis.blindnessRows':viewers}}).outputFiles[0].text;
// The masks of the two bundled scenes travel inside the page.
const png=name=>'data:image/png;base64,'+read(root+'library/masks/'+name).toString('base64');
const masks=JSON.stringify(Object.fromEntries(JSON.parse(read(root+'library/scenes/manifest.json','utf8')).items
 .filter(s=>['store','coast'].includes(s.id)).map(s=>[s.id,(s.masks??[]).map(m=>({name:m.name,url:png(m.file)}))])));
const html=src('index.html')
 .replace('<script type="application/json" id="masks"></script>',()=>'<script type="application/json" id="masks">'+masks+'</script>')
 .replace(/<link rel="stylesheet" href="([^"]+)">/g,(_,name)=>'<style>'+src(name)+'</style>')
 .replace('<script type="module" src="app.mjs"></script>',()=>'<script type="module">'+script+'</script>')
 .replaceAll(/media\/(store|coast)\.webp/g,name=>'data:image/webp;base64,'+read(root+'public/'+name).toString('base64'));
write(root+'Perception-Switchboard.html',html);
