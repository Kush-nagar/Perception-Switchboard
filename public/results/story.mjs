// The one-minute story: what a blank rectangle scores, how well viewers predict people, and one miss in full. Task T13.
// Every number comes from /api/results, or from sample.mjs in the portable file. Nothing is typed in here.
import {api} from '../storage.mjs';

/** @param {string} kind @param {Record<string,any>|null} [props] attributes @param {...any} children text or nodes. Text is never read as HTML. */
function h(kind,props,...children){
 const svg=/^(svg|g|line|path|polygon|circle|text|title)$/.test(kind);
 const n=svg?document.createElementNS('http://www.w3.org/2000/svg',kind):document.createElement(kind);
 for(const [k,v] of Object.entries(props??{}))if(v!==null&&v!==undefined&&v!==false)n.setAttribute(k,v===true?'':v);
 n.append(...children.flat(3).filter(c=>c!==null&&c!==undefined&&c!==false));
 return n;
}
const known=x=>typeof x==='number'&&Number.isFinite(x);
/** A value that is only nearly zero gets a third decimal, so that an interval across zero shows it. */
const plain=(x,digits=2)=>known(x)?x.toFixed(digits===2&&x&&Math.abs(x)<.005?3:digits).replace(/^-(0\.?0*)$/,'$1').replace('-','−'):'unknown';
/** A change, with its sign. */
const change=x=>{const t=plain(x);return known(x)&&x>0&&!/^0\.?0*$/.test(t)?'+'+t:t};
/** A score without empty decimals: 10, 5.55. */
const score=x=>String(Math.round(x*100)/100);
const range=(pair,show)=>pair?`${show(pair[0])} to ${show(pair[1])}`:'too few draws';
let crowd='people'; // or "made-up people", so that no sample size looks real when it is not
const size=x=>`${x.n_people} ${crowd}, ${x.n_scenes} scenes, ${x.n_ratings} ratings`;
const between=([a,b])=>a===b?String(a):`${a} to ${b}`;
const average=list=>list.reduce((s,x)=>s+x,0)/list.length;
const day=iso=>new Date(iso).toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'});
const upper=t=>t[0].toUpperCase()+t.slice(1);
const nameOf=id=>id==='rules:baseline'||id==='rules baseline'?'Rules baseline':id.startsWith('fake:')?`Made-up viewer “${id.slice(5)}”`:id.replace(/^[a-z]+:/,'');
const effects=/** @type {const} */(['light','sound']);

/** The first cell of a row is its heading. @param {string} label for screen readers @param {any[]} heads @param {any[][]} rows */
function grid(label,heads,rows,kind=''){
 return h('div',{class:'scroll '+kind,tabindex:0,role:'region','aria-label':label},h('table',null,
  h('thead',null,h('tr',null,heads.map(t=>h('th',{scope:'col'},t)))),
  h('tbody',null,rows.map(([first,...rest])=>h('tr',null,h('th',{scope:'row'},first),rest.map(c=>c instanceof Node&&c.nodeName==='TD'?c:h('td',null,c)))))));
}
const more=(title,...inside)=>h('details',null,h('summary',null,title),...inside);

// ---- 1. the rectangle

const probeOf=(card,id)=>card.probes.find(p=>p.id===id);
const rated=(card,id)=>{const r=probeOf(card,id)?.ratings;return r?.length?average(r):null};
/** Lowest and highest rating of the repeats. */
const spanOf=(card,id)=>{const r=probeOf(card,id)?.ratings;return r?.length?between([score(Math.min(...r)),score(Math.max(...r))]):'No usable score'};
const marks={pass:'✓ Pass',fail:'✕ Fail',recorded:'Recorded, no pass mark',none:'Does not apply'};
function opening(data,photo,level){
 const rules=data.viewers.find(v=>v.role==='rules').card,empty=rated(rules,'blank'),store=rated(rules,'photo');
 const picture=(src,alt,value,text)=>h('figure',null,h('img',{src,alt,width:640,height:360}),
  h('figcaption',null,h('span',{class:'big'},score(value),h('small',null,' / 10')),h('span',null,text)));
 // The rules answer "a place" to every picture by design, so that word must not look like something they saw.
 const said=(role,card,id)=>role==='rules'?'can’t tell':probeOf(card,id)?.status!=='pass'?'✕ not recognized':id==='photo'?'✓ said: a place':'✓ said: no place';
 const rows=data.viewers.map(({id,role,card,running,outdated})=>{
  const who=[nameOf(id),h('small',null,role==='rules'?'average color, no AI':role==='held-out'?'AI, kept aside as a check':role==='apart'?'AI, only scored: it never judges edits of the light':'AI, run by '+upper(id.split(':')[0]))];
  if(!card)return [who,h('td',{colspan:5,class:'none'},role==='held-out'?'Not shown here, so that the AI that edits the light can’t learn from it':outdated?'Not run yet with the current questions':running?'In progress. Scores appear when every check is finished':'Not run yet')];
  return [who,[day(card.started),h('small',null,card.answers+' answers'+(outdated?', with earlier questions':'')+(running?'. A newer run is in progress':''))],...['blank','shuffled','photo'].map(p=>[spanOf(card,p),h('small',null,said(role,card,p))]),
   card.status==='passed'?'✓ Passed':'✕ Failed'];
 });
 const ran=data.viewers.filter(v=>v.card);
 return [
  h('div',{class:'hero'},
   h('h'+level,{class:'claim'},`My first automatic critic gave a blank beige rectangle ${score(empty)} out of 10 for how inviting it looks.`),
   h('p',{class:'lead'},`It gave this shop ${score(store)}. It only measured average color and never saw a place. So I built a test that shows whether an AI viewer looks at the scene at all, and a study that ${data.report.made_up.people?'will compare':'compares'} their predictions with the ratings of real people.`),
   h('div',{class:'pair'},
    picture(data.blank,'A plain beige rectangle with nothing in it',empty,'Blank rectangle'),
    picture(photo,'A corner shop on a rainy evening, its windows lit',store,'Picture of a shop')),
   h('p',{class:'note'},`Both scores are a real run of the rules baseline on ${day(rules.started)}, ${probeOf(rules,'blank').ratings.length} answers per picture.`)),
  h('div',{class:'part real'},
   h('p',{class:'tag'},h('b',null,'Real results.'),' Every number in this box is from a real run, not simulated.'),
   h('h'+(level+1),null,'Can the viewer tell a place from junk?'),
   h('p',null,'Each viewer rates a blank rectangle, the shop with its pixels shuffled into noise, and the shop itself, three times each. It must say that the first two show no place.'),
   grid('Blindness suite: ratings and result of each viewer',['Viewer','Run','Rectangle','Shuffled shop','Shop','All checks'],rows),
   h('p',null,h('b',null,'Passing means that a viewer can tell a real place from junk. It does not mean that it predicts how people rate a place.'),' A viewer can say that a picture is junk and still give it a middling rating.'),
   h('p',null,'The rules baseline has no way to say that no place is there. Its score for the rectangle is simply what its formula gives for that color.'),
   more('Every check of each viewer',ran.map(({id,card})=>[h('h'+(level+2),null,nameOf(id)),
    grid('Every check of '+nameOf(id),['Check','Result','Finding'],card.probes.map(p=>[p.title,marks[p.status]??p.status,p.finding]))])))
 ];
}

// ---- 2. the shift chart

const viewersOf=q=>Object.entries(q.scores).filter(([,v])=>v.kind==='viewer');
/** Whole numbers that hold every dot of a question, so that all its charts share one scale. */
function scaleOf(q){
 const all=viewersOf(q).flatMap(([,v])=>effects.flatMap(e=>v.shift[e].by_scene.flatMap(p=>[p.predicted,p.actual])));
 const low=Math.floor(Math.min(0,...all)-.2),high=Math.ceil(Math.max(0,...all)+.2),step=high-low>8?3:high-low>5?2:1;
 return {low,high,ticks:Array.from({length:high-low+1},(_,i)=>low+i).filter(t=>t%step===0)};
}
const [wide,tall,left,top,plot]=[262,282,28,22,220];
function scatter(id,effect,v,q,scale){
 const s=v.shift[effect],near=q.ceiling.error_on_half['half of the people'][effect];
 const at=x=>(x-scale.low)/(scale.high-scale.low)*plot,X=x=>left+at(x),Y=x=>top+plot-at(x);
 const {low,high}=scale,deaf=effect==='sound'&&!v.hears;
 const lines=scale.ticks.map(t=>[
  h('line',{x1:X(t),x2:X(t),y1:top,y2:top+plot,class:t?'grid':'zero'}),h('line',{x1:left,x2:left+plot,y1:Y(t),y2:Y(t),class:t?'grid':'zero'}),
  h('text',{x:X(t),y:top+plot+18,'text-anchor':'middle'},plain(t,0)),h('text',{x:left-7,y:Y(t)+4,'text-anchor':'end'},plain(t,0))]);
 // The band around the diagonal, cut off at the edges of the chart.
 const cut=x=>Math.max(low,Math.min(high,x));
 const band=known(near)&&[[low,cut(low+near)],[cut(high-near),high],[high,high],[high,cut(high-near)],[cut(low+near),low],[low,low]].map(([x,y])=>X(x)+','+Y(y)).join(' ');
 return h('figure',null,
  h('figcaption',null,h('b',null,upper(effect)),deaf?' (gets no sound)':'',h('span',null,`predicted ${change(s.predicted)}, people ${change(s.actual)}`)),
  h('svg',{viewBox:`0 0 ${wide} ${tall}`,role:'img','aria-label':`${nameOf(id)}, ${effect}, one dot for each of ${s.by_scene.length} scenes. On average it predicted a change of ${change(s.predicted)} points, and people changed by ${change(s.actual)}. The numbers per scene are in the table below.`},
   band&&h('polygon',{points:band,class:'band'}),lines,
   h('line',{x1:X(low),y1:Y(low),x2:X(high),y2:Y(high),class:'right'}),
   s.by_scene.map(p=>h('g',{class:'dot'},h('circle',{cx:X(p.actual),cy:Y(p.predicted),r:12,class:'hit'}),h('circle',{cx:X(p.actual),cy:Y(p.predicted),r:5}),
    h('title',null,`${p.scene}: predicted ${change(p.predicted)}, people ${change(p.actual)}`))),
   h('text',{x:left,y:12},'↑ predicted change, points'),h('text',{x:left+plot,y:tall-4,'text-anchor':'end'},'actual change, points →')));
}
function shifts(q,question,level){
 const scale=scaleOf(q),viewers=viewersOf(q),n=size(q.ceiling),half=q.ceiling.error_on_half,sizes=q.ceiling.half_size;
 return [
  h('p',{class:'legend'},h('span',{class:'key dots'},'one scene'),h('span',{class:'key line'},'exactly right'),h('span',{class:'key area'},'as close as one half of the people gets to the other half')),
  h('div',{class:'viewers'},viewers.map(([id,v])=>h('div',{class:'viewer'},
   h('h'+level,null,nameOf(id)),h('div',{class:'charts'},effects.map(e=>scatter(id,e,v,q,scale)))))),
  h('p',{class:'size'},n),
  more(`The shift charts as a table (${question})`,viewers.map(([id,v])=>{
   const sound=new Map(v.shift.sound.by_scene.map(p=>[p.scene,p])),light=new Map(v.shift.light.by_scene.map(p=>[p.scene,p]));
   return [h('h'+level,null,nameOf(id)),grid(`Change per scene, ${nameOf(id)}, ${question}`,['Scene','Light: predicted','Light: people','Sound: predicted','Sound: people','Ratings'],
    [...new Set([...light.keys(),...sound.keys()])].map(s=>[s,...[light,sound].flatMap(m=>[change(m.get(s)?.predicted),change(m.get(s)?.actual)]),String((light.get(s)??sound.get(s)).n_ratings)]))];
  })),
  h('h'+level,null,'How far off is that?'),
  h('p',null,`Average miss per scene, in rating points. Lower is better. All are compared with the same random half of the people (${between(sizes.people)} ${crowd}, ${between(sizes.ratings)} ratings, ${between(sizes.scenes)} scenes). The other half of the people is the human ceiling. It is a noisy guess itself, so a very good viewer can land below it.`),
  grid('Average miss per scene, '+question,['Who','Light','Sound'],Object.entries(half).map(([who,e])=>[
   who==='half of the people'?h('b',null,'The other half of the people'):who==='overall mean'?'Always guessing “no change”':nameOf(who),...effects.map(x=>plain(e[x]))]))
 ];
}

// ---- 3. spread

function spreads(q,question){
 const rows=viewersOf(q).filter(([,v])=>known(v.spread?.ratio));
 if(!rows.length)return [h('p',null,'This report has no predicted spread.')];
 const end=Math.max(1.25,...rows.flatMap(([,v])=>[v.spread.ratio,...(v.spread.interval??[])]))*1.04,at=x=>(100*x/end)+'%';
 return [
  h('div',{class:'spread'},h('div',{class:'ends','aria-hidden':'true'},h('span',null,'0: everyone agrees'),h('span',{style:'left:'+at(1)},'1: like people')),
   rows.map(([id,v])=>h('div',{class:'row'},h('p',null,nameOf(id),h('b',null,plain(v.spread.ratio))),
    h('div',{class:'track','aria-hidden':'true'},h('i',{class:'one',style:'left:'+at(1)}),
     v.spread.interval&&h('i',{class:'span',style:`left:${at(v.spread.interval[0])};width:${at(v.spread.interval[1]-v.spread.interval[0])}`}),h('i',{class:'point',style:'left:'+at(v.spread.ratio)}))))),
  h('p',{class:'size'},size(q.ceiling)),
  more(`The spread chart as a table (${question})`,grid('Spread, '+question,['Viewer','Predicted spread ÷ human spread','95% interval'],rows.map(([id,v])=>[nameOf(id),plain(v.spread.ratio),range(v.spread.interval,plain)])))
 ];
}

// ---- 4. one failure

function miss(f,question,level,made){
 const sound=s=>`${s.sound} sound`,version=s=>`${upper(s.light)} light, ${sound(s)}`;
 const bars=dist=>{
  const most=Math.max(...dist);
  return h('div',{class:'dist',role:'img','aria-label':'Predicted answers of 100 people, for ratings 1 to 10: '+dist.map(plainCount).join(', ')},dist.map((n,i)=>h('span',null,h('i',{style:`height:${most?56*n/most:0}px`}),h('small',null,String(i+1)))));
 };
 const card=s=>{
  const all=s.answers,dist=all.length&&all[0].dist.map((_,i)=>average(all.map(a=>a.dist[i])));
  return h('div',{class:'version'},
   s.image?h('img',{src:s.image,alt:`${made?'Made-up picture':'Picture'} of ${f.scene} in ${s.light} light`}):h('p',{class:'gone'},'The picture is not on this computer.'),
   h('h'+(level+1),null,version(s)),
   s.audio?h('audio',{controls:true,preload:'none',src:s.audio,'aria-label':'Play the '+sound(s)}):h('p',{class:'fine'},!s.track?'Silent':made?`Track ${s.track}: made up, nothing to play`:`Track ${s.track}: the file is not on this computer`),
   dist?[h('p',null,'Predicted average ',h('b',null,plain(average(all.map(a=>a.mean))))),bars(dist)]:h('p',null,'No prediction'),
   h('p',null,known(s.people.mean)?['People gave ',h('b',null,plain(s.people.mean)),` (${range(s.people.interval,plain)}, ${s.n_ratings} ratings)`]
    :`People: ${s.n_ratings} ratings${s.people.refused?`, ${s.people.refused}, too few for an average of this one picture`:''}`));
 };
 return [
  h('p',{class:'lead'},`${nameOf(f.viewer)} predicted that the ${f.effect} would move the “${question}” rating of `,h('b',null,f.scene),' by ',h('b',null,change(f.predicted)),crowd==='people'?' points. People moved by ':' points. The made-up people moved by ',h('b',null,change(f.actual)),'.'),
  h('p',null,`How it was chosen: the largest miss on “${question}” of all the AI viewers in the charts. Sound does not count for a viewer that gets no sound. The viewer that is kept aside never takes part in this choice. It is the largest of ${f.picked_from} misses, so part of it is chance. The four versions of the scene:`),
  h('div',{class:'versions'},f.stimuli.map(card)),
  h('p',{class:'size'},`${f.n_people} ${crowd}, 1 scene, ${f.n_ratings} ratings`),
  more('Trace: every answer of the viewer and every setting',
   grid('Every answer of the viewer about '+f.scene,['Version','Repeat','Average','Spread','Saw a place','Heard sound','Its reason'],f.stimuli.flatMap(s=>s.answers.map(a=>[version(s),String(a.repeat+1),plain(a.mean),plain(a.sd),a.place_visible?'Yes':'No',a.heard_audio?'Yes':'No',a.reason])),'broad'),
   grid('Settings of each version',['Version','Track','Light','Heat','Color','Contrast','Local lights','Picture'],f.stimuli.map(s=>[version(s),s.track??'silent',...['light','heat','color','contrast'].map(k=>plain(s.recipe.global[k],0)),String(s.recipe.regions.length),s.render_sha.slice(0,12)]),'broad'))
 ];
}
const plainCount=n=>String(Math.round(n));

// ---- the page

function story(data,photo,level){
 const {report:r}=data,main='inviting',q=r.questions[main],H='h'+(level+1),part=(title,...inside)=>h('div',{class:'part'},h(H,null,title),...inside);
 const moved=e=>r.effects.find(x=>x.question===main&&x.effect===e),light=moved('light'),sound=moved('sound'),made=r.made_up.people;
 const people=made?'made-up people':'people',others=Object.keys(r.questions).filter(k=>k!==main);
 crowd=people;
 const out=[...opening(data,photo,level)];
 if(q&&light&&sound){
  const viewers=viewersOf(q);
  out.push(part('Can AI viewers predict how people react?',
   h('p',{class:'lead'},`${r.sample.people} ${people} rated how inviting ${r.sample.scenes} places feel. Nothing in a picture moved: only the light was warm or cold, and the sound calm or tense.`),
   h('p',null,'Average change of the rating in this sample, on a scale from 1 to 10:'),
   h('div',{class:'averages'},grid('Average change: people and what each viewer predicted',['','Warm instead of cold light','Calm instead of tense sound'],[
    [made?'Made-up people':'People',...[light,sound].map(e=>[h('b',null,change(e.estimate)),h('small',null,`95% interval ${range(e.interval,change)}`)])],
    ...viewers.map(([id,v])=>[nameOf(id)+' predicted',change(v.shift.light.predicted),[change(v.shift.sound.predicted),v.hears?'':h('small',null,'gets no sound')]])])),
   h('p',{class:'size'},size(sound))));
  if(viewers.length){
   out.push(part('Predicted against actual change',h('p',null,'Dots on the line are right. Dots above it: the viewer expected too much. Below it: too little. The gray band is a rough guide; the fair comparison is the table under the charts.'),...shifts(q,main,level+2)));
   out.push(part('Do viewers know how much people disagree?',h('p',null,'Predicted spread of the answers divided by the spread among people. Below 1, the viewer thinks people agree more than they do. The bar is the 95% interval.'),...spreads(q,main)));
  }else out.push(part('Predicted against actual change',h('p',null,'This report has no AI viewer that predicted every scene, so there is nothing to compare yet.')));
  // The server picks the largest miss per question. The main question goes first.
  const asked=[main,...others].find(k=>r.questions[k].failure);
  if(asked)out.push(part('One miss, in full',asked!==main&&h('p',null,`No viewer in the charts has a miss to show on “${main}”, so this one is from “${asked}”.`),...miss(r.questions[asked].failure,asked,level+1,made)));
 }else out.push(part('Can AI viewers predict how people react?',h('p',null,'The report has no ratings of how inviting the places feel.')));
 const left=[...Object.entries(r.sample.people_excluded).map(([k,v])=>['People: '+k,String(v)]),...Object.entries(r.sample.trials_excluded).map(([k,v])=>['Ratings: '+k,String(v)])];
 out.push(part('The small print',
  h('p',null,`Study ${r.study.id}${r.study.frozen_at?`. Predictions were frozen on ${day(r.study.frozen_at)}${made?', a made-up date':', before anyone took part'}`:''}. ${r.sample.people} of ${r.sample.people_joined} ${people} who joined count. This describes one sample, not everyone.`),
  r.notes.map(n=>h('p',null,n)),
  more('Effects of light and sound, tested',h('p',null,'“Found” means that the change held across people, across scenes, and in the test that adds up both. The intervals are wider than these tests need, so one can touch zero although the effect counts as found.'),grid('Effects of light and sound',['Question','Effect','Points','95% interval','Result','Sample'],r.effects.map(e=>[e.question,`${e.effect}: ${e.meaning}${e.primary?' (the primary test)':''}`,change(e.estimate),range(e.interval,change),e.verdict,size(e)]),'broad')),
  others.map(k=>more(`The same charts for “${k}”`,viewersOf(r.questions[k]).length?[...shifts(r.questions[k],k,level+2),h('h'+(level+2),null,'Predicted spread'),...spreads(r.questions[k],k)]:h('p',null,'No viewer predicted this question.'))),
  more('Who was left out',grid('Who was left out',['Reason','Number'],left)),
  more('Where the numbers come from',h('p',{class:'hash'},`Every number is read from the report file of the lab. Data SHA-256 ${r.stamp.data_sha256}. Code commit ${r.stamp.commit??'unknown'}${r.stamp.uncommitted_changes?', with uncommitted changes':''}.`))));
 return out;
}
/** Without a server, the sample inside the file. @returns {Promise<any>} */
// @ts-ignore blindnessRows is put in by bundle.mjs
const fetchResults=async()=>location.protocol==='file:'?{...(await import('./sample.mjs')).default,viewers:globalThis.blindnessRows}:api('results');
/**
 * Adds the story to root. Uses no <section> elements: the practice sessions below it are the sections of the Results tab.
 * @param {HTMLElement} root @param {{level?:number, photo?:string}} [options] level of the first heading, and where the shop photo is
 */
export async function renderStory(root,{level=2,photo=document.querySelector('[data-scene="store"] img')?.src}={}){
 const box=document.createElement('article');box.className='story';box.textContent='Loading the results…';root.append(box);
 try{
  const data=await fetchResults();
  // Built completely before it is shown, so a problem never leaves half a story without its banner.
  const parts=story(data,photo,level),made=data.report.made_up;
  box.replaceChildren(...[
   (made.people||made.viewers)&&h('p',{class:'simulated',role:'note'},h('b',null,'Simulated data.'),
    made.people?' The charts hold no real people or AI answers yet.':' The people are real, the AI viewers in the charts are made up.'),
   ...data.problems.map(p=>h('p',{class:'problem'},p)),...parts].filter(Boolean));
 }catch(e){box.textContent='The results could not be shown. '+e.message}
}
