'use strict';
// One task at a time. Only completed prerequisites unlock later stages.
const Journey=(()=>{
  const el=id=>document.getElementById(id);
  const stages=['race','question','review','search','result','challenge'];
  const copy={
    race:['CHOOSE THE MOMENT','Every what-if starts with a race.','Choose a historical pit stop. We’ll check the evidence before you ask what could change.'],
    question:['ASK WHAT IF','What would you change?','Choose one intervention and tell us the timing gap you want to reverse.'],
    review:['REVIEW THE PLAN','Is this the question you mean?','Check the interpretation, checkpoint and search limits. Then approve the experiment.'],
    search:['FOLLOW THE SEARCH','One question. A bounded search.','Follow the actual tools as they inspect candidates and challenge the conclusion.'],
    result:['EXPLORE THE RESULT','How small a change would it take?','Move the intervention to see how the modeled crossing gap responds.'],
    challenge:['CHALLENGE THE RESULT','What would change your mind?','Test the assumptions, inspect the model, and follow the source evidence.']
  };
  let current='race',selected=false,planned=false,result=false,trace=false,busy=false,loading=false;
  function allowed(stage){return stage==='race'||stage==='question'&&selected||stage==='review'&&planned||stage==='search'&&trace||['result','challenge'].includes(stage)&&result;}
  function sync(){
    el('continue-question').disabled=!selected||busy||loading;
    el('continue-result').disabled=!result||busy;
    el('race-next-hint').textContent=loading?'Checking the selected evidence…':selected?'This pair has a supported local model. Ready for your question.':'Choose a driver and an eligible rival to continue.';
    for(const button of document.querySelectorAll('[data-go]')){
      const target=button.dataset.go;button.disabled=busy||loading||!allowed(target);
      if(button.classList.contains('journey-step')){
        if(current===target)button.setAttribute('aria-current','step');else button.removeAttribute('aria-current');
        button.classList.toggle('is-available',allowed(target));
      }
    }
    el('journey-context').hidden=current==='race'||!selected;
    el('trace-button').hidden=!trace&&!result;
    el('trace-button').disabled=busy||loading;
    el('export-evidence').hidden=!result||!['result','challenge'].includes(current);
    el('export-evidence').disabled=!result||busy||loading;
    el('search-back').hidden=busy||!planned;
    el('finish-experiment').disabled=!result||busy;
  }
  function go(stage,{focus=true}={}){
    if(!allowed(stage)||busy||loading)return;
    current=stage;document.body.dataset.stage=stage;
    for(const section of document.querySelectorAll('.journey-stage[data-stage]'))section.hidden=section.dataset.stage!==stage;
    const i=stages.indexOf(stage),[eyebrow,title,description]=copy[stage];
    el('journey-eyebrow').textContent=`0${i+1} / ${eyebrow}`;
    el('journey-title').textContent=title;el('journey-description').textContent=description;
    sync();document.dispatchEvent(new CustomEvent('journeystagechange',{detail:{stage}}));
    if(focus){el('journey-title').focus({preventScroll:true});el('lab').scrollIntoView({block:'start',behavior:'instant'});}
  }
  function reset(){selected=planned=result=trace=false;busy=loading=false;go('race',{focus:false});el('replay-preview').hidden=true;el('replay-preview').open=false;el('result-charts').open=false;}
  function select(data,available){
    selected=!!available;planned=result=trace=false;
    el('journey-selection').textContent=`${data.race} ${data.year} · ${data.driver_code} / ${data.rival_code} · pit lap ${data.observed_pit_lap}`;
    sync();
  }
  function invalidate(){planned=result=trace=false;sync();}
  function plan(){const previous=busy;planned=true;result=false;busy=false;go('review');busy=previous;sync();}
  function preview(){selected=planned=result=true;trace=false;loading=false;go('result',{focus:false});}
  function searching(){busy=false;trace=true;result=false;go('search');busy=true;sync();}
  function complete(){busy=false;result=true;sync();}
  function fail(){busy=false;result=false;sync();}
  function review(view){
    for(const container of document.querySelectorAll('[data-challenge-view]'))container.hidden=container.dataset.challengeView!==view;
    for(const button of document.querySelectorAll('[data-review-view]'))button.setAttribute('aria-pressed',String(button.dataset.reviewView===view));
    document.dispatchEvent(new Event('journeyviewchange'));
  }
  for(const button of document.querySelectorAll('[data-go]'))button.addEventListener('click',()=>go(button.dataset.go));
  for(const button of document.querySelectorAll('[data-review-view]'))button.addEventListener('click',()=>review(button.dataset.reviewView));
  reset();
  return {go,reset,select,invalidate,plan,preview,searching,complete,fail,review,
    busy:value=>{busy=value;sync();},loading:value=>{loading=value;sync();},
    openTrace:()=>{trace=true;go('search');},
    get stage(){return current;},get hasResult(){return result;},get hasTrace(){return trace;}};
})();
