// The views of a study of pairs (Study 2): two pictures side by side and one choice between them. study.mjs keeps the flow.

// DRAFT consent text. Not approved yet.
/** What the welcome page of a study of pairs says in its own words. @param {number} total @param {string|number} time minutes */
export const pairConsent=(total,time)=>({title:'Compare some places',
 intro:`You will see ${total} pairs of pictures of places, side by side. Each time you choose the place where you would rather wait. It takes about ${time} minutes.`,
 saved:'a random code, your choices, how long each took, whether a picture failed to load, and when you were last active'});

/** For practice only. A real pair comes with its question. */
export const practiceQuestion='Which place would you rather wait in?';

/** Each picture is inside its label, so that a click on it chooses it. */
export const pairForm=`<form><fieldset class="pair"><legend></legend><div class="two">${['Left','Right'].map(side=>
 `<label><span class="shot"></span><span class="side"><input type="radio" name="choice" value="${side.toLowerCase()}" required> ${side}</span></label>`).join('')}</div></fieldset>
<p class="turnhint">Turning your phone sideways makes the pictures larger.</p>
<button class="primary" id="next">Next</button></form>`;

/**
 * Shows both pictures in the same task and takes the choice. The time counts from that moment.
 * @param {HTMLFormElement} form made from pairForm, in the page @param {HTMLImageElement[]} images decoded, left then right
 * @param {string} question @param {(made:{choice:string,ms:number})=>void} send called again, with the same answer, if the person tries again
 */
export function choosing(form,images,question,send){
 const set=form.querySelector('fieldset');
 let made;
 set.querySelector('legend').textContent=question;
 form.querySelectorAll('.shot').forEach((shot,i)=>{
  images[i].alt=['Left','Right'][i]+' picture';
  shot.append(images[i]);
 });
 const t0=performance.now();
 form.onsubmit=event=>{
  event.preventDefault();
  // Taken once: trying again sends the same answer.
  made??={choice:/** @type {any} */(form.elements).choice.value,ms:Math.round(performance.now()-t0)};
  set.disabled=true;
  send(made);
 };
}
