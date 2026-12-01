'use strict';
const $ = id => document.getElementById(id);
const state = {data:null,result:null,objective:null,planObjective:null,planValid:true,reference:true,change:0,exploreVersion:0,busy:false};
const prompts = {
  duration:'How much shorter would Leclerc’s pit-lane time need to be to cross ahead of Sainz by the end of lap 24?',
  timing:'Within laps 18–22, what is the smallest change to Leclerc’s pit lap that puts him ahead of Sainz at the end of lap 24?',
  robustness:'Find the smallest pit-lap change for Leclerc to cross ahead of Sainz by lap 24. Does it survive a different tyre-degradation assumption?'
};
const signed = (value,digits=3) => `${value>=0?'+':'−'}${Math.abs(value).toFixed(digits)}`;
const safe = value => String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let toastTimer, sliderTimer;
function toast(message){$('toast').textContent=message;$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,5000);}
function status(message,error=false){$('agent-status').textContent=message;$('agent-status').classList.toggle('error',error);}
async function jsonRequest(url,body){
  const res=await fetch(url,{method:body?'POST':'GET',headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined});
  const data=await res.json();if(!res.ok)throw new Error(data.error||'Request could not complete.');return data;
}
function setBusy(value){state.busy=value;for(const id of ['interpret','duration-mode','timing-mode','change'])$(id).disabled=value;$('run').disabled=value||!state.planValid;$('snap').disabled=value||!state.result||state.result.minimum_change===null;for(const b of document.querySelectorAll('[data-prompt]'))b.disabled=value;}
function setMode(mode,replacePrompt=true){
  const duration=mode==='duration';$('duration-mode').classList.toggle('active',duration);$('timing-mode').classList.toggle('active',!duration);
  $('duration-mode').setAttribute('aria-pressed',String(duration));$('timing-mode').setAttribute('aria-pressed',String(!duration));
  if(replacePrompt)$('objective').value=prompts[mode];
}
function showPlan(obj,reference){
  state.planObjective=obj;state.planValid=true;state.reference=reference;
  const duration=obj.tool==='search_pit_duration';setMode(duration?'duration':'timing',false);
  $('plan-label').textContent=reference?'REFERENCE OBJECTIVE · READY TO EXPLORE':'VERTEX AI PLAN · REVIEW BEFORE SEARCH';
  $('interpretation').textContent=`Find the smallest ${duration?'total pit-lane time saving':'pit-lap change from lap 20'} so Leclerc crosses the end of lap ${obj.horizon} at least ${obj.margin.toFixed(2)} s before Sainz. His rival’s observed actions stay fixed.`;
  $('plan-horizon').textContent=`End of lap ${obj.horizon}`;
  $('plan-bound').textContent=duration?`0–${obj.max_reduction.toFixed(2)} s saved`:`Laps ${obj.min_pit_lap}–${Math.min(obj.max_pit_lap,obj.horizon-1)}`;
  $('run').textContent=reference?'Search reference & challenge':'Run agent’s search & critic';$('run').disabled=false;
}
function svgText(x,y,text,extra=''){return `<text x="${x}" y="${y}" fill="#a4b2b6" font-size="11" ${extra}>${safe(text)}</text>`;}
function drawBranch(rows){
  const last=rows.at(-1),obj=state.objective,duration=obj.tool==='search_pit_duration';
  const candidate=duration?20:state.change;
  if(window.matchMedia('(max-width:560px)').matches){
    $('branch').setAttribute('viewBox','0 0 340 160');
    $('branch').innerHTML=`<title>Historical and conditional modeled crossing gaps, lap ${obj.horizon}</title><path d="M15 57H325" fill="none" stroke="#819198" stroke-width="2"/><path d="M15 57H105C150 57 155 116 205 116H325" fill="none" stroke="#c5f96a" stroke-width="2.3"/><circle cx="105" cy="57" r="4" fill="#111b20" stroke="#b7abfd" stroke-width="2"/><circle cx="325" cy="57" r="4" fill="#a4b2b6"/><circle cx="325" cy="116" r="4" fill="#c5f96a"/>${svgText(15,24,'OBSERVED · PIT LAP 20')}${svgText(325,44,`${signed(last.observed_gap)} s`,'text-anchor="end"')}${svgText(15,148,duration?`MODELED · ${state.change.toFixed(3)} s SAVED`:`MODELED · PIT LAP ${candidate}`)}${svgText(325,101,`${signed(last.modeled_gap)} s`,'text-anchor="end"')}`;
    return;
  }
  $('branch').setAttribute('viewBox','0 0 760 142');
  $('branch').innerHTML=`<title>Historical timeline and a conditional modeled branch, end of lap ${obj.horizon}</title>
  <defs><linearGradient id="branch-grad"><stop stop-color="#b7abfd"/><stop offset="1" stop-color="#c5f96a"/></linearGradient></defs>
  <path d="M22 68H722" fill="none" stroke="#819198" stroke-width="2"/>
  <path d="M22 68H260C330 68 335 113 408 113H722" fill="none" stroke="url(#branch-grad)" stroke-width="2.4"/>
  <path d="M260 31V127" stroke="#b7abfd" stroke-dasharray="3 5" opacity=".4"/>
  <circle cx="260" cy="68" r="5" fill="#111b20" stroke="#b7abfd" stroke-width="2"/>
  <circle cx="722" cy="68" r="4" fill="#a4b2b6"/><circle cx="722" cy="113" r="5" fill="#c5f96a"/>
  ${svgText(22,34,'OBSERVED')}${svgText(303,34,'PIT LAP 20 · 23.9 s IN LANE')}${svgText(722,53,`${signed(last.observed_gap)} s`,'text-anchor="end"')}
  ${svgText(22,134,'MODELED')}${svgText(418,102,duration?`${state.change.toFixed(3)} s SAVED`:`PIT LAP ${candidate}`)}
  <text x="722" y="136" fill="#c5f96a" font-size="12" text-anchor="end">${safe(signed(last.modeled_gap))} s</text>
  ${svgText(22,88,'BEFORE THE CHANGE')}${svgText(722,16,`END OF LAP ${obj.horizon}`,'text-anchor="end"')}`;
}
function chartBase(values,xMin,xMax,yMin,yMax){
  const box={l:51,r:407,t:16,b:171};
  const x=v=>box.l+(v-xMin)/(xMax-xMin||1)*(box.r-box.l);
  const y=v=>box.b-(v-yMin)/(yMax-yMin||1)*(box.b-box.t);
  let svg='';for(let i=0;i<=3;i++){const v=yMin+(yMax-yMin)*i/3;svg+=`<path d="M${box.l} ${y(v)}H${box.r}" stroke="#34434a" stroke-width="1"/>`+svgText(box.l-9,y(v)+4,signed(v,1),'text-anchor="end"');}
  if(yMin<0&&yMax>0)svg+=`<path d="M${box.l} ${y(0)}H${box.r}" stroke="#b7abfd" stroke-width="1" stroke-dasharray="3 4"/>`;
  for(let i=0;i<=4;i++){const v=xMin+(xMax-xMin)*i/4;svg+=svgText(x(v),box.b+22,Number.isInteger(xMin)&&xMax-xMin>3?Math.round(v):v.toFixed(1),'text-anchor="middle"');}
  svg+=svgText(box.l,211,'GAP · SECONDS');return {x,y,svg,box};
}
function line(points,x,y,xc,yc){return points.map((p,i)=>`${i?'L':'M'}${x(p[xc]).toFixed(2)} ${y(p[yc]).toFixed(2)}`).join(' ');}
function drawThreshold(){
  const result=state.result,curve=result.curve,ys=curve.map(p=>p.gap),duration=state.objective.tool==='search_pit_duration';
  let yMin=Math.min(-.1,...ys),yMax=Math.max(.1,...ys);const pad=(yMax-yMin)*.15;yMin-=pad;yMax+=pad;
  const {x,y,svg,box}=chartBase(curve,curve[0].change,curve.at(-1).change,yMin,yMax);
  const current=state.rows.at(-1).modeled_gap;
  let drawing=svg+`<path d="${line(curve,x,y,'change','gap')}" fill="none" stroke="#c5f96a" stroke-width="2.5"/>`;
  if(!duration)for(const p of curve)drawing+=`<circle cx="${x(p.change)}" cy="${y(p.gap)}" r="4" fill="#c5f96a"/>`;
  drawing+=`<path d="M${x(state.change)} ${box.t}V${box.b}" stroke="#b7abfd" stroke-dasharray="3 5"/><circle cx="${x(state.change)}" cy="${y(current)}" r="5" stroke="#111b20" stroke-width="2" fill="#b7abfd"/>`;
  drawing+=svgText(box.r,211,duration?'SAVED · SECONDS':'PIT LAP','text-anchor="end"');
  $('threshold-chart').innerHTML=`<title>Gap at lap ${state.objective.horizon} across ${duration?'pit-lane savings':'candidate pit laps'}</title>`+drawing;
}
function drawGap(){
  const rows=state.rows,sensitivity=state.sensitivity,ys=rows.flatMap(r=>[r.observed_gap,r.modeled_gap]);
  for(const e of sensitivity.envelope)ys.push(e.low,e.high);
  let yMin=Math.min(-.4,...ys),yMax=Math.max(.4,...ys),pad=(yMax-yMin)*.1;yMin-=pad;yMax+=pad;
  const {x,y,svg,box}=chartBase(rows,14,state.objective.horizon,yMin,yMax);
  const band=sensitivity.envelope.map((r,i)=>`${i?'L':'M'}${x(r.lap)} ${y(r.low)}`).join(' ')+sensitivity.envelope.slice().reverse().map(r=>`L${x(r.lap)} ${y(r.high)}`).join(' ')+'Z';
  $('gap-chart').innerHTML='<title>Historical and modeled end-of-lap gaps with assumed scenario envelope</title>'+svg+
    `<path d="${band}" fill="#b7abfd" opacity=".16"/><path d="${line(rows,x,y,'lap','observed_gap')}" fill="none" stroke="#a4b2b6" stroke-width="1.6" stroke-dasharray="4 4"/><path d="${line(rows,x,y,'lap','modeled_gap')}" fill="none" stroke="#c5f96a" stroke-width="2.2"/><circle cx="${x(rows.at(-1).lap)}" cy="${y(rows.at(-1).modeled_gap)}" r="4" fill="#c5f96a"/>`+svgText(box.r,211,'LAP','text-anchor="end"');
}
function updateExploration(rows,sensitivity){
  state.rows=rows;state.sensitivity=sensitivity;const last=rows.at(-1),duration=state.objective.tool==='search_pit_duration';
  $('change-value').textContent=duration?`${state.change.toFixed(3)} s`:`Lap ${state.change}`;
  $('checkpoint-gap').textContent=`${signed(last.modeled_gap)} s`;$('checkpoint-label').textContent=`modeled gap · end of lap ${state.objective.horizon}`;
  const pass=last.modeled_gap<=-state.objective.margin+1e-9;
  $('outcome-state').textContent=pass?'OBJECTIVE MET IN THIS MODEL':'OBJECTIVE NOT MET';
  $('outcome-copy').textContent=`${last.modeled_gap<0?'Leclerc crosses earlier':'Leclerc crosses later'} by ${Math.abs(last.modeled_gap).toFixed(3)} s at this checkpoint. Required lead: ${state.objective.margin.toFixed(2)} s. This is a conditional modeled outcome.`;
  const percent=Math.round(sensitivity.scenario_success_fraction*100);$('success').textContent=`${percent}%`;$('success-bar').style.width=percent+'%';
  let grid='<div>NET SLOPE ×</div><div>Hard −0.5 s/lap</div><div>Fitted pace</div><div>Hard +0.5 s/lap</div>';
  for(const d of [.5,1,1.5]){grid+=`<div class="row-label">${d.toFixed(1)}× degradation</div>`;for(const p of [-.5,0,.5]){const r=sensitivity.scenarios.find(s=>s.degradation===d&&s.compound_offset===p);grid+=`<div class="${r.achieves?'pass':'fail'}" title="${r.achieves?'Meets':'Does not meet'} the required modeled lead">${signed(r.gap)} s ${r.achieves?'✓':'·'}</div>`;}}
  $('sensitivity-grid').innerHTML=grid;
  $('observation-rows').innerHTML=rows.map(r=>{const o=state.data.observations.find(s=>s.lap===r.lap);return `<tr><td>${r.lap}</td><td>${o.leclerc.toFixed(3)}</td><td>${o.sainz.toFixed(3)}</td><td>${signed(r.observed_gap)}</td><td>${signed(r.modeled_gap)}</td></tr>`;}).join('');
  drawBranch(rows);drawThreshold();drawGap();
}
function renderResult(result){
  state.result=result;state.objective=result.objective;state.change=result.selected_change;const duration=result.objective.tool==='search_pit_duration',feasible=result.minimum_change!==null;
  $('analysis-badge').textContent=result.agent_mode==='vertex'?'AGENT TOOL RESULT':'REFERENCE ANALYSIS';
  $('minimum').textContent=feasible?(duration?result.minimum_change.toFixed(3):Math.abs(result.minimum_change-20)):'None';
  $('minimum-unit').textContent=feasible?(duration?'s shorter':`lap${Math.abs(result.minimum_change-20)===1?'':'s'} ${result.minimum_change<20?'earlier':result.minimum_change>20?'later':'changed'}`):'in bounds';
  $('result-description').textContent=feasible?(duration?`Computed feasible threshold · ${result.tolerance_seconds.toFixed(3)} s search tolerance. Tie alone: ${result.tie_saving.toFixed(3)} s.`:`Pit on lap ${result.minimum_change} instead of lap 20. All supported integer candidates checked.`):'No supported candidate achieves this lead. The search does not extrapolate outside its bounds.';
  const slider=$('change');slider.min=duration?0:result.objective.min_pit_lap;slider.max=duration?result.objective.max_reduction:Math.min(result.objective.max_pit_lap,result.objective.horizon-1);slider.step=duration?.001:1;slider.value=state.change;
  $('change-label').textContent=duration?'Pit-lane time saved':'Modeled pit lap';slider.setAttribute('aria-label',$('change-label').textContent);
  $('range-left').textContent=duration?'Historical · no change':`Lap ${slider.min}`;$('range-right').textContent=duration?`${Number(slider.max).toFixed(2)} s shorter`:`Lap ${slider.max}`;
  $('curve-unit').textContent=duration?'SECONDS SAVED':'INTEGER PIT LAPS';$('snap').disabled=!feasible;
  $('critic-provider').textContent=result.critic.provider==='Vertex AI'?'GEMINI CRITIC':'MODEL-LIMIT CHECKLIST';
  $('critic-list').innerHTML=result.critic.caveats.map(c=>`<li>${safe(c)}</li>`).join('');
  $('critic-status').textContent=result.critic.provider==='Vertex AI'?`Independent critic of the searched minimum: ${result.critic.assessment}. Model: ${result.critic.model}.`:result.critic.unavailable?'Gemini critic unavailable. The deterministic checklist is shown.':'Reference analysis: Gemini was not run. The deterministic checklist is shown.';
  updateExploration(result.trajectory,result.sensitivity);
}
async function explore(){
  const version=++state.exploreVersion,obj={...state.objective},change=Number($('change').value);state.change=change;
  $('change-value').textContent=obj.tool==='search_pit_duration'?`${change.toFixed(3)} s`:`Lap ${change}`;
  try{const data=await jsonRequest('/api/explore',{objective:obj,change});if(version!==state.exploreVersion)return;updateExploration(data.trajectory,data.sensitivity);}catch(e){if(version===state.exploreVersion)toast(e.message);}
}
async function run(){
  if(state.busy)return;setBusy(true);++state.exploreVersion;
  $('progress').hidden=false;$('progress').classList.remove('done');$('progress-events').replaceChildren();$('candidate-rows').replaceChildren();$('candidate-details').hidden=true;$('progress-title').textContent='Running analytical tools';
  try{
    const res=await fetch('/api/analyze',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({objective:state.planObjective,reference:state.reference})});
    if(!res.ok){const error=await res.json();throw new Error(error.error);}
    const reader=res.body.getReader(),decoder=new TextDecoder();let buffer='',completed=false;
    while(true){const chunk=await reader.read();if(chunk.done)break;buffer+=decoder.decode(chunk.value,{stream:true});let boundary;while((boundary=buffer.indexOf('\n\n'))>=0){const block=buffer.slice(0,boundary);buffer=buffer.slice(boundary+2);if(!block.startsWith('data: '))continue;const event=JSON.parse(block.slice(6));
      if(event.stage==='complete'){renderResult(event.result);completed=true;}
      else if(event.stage==='error')throw new Error(event.message);
      else{const li=document.createElement('li');li.textContent=event.message;$('progress-events').append(li);if(event.stage==='search'&&event.trace){$('candidate-details').hidden=false;$('candidate-rows').innerHTML=event.trace.map(row=>`<tr><td>${state.planObjective.tool==='search_pit_duration'?Number(row.change).toFixed(3)+' s saved':'Pit lap '+row.change}</td><td>${signed(row.gap)} s</td><td>${row.achieves?'Met':'Not met'}</td></tr>`).join('');}}
    }}
    if(!completed)throw new Error('Analysis stream ended before a complete result.');
    $('progress').classList.add('done');$('progress-title').textContent='Search complete · conclusion challenged';status(state.reference?'Reference tools completed. Gemini was not run.':'Agent analysis complete. Inspect the assumptions and critic.');
  }catch(e){$('progress-title').textContent='Analysis could not complete';status(e.message,true);toast(e.message);}finally{setBusy(false);}
}
async function interpretObjective(){
  if(state.busy)return;setBusy(true);status('Interpreting with Gemini on Vertex AI…');
  try{const plan=await jsonRequest('/api/interpret',{prompt:$('objective').value});
    if(!plan.supported){status(plan.reason,true);state.planValid=false;return;}
    showPlan(plan.objective,false);$('interpretation').textContent=plan.interpretation;status('Review the interpreted objective, then run the search.');
  }catch(e){status(e.message,true);toast(e.message);}finally{setBusy(false);}
}
async function referenceMode(mode){
  if(!state.data||state.busy)return;setMode(mode);const obj={...state.data.default_objective,tool:mode==='duration'?'search_pit_duration':'search_pit_timing'};showPlan(obj,true);status('Reference objective selected. Run the tools or interpret your own request.');await run();
}
$('interpret').addEventListener('click',interpretObjective);$('run').addEventListener('click',run);
$('duration-mode').addEventListener('click',()=>referenceMode('duration'));$('timing-mode').addEventListener('click',()=>referenceMode('timing'));
for(const button of document.querySelectorAll('[data-prompt]'))button.addEventListener('click',()=>{const kind=button.dataset.prompt;$('objective').value=prompts[kind];state.planValid=false;$('run').disabled=true;setMode(kind==='duration'?'duration':'timing',false);status('Suggested request selected. Interpret it to create an agent plan.');});
$('objective').addEventListener('input',()=>{state.planValid=false;status('Objective edited. Interpret it before running a new agent analysis.');$('run').disabled=true;});
$('change').addEventListener('input',()=>{clearTimeout(sliderTimer);sliderTimer=setTimeout(explore,65);});
$('change').addEventListener('change',()=>{clearTimeout(sliderTimer);explore();});
$('snap').addEventListener('click',()=>{if(state.result.minimum_change===null)return;$('change').value=state.result.minimum_change;explore();});
for(const id of ['method-button','method-inline'])$(id).addEventListener('click',()=>$('method-dialog').showModal());$('close-method').addEventListener('click',()=>$('method-dialog').close());
$('download').addEventListener('click',()=>{const artifact={...state.result,explored_change:state.change,explored_trajectory:state.rows,explored_sensitivity:state.sensitivity,sources:state.data.sources};const url=URL.createObjectURL(new Blob([JSON.stringify(artifact,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='butterfly-lap-analysis.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});
async function start(){
  try{const [data,result]=await Promise.all([jsonRequest('/api/dataset'),jsonRequest('/api/reference')]);state.data=data;showPlan(result.objective,true);renderResult(result);
    $('source-links').innerHTML=data.sources.map(s=>`<a href="${safe(s.url)}" target="_blank" rel="noreferrer">${safe(s.label)} ↗</a>`).join('');
    const v=data.validation;$('validation-metrics').innerHTML=`<div><strong>${v.baseline_max_error_seconds.toFixed(3)} s</strong><span>identity baseline error</span></div><div><strong>${v.heldout_mae_seconds.toFixed(3)} s</strong><span>held-out lap MAE · 9 laps</span></div><div><strong>${v.heldout_max_absolute_error_seconds.toFixed(3)} s</strong><span>largest held-out error</span></div>`;
  }catch(e){status('The reference data could not load. Please refresh.',true);toast(e.message);}
}
start();
window.addEventListener('resize',()=>{if(state.rows)drawBranch(state.rows);});
