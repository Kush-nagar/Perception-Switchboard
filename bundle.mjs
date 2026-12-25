import {readFileSync as read,writeFileSync as write} from 'node:fs';
const src=name=>read('public/'+name,'utf8');
const scripts=src('engine.mjs').replace(/^export /gm,'')+'\n'+src('app.mjs').replace(/^import .*$/m,'').replace("location.protocol==='file:'","true");
const html=src('index.html')
 .replace('<link rel="stylesheet" href="style.css">',()=>'<style>'+src('style.css')+'</style>')
 .replace('<script type="module" src="app.mjs"></script>',()=>'<script type="module">'+scripts+'</script>')
 .replaceAll(/media\/(store|coast)\.webp/g,name=>'data:image/webp;base64,'+read('public/'+name).toString('base64'));
write('Perception-Switchboard.html',html);
