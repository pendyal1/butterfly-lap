'use strict';
const $ = id => document.getElementById(id);
const state = {data:null,result:null,objective:null,planObjective:null,planValid:true,reference:true,change:0,exploreVersion:0,busy:false,session:null,selectionVersion:0,dataBusy:false};
const prompts = {
  duration:'How much shorter would Leclerc’s pit-lane time need to be to cross ahead of Sainz by the end of lap 24?',
  timing:'Within laps 18–22, what is the smallest change to Leclerc’s pit lap that puts him ahead of Sainz at the end of lap 24?',
  robustness:'Find the smallest pit-lap change for Leclerc to cross ahead of Sainz by lap 24. Does it survive a different tyre-degradation assumption?'
};
const signed = (value,digits=3) => `${value>=0?'+':'−'}${Math.abs(value).toFixed(digits)}`;
const safe = value => String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pitLap=()=>state.data?.observed_pit_lap??20;
const driverName=()=>state.data?.driver??'Leclerc';
const rivalName=()=>state.data?.rival??'Sainz';
function refreshPrompts(){const a=driverName(),b=rivalName(),o=state.data.default_objective;prompts.duration=`How much shorter would ${a}’s pit-lane time need to be to cross ahead of ${b} by the end of lap ${o.horizon}?`;prompts.timing=`Within laps ${o.min_pit_lap}–${o.max_pit_lap}, what is the smallest change to ${a}’s pit lap that puts them ahead of ${b} at the end of lap ${o.horizon}?`;prompts.robustness=`${prompts.timing} Does it survive a different tyre-degradation assumption?`;}
let toastTimer, sliderTimer;
function toast(message){$('toast').textContent=message;$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,5000);}
function status(message,error=false){$('agent-status').textContent=message;$('agent-status').classList.toggle('error',error);}
async function jsonRequest(url,body){
  const res=await fetch(url,{method:body?'POST':'GET',headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined});
  const data=await res.json();if(!res.ok)throw new Error(data.error||'Request could not complete.');return data;
}
function setBusy(value){state.busy=value;document.querySelector('.objective-panel').setAttribute('aria-busy',String(value));$('objective').disabled=value||!state.data;for(const id of ['interpret','duration-mode','timing-mode','change'])$(id).disabled=value;$('run').disabled=value||!state.planValid; if(state.data?.audit){$('duration-mode').disabled=value||!state.data.audit.capabilities.search_pit_duration.supported;$('timing-mode').disabled=value||!state.data.audit.capabilities.search_pit_timing.supported;} syncSelectors();$('snap').disabled=value||!state.result||state.result.minimum_change===null;$('export-evidence').disabled=value||!state.result;for(const b of document.querySelectorAll('[data-prompt]'))b.disabled=value||!state.data;for(const b of document.querySelectorAll('[data-rival]'))b.disabled=value;Journey.busy(value);}
function setMode(mode,replacePrompt=true){
  const duration=mode==='duration';$('duration-mode').classList.toggle('active',duration);$('timing-mode').classList.toggle('active',!duration);
  $('duration-mode').setAttribute('aria-pressed',String(duration));$('timing-mode').setAttribute('aria-pressed',String(!duration));
  if(replacePrompt)$('objective').value=prompts[mode];
}
function showPlan(obj,reference){
  state.planObjective=obj;state.planValid=true;state.reference=reference;
  const duration=obj.tool==='search_pit_duration';setMode(duration?'duration':'timing',false);
  $('plan-label').textContent=reference?'PRESET OBJECTIVE · REVIEW BEFORE SEARCH':'AI INTERPRETATION · REVIEW BEFORE SEARCH';
  $('interpretation').textContent=`Find the smallest ${duration?'total pit-lane time saving':`pit-lap change from lap ${pitLap()}`} so ${driverName()} crosses the end of lap ${obj.horizon} at least ${obj.margin.toFixed(2)} s before ${rivalName()}. The rival’s observed actions stay fixed.`;
  $('plan-horizon').textContent=`End of lap ${obj.horizon}`;
  $('plan-bound').textContent=duration?`0–${obj.max_reduction.toFixed(2)} s saved`:`Laps ${obj.min_pit_lap}–${Math.min(obj.max_pit_lap,obj.horizon-1)}`;
  $('run').textContent=reference?'Approve plan & run reference tools':'Approve plan & start search';$('run').disabled=false;$('plan').hidden=false;
}
function svgText(x,y,text,extra=''){return `<text x="${x}" y="${y}" fill="#a4b2b6" font-size="11" ${extra}>${safe(text)}</text>`;}
function drawBranch(rows){
  const last=rows.at(-1),obj=state.objective,duration=obj.tool==='search_pit_duration';
  const candidate=duration?pitLap():state.change;
  if(window.matchMedia('(max-width:560px)').matches){
    $('branch').setAttribute('viewBox','0 0 340 160');
    $('branch').innerHTML=`<title>Historical and conditional modeled crossing gaps, lap ${obj.horizon}</title><path d="M15 57H325" fill="none" stroke="#819198" stroke-width="2"/><path d="M15 57H105C150 57 155 116 205 116H325" fill="none" stroke="#c5f96a" stroke-width="2.3"/><circle cx="105" cy="57" r="4" fill="#111b20" stroke="#b7abfd" stroke-width="2"/><circle cx="325" cy="57" r="4" fill="#a4b2b6"/><circle cx="325" cy="116" r="4" fill="#c5f96a"/>${svgText(15,24,`OBSERVED · PIT LAP ${pitLap()}`)}${svgText(325,44,`${signed(last.observed_gap)} s`,'text-anchor="end"')}${svgText(15,148,duration?`MODELED · ${state.change.toFixed(3)} s SAVED`:`MODELED · PIT LAP ${candidate}`)}${svgText(325,101,`${signed(last.modeled_gap)} s`,'text-anchor="end"')}`;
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
  ${svgText(22,34,'OBSERVED')}${svgText(303,34,`PIT LAP ${pitLap()} · ${state.data.pit_lane_seconds?.toFixed(1)??"?"} s IN LANE`)}${svgText(722,53,`${signed(last.observed_gap)} s`,'text-anchor="end"')}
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
  const {x,y,svg,box}=chartBase(rows,rows[0].lap,state.objective.horizon,yMin,yMax);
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
  $('outcome-copy').textContent=`${last.modeled_gap<0?`${driverName()} crosses earlier`:`${driverName()} crosses later`} by ${Math.abs(last.modeled_gap).toFixed(3)} s at this checkpoint. Required lead: ${state.objective.margin.toFixed(2)} s. This is a conditional modeled outcome.`;
  const percent=Math.round(sensitivity.scenario_success_fraction*100);$('success').textContent=`${percent}%`;$('success-bar').style.width=percent+'%';
  const compound=safe(state.data.compounds?.[1]||'Post-stop');
  let grid=`<div>NET SLOPE ×</div><div>${compound} −0.5 s/lap</div><div>Fitted pace</div><div>${compound} +0.5 s/lap</div>`;
  for(const d of [.5,1,1.5]){grid+=`<div class="row-label">${d.toFixed(1)}× degradation</div>`;for(const p of [-.5,0,.5]){const r=sensitivity.scenarios.find(s=>s.degradation===d&&s.compound_offset===p);grid+=`<div class="${r.achieves?'pass':'fail'}" title="${r.achieves?'Meets':'Does not meet'} the required modeled lead">${signed(r.gap)} s ${r.achieves?'✓':'·'}</div>`;}}
  $('sensitivity-grid').innerHTML=grid;
  $('observation-rows').innerHTML=rows.map(r=>{const o=state.data.observations.find(s=>s.lap===r.lap);return `<tr><td>${r.lap}</td><td>${o.leclerc.toFixed(3)}</td><td>${o.sainz.toFixed(3)}</td><td>${signed(r.observed_gap)}</td><td>${signed(r.modeled_gap)}</td></tr>`;}).join('');
  $('challenge-context').textContent=`Reviewing ${state.objective.tool==='search_pit_duration'?state.change.toFixed(3)+' s saved':'pit lap '+state.change}. Return to the result to explore another intervention.`;
  drawBranch(rows);drawThreshold();drawGap();
}
function renderResult(result){
  state.result=result;state.objective=result.objective;state.change=result.selected_change;const duration=result.objective.tool==='search_pit_duration',feasible=result.minimum_change!==null;
  $('analysis-badge').textContent=result.agent_mode==='vertex'?'AGENT TOOL RESULT':'REFERENCE ANALYSIS';
  $('minimum').textContent=feasible?(duration?result.minimum_change.toFixed(3):Math.abs(result.minimum_change-pitLap())):'None';
  $('minimum-unit').textContent=feasible?(duration?'s shorter':`lap${Math.abs(result.minimum_change-pitLap())===1?'':'s'} ${result.minimum_change<pitLap()?'earlier':result.minimum_change>pitLap()?'later':'changed'}`):'in bounds';
  $('result-description').textContent=feasible?(duration?`Computed feasible threshold · ${result.tolerance_seconds.toFixed(3)} s search tolerance. Tie alone: ${result.tie_saving.toFixed(3)} s.`:`Pit on lap ${result.minimum_change} instead of lap ${pitLap()}. All supported integer candidates checked.`):'No supported candidate achieves this lead. The search does not extrapolate outside its bounds.';
  const slider=$('change');slider.min=duration?0:result.objective.min_pit_lap;slider.max=duration?result.objective.max_reduction:Math.min(result.objective.max_pit_lap,result.objective.horizon-1);slider.step=duration?.001:1;slider.value=state.change;
  $('change-label').textContent=duration?'Pit-lane time saved':'Modeled pit lap';slider.setAttribute('aria-label',$('change-label').textContent);
  $('range-left').textContent=duration?'Historical · no change':`Lap ${slider.min}`;$('range-right').textContent=duration?`${Number(slider.max).toFixed(2)} s shorter`:`Lap ${slider.max}`;
  $('curve-unit').textContent=duration?'SECONDS SAVED':'INTEGER PIT LAPS';$('snap').disabled=!feasible;
  $('critic-provider').textContent=result.critic.provider==='Vertex AI'?'GEMINI CRITIC':'MODEL-LIMIT CHECKLIST';
  $('critic-summary').textContent=result.critic.provider==='Vertex AI'?`Review of searched minimum: ${result.critic.assessment}.`:result.critic.unavailable?'Gemini critic unavailable; read the model-limit checklist.':'Reference checklist available; Gemini was not run.';
  $('critic-list').innerHTML=result.critic.caveats.map(c=>`<li>${safe(c)}</li>`).join('');
  $('critic-status').textContent=result.critic.provider==='Vertex AI'?`Independent critic of the searched minimum: ${result.critic.assessment}. Model: ${result.critic.model}.`:result.critic.unavailable?'Gemini critic unavailable. The deterministic checklist is shown.':'Reference analysis: Gemini was not run. The deterministic checklist is shown.';
  renderModeling(result.modeling);
  updateExploration(result.trajectory,result.sensitivity);
}
const modelNames={stint_linear:'Simple stint regression',ridge_linear:'Multivariable ridge',ridge_quadratic:'Nonlinear tyre-age ridge'};
function renderModeling(report){
  $('model-panel').hidden=!report;if(!report)return;
  $('model-provider').textContent=report.provider==='Vertex AI specialist'?'GEMINI MODELING SPECIALIST':report.status==='not_needed'?'DIRECT TIMING TOOL':report.unavailable?'SPECIALIST UNAVAILABLE':'PYTHON MODEL COMPARISON';
  $('model-choice').textContent=report.status==='not_needed'?'This calculation keeps the observed pace.':`${modelNames[report.selected]||report.selected} selected`;
  $('model-reason').textContent=report.reason||(report.unavailable?'The modeling specialist was unavailable. The checked simple model is retained.':report.selected==='stint_linear'?'The simple model remains available when richer regressions lack sufficient evidence of improvement.':'This model passed the numerical eligibility checks. Inspect its errors and assumptions before trusting the branch.');
  $('model-comparison').hidden=!report.candidates;if(!report.candidates)return;
  const metric=x=>x===null||x===undefined?'insufficient data':x.toFixed(3);
  $('model-rows').innerHTML=report.candidates.map(c=>`<tr><td>${safe(modelNames[c.model])}</td><td>${metric(c.selection.mae)}</td><td>${metric(c.test.mae)}</td><td title="${safe(c.reason)}">${c.model===report.selected?'Selected':c.eligible?'Eligible':'Retained for comparison'}</td></tr>`).join('');
  const selected=report.candidates.find(c=>c.model===report.selected);
  $('model-features').textContent=`${report.clean_field_laps} clean whole-field laps. Inputs: ${selected.features.join(', ')}. Unavailable or constant optional inputs: ${report.missing_or_constant_features.join(', ')||'none'}.`;
  $('model-validation-scope').textContent=report.validation_scope+' '+report.selection_rule;
  const interval=report.interval;
  $('model-interval').textContent=interval?.half_width_seconds!==null&&interval?.half_width_seconds!==undefined?`90% empirical lap-pace band: ±${interval.half_width_seconds.toFixed(3)} s; ${interval.calibration_laps} calibration laps; observed final-test coverage ${Math.round(interval.test_coverage*100)}% across ${interval.test_laps} laps. ${interval.warning}`:'Insufficient chronological holdout laps for an empirical residual band.';
  $('model-folds').innerHTML=selected.folds.map(f=>`<tr><td>${safe(f.role)} · stint ${f.stint}</td><td>${f.train_max_lap??'Unavailable'}</td><td>${f.test_min_lap}–${f.test_max_lap}</td><td>${metric(f.mae)}</td><td>${metric(f.rmse)}</td></tr>`).join('');
  $('model-warnings').innerHTML=report.warnings.map(w=>`<li>${safe(w)}</li>`).join('');
  const points=[...selected.selection_predictions,...selected.test_predictions].sort((a,b)=>a.lap-b.lap);
  $('pace-chart').hidden=!points.length;
  if(points.length){const vals=points.flatMap(p=>[p.observed,p.predicted]);const {x,y,svg,box}=chartBase(points,points[0].lap,points.at(-1).lap,Math.min(...vals)-.3,Math.max(...vals)+.3);$('pace-chart').innerHTML='<title>Chronological backtest observations and predictions, seconds per lap</title>'+svg.replace('GAP · SECONDS','LAP TIME · SECONDS')+points.map(p=>`<circle cx="${x(p.lap)}" cy="${y(p.observed)}" r="3" fill="#a4b2b6"/><circle cx="${x(p.lap)}" cy="${y(p.predicted)}" r="3" fill="#c5f96a"/>`).join('')+svgText(box.r,211,'LAP','text-anchor="end"');}
}
async function explore(){
  const version=++state.exploreVersion,obj={...state.objective},change=Number($('change').value);state.change=change;
  $('change-value').textContent=obj.tool==='search_pit_duration'?`${change.toFixed(3)} s`:`Lap ${change}`;
  try{const data=await jsonRequest('/api/explore',{objective:obj,change});if(version!==state.exploreVersion)return;updateExploration(data.trajectory,data.sensitivity);}catch(e){if(version===state.exploreVersion)toast(e.message);}
}
async function run(){
  if(state.busy||!state.planValid)return;setBusy(true);++state.exploreVersion;Journey.searching();
  $('search-error').hidden=true;$('search-error').textContent='';$('progress').hidden=false;$('progress').classList.remove('done','idle');$('progress-events').replaceChildren();$('candidate-rows').replaceChildren();$('candidate-details').hidden=true;$('progress-title').textContent='Running analytical tools';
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
    $('progress').classList.add('done');$('progress-title').textContent='Search complete · conclusion challenged';status(state.reference?'Reference tools completed. Gemini was not run.':'Agent analysis complete. Inspect the assumptions and critic.');Journey.complete();
  }catch(e){$('progress-title').textContent='Analysis could not complete';$('search-error').textContent=e.message;$('search-error').hidden=false;status(e.message,true);toast(e.message);Journey.fail();}finally{setBusy(false);}
}
async function interpretObjective(){
  if(state.busy)return;Journey.invalidate();setBusy(true);status('Interpreting with Gemini on Vertex AI…');
  try{const plan=await jsonRequest('/api/interpret',{prompt:$('objective').value,race:state.data.id});
    if(plan.data_audit){renderAudit(plan.data_audit);$('audit-badge').textContent='AI INSPECTED DATA';}
    if(!plan.supported){status(plan.reason,true);state.planValid=false;return;}
    showPlan(plan.objective,false);$('interpretation').textContent=plan.interpretation;status('Review the interpreted objective, then run the search.');Journey.plan();
  }catch(e){status(e.message,true);toast(e.message);}finally{setBusy(false);}
}
function referenceMode(mode){
  if(!state.data||state.busy||!state.data.audit.capabilities[mode==='duration'?'search_pit_duration':'search_pit_timing'].supported)return;
  setMode(mode);state.planValid=false;$('run').disabled=true;Journey.invalidate();status('Intervention selected. Interpret your question or review the inspected default.');
}
$('use-reference-plan').addEventListener('click',()=>{
  if(!state.data||state.busy)return;
  const timing=$('timing-mode').getAttribute('aria-pressed')==='true';
  showPlan({...state.data.default_objective,tool:timing?'search_pit_timing':'search_pit_duration'},true);
  Journey.plan();
});
$('interpret').addEventListener('click',interpretObjective);$('run').addEventListener('click',run);
$('duration-mode').addEventListener('click',()=>referenceMode('duration'));$('timing-mode').addEventListener('click',()=>referenceMode('timing'));
for(const button of document.querySelectorAll('[data-prompt]'))button.addEventListener('click',()=>{const kind=button.dataset.prompt;$('objective').value=prompts[kind];state.planValid=false;$('run').disabled=true;Journey.invalidate();setMode(kind==='duration'?'duration':'timing',false);status('Suggested request selected. Interpret it to create an agent plan.');});
$('objective').addEventListener('input',()=>{state.planValid=false;Journey.invalidate();status('Objective edited. Interpret it before running a new agent analysis.');$('run').disabled=true;});
$('change').addEventListener('input',()=>{clearTimeout(sliderTimer);sliderTimer=setTimeout(explore,65);});
$('change').addEventListener('change',()=>{clearTimeout(sliderTimer);explore();});
$('snap').addEventListener('click',()=>{if(state.result.minimum_change===null)return;$('change').value=state.result.minimum_change;explore();});
for(const id of ['method-button','method-inline'])$(id).addEventListener('click',()=>$('method-dialog').showModal());$('close-method').addEventListener('click',()=>$('method-dialog').close());
function downloadAnalysis(){if(!state.result||state.busy)return;const artifact={...state.result,explored_change:state.change,explored_trajectory:state.rows,explored_sensitivity:state.sensitivity,sources:state.data.sources};const url=URL.createObjectURL(new Blob([JSON.stringify(artifact,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='what-if-analysis.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
for(const id of ['download','export-evidence','finish-experiment'])$(id).addEventListener('click',downloadAnalysis);
$('trace-button').addEventListener('click',()=>{
  if(!Journey.hasResult&&!Journey.hasTrace)return;
  if(!Journey.hasTrace){
    $('progress').hidden=false;$('progress').classList.add('idle');$('progress-title').textContent='No agent search has run for this selection';
    const item=document.createElement('li');item.textContent='This example result uses Python only. Edit the question, review the plan, then start a search to inspect its actual tool calls.';$('progress-events').replaceChildren(item);
  }
  Journey.openTrace();$('progress-title').focus({preventScroll:true});
});
document.addEventListener('journeystagechange',()=>{if(state.rows&&state.objective){drawBranch(state.rows);drawThreshold();drawGap();}});
$('result-charts').addEventListener('toggle',()=>{if($('result-charts').open&&state.result){drawThreshold();drawGap();}});
function renderAudit(audit){
  $('data-report').innerHTML=Object.entries(audit.capabilities).map(([tool,c])=>`<div class="audit-card ${c.supported?'':'blocked'}"><strong>${tool==='search_pit_duration'?'Pit duration':'Pit timing'} · ${c.supported?'available':'unavailable'}</strong>${c.supported?'Observed data passes this model’s prerequisites.':c.reasons.map(safe).join('<br>')}</div>`).join('')+`<div class="audit-meta">Source: ${safe(audit.provider)} · observed stop lap ${audit.pit_lap} · checkpoints ${audit.available_checkpoints.join(', ')||'none'}${audit.counts?` · clean laps ${audit.counts.pre_clean_laps} before / ${audit.counts.post_clean_laps} after · ${audit.counts.heldout_laps} held out`:''}<br>${audit.validation?.heldout_mae_seconds!==null&&audit.validation?.heldout_mae_seconds!==undefined?`Held-out clean-pace MAE: ${audit.validation.heldout_mae_seconds.toFixed(3)} s · not alternate-strategy accuracy.<br>`:''}${audit.source_sha256?`Snapshot SHA-256: ${safe(audit.source_sha256)}<br>`:''}${(audit.warnings||[]).map(safe).join(' ')}</div>`;
}
function applyDataset(data,result){
  state.data=data;refreshPrompts();renderAudit(data.audit);$('audit-badge').textContent=data.id==='monza-2023-v1'?'BENCHMARK':'OBSERVATIONS CHECKED';
  $('card-year').textContent=data.year;$('card-title').textContent=data.race;$('card-pair').textContent=`${data.driver} relative to ${data.rival}`;$('card-circuit').textContent='PIT WINDOW · SCHEMATIC';$('card-date').textContent=data.date;
  $('gap-subtitle').textContent=`Positive: ${data.driver_code} later · negative: ${data.driver_code} earlier`;$('obs-driver').textContent=`${data.driver_code} lap`;$('obs-rival').textContent=`${data.rival_code} lap`;
  $('source-links').innerHTML=data.sources.map(s=>`<a href="${safe(s.url)}" target="_blank" rel="noreferrer">${safe(s.label)} ↗</a>`).join('');
  const v=data.validation,metric=x=>x===null||x===undefined?'unavailable':`${x.toFixed(3)} s`;
  $('validation-metrics').innerHTML=`<div><strong>${metric(v.baseline_max_error_seconds)}</strong><span>identity baseline error</span></div><div><strong>${metric(v.heldout_mae_seconds)}</strong><span>held-out lap MAE · ${v.heldout.length} laps</span></div><div><strong>${metric(v.heldout_max_absolute_error_seconds)}</strong><span>largest held-out error</span></div>`;
  $('objective').value=prompts.duration;$('progress').hidden=false;$('plan').hidden=!result;
  if(result){showPlan(result.objective,true);renderResult(result);$('objective').value=result.objective.tool==='search_pit_duration'?prompts.duration:prompts.timing;}
  else{state.planValid=false;status('This stop does not support either local model. Review the data report or choose another stop.');}
  state.planValid=false;Journey.select(data,!!result);setBusy(false);$('interpret').disabled=!result;
}
function syncSelectors(){
  $('field-driver').hidden=!state.session&&!state.data;
  $('field-pit-stop').hidden=!$('driver').value;
  $('field-rival').hidden=!$('driver').value||!$('pit-stop').value||(!state.rivals&&!state.data);
  $('data-details').hidden=!state.data?.audit;
  $('replay-preview').hidden=!state.session||!$('driver').value;
  const locked=state.busy;
  $('season').disabled=locked;$('race').disabled=locked||!$('race').options.length;
  $('driver').disabled=locked||!state.session;$('pit-stop').disabled=locked||!$('pit-stop').value;
  $('rival').disabled=locked||!(state.rivals?.eligible.length);
  for(const id of ['reference-case','load-session','inspect-case'])$(id).disabled=locked;
}
function clearSelection(message){
  Journey.reset();
  state.data=null;state.result=null;state.objective=null;++state.exploreVersion;state.planValid=false;$('objective').disabled=true;$('objective').value='';$('objective').placeholder='Choose a race, driver and eligible rival to ask a precise what-if.';for(const b of document.querySelectorAll('[data-prompt]'))b.disabled=true;
  for(const id of ['duration-mode','timing-mode','snap','run','interpret','export-evidence'])$(id).disabled=true;
  $('plan').hidden=true;$('progress').hidden=false;$('audit-badge').textContent='AWAITING DATA';$('data-report').replaceChildren();$('data-status').textContent=message;
}
function dataBusy(value){state.dataBusy=value;Journey.loading(value);document.querySelector('.selection-panel').setAttribute('aria-busy',String(value));syncSelectors();}
function resetDrivers(){state.session=null;state.rivals=null;$('driver').innerHTML='<option value="">Choose a driver</option>';$('pit-stop').innerHTML='<option value="">Choose a driver first</option>';$('rival').innerHTML='<option value="">Choose a driver first</option>';$('rival-choices').replaceChildren();$('blocked-drivers').hidden=true;}
function updateStops(){const d=state.session?.drivers.find(d=>d.number===Number($('driver').value));$('pit-stop').innerHTML=(d?.stops||[]).map(n=>`<option value="${n}">Lap ${n}</option>`).join('')||'<option value="">No observed stop</option>';}
function selection(){return {year:Number($('season').value),round:Number($('race').value),driver:Number($('driver').value),pit_lap:Number($('pit-stop').value)};}
async function loadCalendar(){
  const version=++state.selectionVersion;++state.replayVersion;clearSelection('Loading the historical race calendar…');resetDrivers();Replay.clear();dataBusy(true);
  $('race').innerHTML='<option value="">Loading calendar…</option>';
  try{const data=await jsonRequest(`/api/catalog?year=${$('season').value}`);if(version!==state.selectionVersion)return;
    $('race').innerHTML='<option value="">Choose a Grand Prix</option>'+data.races.filter(r=>r.completed).map(r=>`<option value="${r.round}">${safe(r.name)} · ${safe(r.date)}</option>`).join('');$('data-status').textContent='Choose a completed Grand Prix. Its timing data will load automatically.';
  }catch(e){if(version===state.selectionVersion){$('race').innerHTML='<option value="">Calendar unavailable</option>';$('data-status').textContent=e.message;toast(e.message);}}
  finally{if(version===state.selectionVersion)dataBusy(false);}
}
async function loadSession(){
  const version=++state.selectionVersion;++state.replayVersion;clearSelection('Loading timing, stints and track conditions. A new race can take a minute…');resetDrivers();Replay.clear();if(!$('race').value){syncSelectors();return;}dataBusy(true);
  try{const data=await jsonRequest('/api/session',selection());if(version!==state.selectionVersion)return;state.session=data;$('replay-title').textContent=`${data.name} · ${data.year}`;
    $('driver').innerHTML='<option value="">Choose your driver</option>'+data.drivers.map(d=>`<option value="${d.number}" ${!d.stops.length?'disabled':''}>${safe(d.name)} · ${safe(d.code)}${!d.stops.length?' · no recorded stop':''}</option>`).join('');
    $('data-status').textContent=`${data.name} · ${data.year} loaded via ${data.provider}. Choose your driver; we’ll show eligible rivals and their pit window.`;
  }catch(e){if(version===state.selectionVersion){$('data-status').textContent=e.message;toast(e.message);}}
  finally{if(version===state.selectionVersion)dataBusy(false);}
}
function renderRivals(report){
  state.rivals=report;$('rival').innerHTML=report.eligible.length?report.eligible.map(d=>`<option value="${d.number}">${safe(d.name)} · ${d.tools.length===2?'both tools':'pit duration'}</option>`).join(''):'<option value="">No eligible rivals at this stop</option>';
  $('rival-choices').innerHTML=report.eligible.map(d=>`<button class="rival-chip" data-rival="${d.number}" aria-pressed="false"><strong>${safe(d.code)}</strong> ${safe(d.name)} <span>${d.tools.length===2?'Duration + timing':'Duration'}</span></button>`).join('');
  $('blocked-drivers').hidden=!report.blocked.length;$('blocked-driver-list').innerHTML=report.blocked.map(d=>`<li><strong>${safe(d.name)}</strong>: ${d.reasons.map(safe).join(' ')}</li>`).join('');
}
function markRival(){const number=Number($('rival').value);for(const b of document.querySelectorAll('[data-rival]'))b.setAttribute('aria-pressed',String(Number(b.dataset.rival)===number));Replay.select(Number($('driver').value),number,state.rivals?.eligible.map(d=>d.number)||[]);}
async function inspectPair(version=++state.selectionVersion){
  if(!state.session||!$('rival').value)return;
  clearSelection('Checking the selected pair and computing its deterministic preview…');dataBusy(true);markRival();
  try{const data=await jsonRequest('/api/case',{...selection(),rival:Number($('rival').value)});if(version!==state.selectionVersion)return;
    applyDataset(data.dataset,data.result);$('data-status').textContent=data.result?'Data checked. Continue to define your what-if.':'This pair is outside the supported model. Review the data report.';
  }catch(e){if(version===state.selectionVersion){$('data-status').textContent=e.message;toast(e.message);}}
  finally{if(version===state.selectionVersion)dataBusy(false);}
}
async function chooseStop(){
  const version=++state.selectionVersion,replayVersion=++state.replayVersion;clearSelection('Checking which rivals have usable data around this pit stop…');state.rivals=null;$('rival-choices').replaceChildren();$('rival').innerHTML='<option value="">Checking eligible rivals…</option>';Replay.loading();
  if(!$('driver').value||!$('pit-stop').value){Replay.clear();syncSelectors();return;}dataBusy(true);const params=selection();$('replay-title').textContent=`${state.session.name} · lap ${params.pit_lap}`;
  try{const report=await jsonRequest('/api/rivals',params);if(version!==state.selectionVersion)return;renderRivals(report);markRival();
    // Replay has its own generation: changing only the rival does not reload positions.
    jsonRequest('/api/replay',params).then(d=>{if(replayVersion===state.replayVersion)Replay.setData(d);}).catch(e=>{if(replayVersion===state.replayVersion)Replay.clear(e.message);});
    if(report.eligible.length){$('rival').value=String(report.recommended);await inspectPair(version);}
    else{$('data-status').textContent='No eligible comparison at this stop. Explore the recorded replay, inspect the reasons, or choose another stop.';status('Choose an eligible stop before asking the agent to search.');}
  }catch(e){if(version===state.selectionVersion){$('data-status').textContent=e.message;Replay.clear(e.message);toast(e.message);}}
  finally{if(version===state.selectionVersion)dataBusy(false);}
}
async function restoreReference(){
  const version=++state.selectionVersion;++state.replayVersion;resetDrivers();Replay.clear('Frozen numerical benchmark. Select a historical race to load its recorded track replay.');dataBusy(true);
  try{const [data,result]=await Promise.all([jsonRequest('/api/dataset'),jsonRequest('/api/reference')]);if(version!==state.selectionVersion)return;applyDataset(data,result);$('season').value='2023';$('race').innerHTML='<option value="">Choose another Grand Prix</option><option value="14" selected>Italian Grand Prix · 2023-09-03</option>';$('driver').innerHTML='<option value="16">Charles Leclerc</option>';$('rival').innerHTML='<option value="55">Carlos Sainz</option>';$('pit-stop').innerHTML='<option value="20">Lap 20</option>';$('data-status').textContent='Frozen Monza benchmark loaded. Use the season and Grand Prix selectors for historical replay and other drivers.';state.planValid=true;setBusy(false);Journey.preview();}
  catch(e){status(e.message,true);}finally{if(version===state.selectionVersion)dataBusy(false);}
}
state.replayVersion=0;state.rivals=null;
$('season').innerHTML=Array.from({length:new Date().getFullYear()-2017},(_,i)=>new Date().getFullYear()-i).map(y=>`<option value="${y}" ${y===2024?'selected':''}>${y}</option>`).join('');
$('season').addEventListener('change',loadCalendar);$('race').addEventListener('change',loadSession);$('load-session').addEventListener('click',loadSession);$('inspect-case').addEventListener('click',()=>inspectPair());$('reference-case').addEventListener('click',restoreReference);
$('driver').addEventListener('change',()=>{updateStops();chooseStop();});$('pit-stop').addEventListener('change',chooseStop);$('rival').addEventListener('change',()=>inspectPair());
$('rival-choices').addEventListener('click',e=>{if(state.busy)return;const b=e.target.closest('[data-rival]');if(b){$('rival').value=b.dataset.rival;inspectPair();}});
Replay.init(number=>{if(state.busy||!state.rivals?.eligible.some(d=>d.number===number))return;$('rival').value=String(number);inspectPair();});
async function start(){clearSelection('Choose a season and Grand Prix to begin.');if(new URLSearchParams(location.search).has('demo'))await restoreReference();else await loadCalendar();}
start();
window.addEventListener('resize',()=>{if(state.rows&&state.objective)drawBranch(state.rows);});
