// Builds the portable edition: one HTML file that works without a server.
import {readFileSync as read,writeFileSync as write} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {buildSync} from 'esbuild';
const root=fileURLToPath(new URL('.',import.meta.url));
const src=name=>read(root+'public/'+name,'utf8');
// The portable file always uses browser storage, wherever it is opened from.
const script=buildSync({entryPoints:[root+'public/app.mjs'],bundle:true,write:false,format:'esm',charset:'utf8',
 define:{'location.protocol':'"file:"'}}).outputFiles[0].text;
const html=src('index.html')
 .replace(/<link rel="stylesheet" href="([^"]+)">/g,(_,name)=>'<style>'+src(name)+'</style>')
 .replace('<script type="module" src="app.mjs"></script>',()=>'<script type="module">'+script+'</script>')
 .replaceAll(/media\/(store|coast)\.webp/g,name=>'data:image/webp;base64,'+read(root+'public/'+name).toString('base64'));
write(root+'Perception-Switchboard.html',html);
