'use strict';
// Display-only replay. No position or classification enters the simulation engine.
const Replay=(()=>{
  const el=id=>document.getElementById(id),escape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let data,driver,rival,eligible=new Set(),scene,clock=0,playing=false,lastFrame=0,raf,selectRival=()=>{},fallback=false;
  const finite=n=>typeof n==='number'&&Number.isFinite(n);
  function asOf(rows,time){let lo=0,hi=(rows?.length||0)-1,index=-1;while(lo<=hi){const mid=(lo+hi)>>1;if(rows[mid][0]<=time){index=mid;lo=mid+1;}else hi=mid-1;}return {row:index>=0?rows[index]:null,next:rows?.[index+1]};}
  function location(rows,time){
    const {row,next}=asOf(rows,time);if(!row||time-row[0]>2)return null;
    const index=rows.indexOf(row);let heading=null;
    const segment=(a,b)=>a&&b&&b[0]>a[0]&&b[0]-a[0]<=2&&Math.hypot(b[1]-a[1],b[2]-a[2])>1e-9?[b[1]-a[1],b[2]-a[2]]:null;
    heading=segment(row,next);
    // A stationary stop keeps its last recorded approach direction, including on a seek.
    if(!heading)for(let i=index;i>0&&row[0]-rows[i-1][0]<=60;i--){if(rows[i][0]-rows[i-1][0]>2)break;heading=segment(rows[i-1],rows[i]);if(heading)break;}
    if(next&&next[0]-row[0]<=2){const t=(time-row[0])/(next[0]-row[0]||1);return {location:[row[1]+t*(next[1]-row[1]),row[2]+t*(next[2]-row[2])],heading};}
    return {location:row.slice(1,3),heading};
  }
  function init(onSelect,onRetry=()=>{}){selectRival=onSelect;
    try{if(new URLSearchParams(locationSearch()).has('map'))throw Error('Map requested');scene=window.ButterflyScene.create(el('scene-host'),pick,text=>{el('car-status').textContent=text;el('scene-host').dataset.model=text.startsWith('F1 cars')?'detailed':'simplified';});el('scene-host').dataset.renderer='webgl';}
    catch{fallback=true;el('scene-host').dataset.renderer='map';el('car-status').textContent='2D replay · 3D isn’t available on this device';}
    el('replay-play').addEventListener('click',()=>setPlaying(!playing));
    el('retry-replay').addEventListener('click',onRetry);
    el('replay-time').addEventListener('input',()=>{setPlaying(false);clock=Number(el('replay-time').value);draw();});
    el('jump-entry').addEventListener('click',()=>jump(data?.pit_entry));el('jump-exit').addEventListener('click',()=>jump(data?.pit_exit));
    for(const b of document.querySelectorAll('[data-camera]'))b.addEventListener('click',()=>{scene?.focus(b.dataset.camera);for(const other of document.querySelectorAll('[data-camera]'))other.setAttribute('aria-pressed',String(other===b));});
    el('leaderboard-rows').addEventListener('click',e=>{const button=e.target.closest('[data-driver]');if(button)pick(Number(button.dataset.driver));});
    document.addEventListener('visibilitychange',()=>{if(document.hidden)setPlaying(false);});
  }
  function locationSearch(){return window.location.search;}
  function pick(id){if(id!==driver&&eligible.has(id))selectRival(id);}
  function setPlaying(value){playing=!!value&&data?.kind==='recorded';el('replay-play').textContent=playing?'Pause':'Play';el('replay-play').setAttribute('aria-pressed',String(playing));cancelAnimationFrame(raf);lastFrame=0;if(playing)raf=requestAnimationFrame(tick);}
  function tick(now){if(!playing)return;if(lastFrame)clock+=Math.min((now-lastFrame)/1000,.2)*Number(el('replay-speed').value);lastFrame=now;if(clock>=data.end){clock=data.end;setPlaying(false);}draw();if(playing)raf=requestAnimationFrame(tick);}
  function jump(time){if(!finite(time))return;setPlaying(false);clock=time;draw();}
  function clear(message='Choose a race and driver to watch the recorded pit stop.',canRetry=false){
    setPlaying(false);data=null;clock=0;el('replay-clock').textContent=clockText(0);el('replay-time').value=0;el('pit-state').textContent='PIT WINDOW';el('pit-state').classList.remove('in-pit');el('replay-coverage').textContent=canRetry?'REPLAY UNAVAILABLE':'Recorded replay';el('retry-replay').hidden=!canRetry;el('replay-sources').replaceChildren();el('replay-notes').textContent='';el('replay-status').textContent=message;el('replay-section').classList.add('empty-replay');el('leaderboard-rows').replaceChildren();el('scene-placeholder').hidden=false;el('scene-placeholder').textContent=message;
    for(const id of ['replay-time','replay-play','jump-entry','jump-exit'])el(id).disabled=true;
    scene?.setData({});el('track-map').replaceChildren();el('pit-route-status').textContent='Choose a pit stop to load the pit lane.';document.querySelector('[data-camera=pit]').disabled=true;
  }
  function loading(message='Loading the track, cars and running order…'){clear(message);el('replay-coverage').textContent='LOADING REPLAY';}
  function setData(value){setPlaying(false);data=value;el('retry-replay').hidden=value.kind==='recorded';el('replay-section').classList.remove('empty-replay');el('scene-placeholder').hidden=!!value.track?.points?.length;scene?.setData(value);el('track-map').hidden=!fallback;
    el('replay-sources').innerHTML=(value.sources||[]).map(s=>`<a href="${escape(s.url)}" target="_blank" rel="noreferrer">${escape(s.label)} ↗</a>`).join('');
    el('replay-notes').textContent=(value.notes||[]).join(' ');el('replay-coverage').textContent=value.kind==='recorded'?`${Object.keys(value.positions).length} cars in the replay · ${value.provider}`:'REPLAY DATA UNAVAILABLE';
    for(const id of ['replay-time','replay-play','jump-entry','jump-exit'])el(id).disabled=value.kind!=='recorded';
    if(value.kind==='recorded'){clock=Math.max(value.start,value.pit_entry-8);el('replay-time').min=value.start;el('replay-time').max=value.end;el('replay-time').step='.1';el('replay-status').textContent=`Recorded pit stop · lap ${value.pit_lap}. Move the replay slider to follow the race. Select an eligible driver in the running order to compare.`;}
    else{el('replay-status').textContent=value.error||'Recorded replay unavailable.';el('scene-placeholder').textContent=value.track?'The track outline is available, but recorded car positions are missing.':'Recorded track and car positions aren’t available for this stop. Try another pit stop.';clock=0;}
    scene?.select(driver,rival);document.querySelector('[data-camera=pit]').disabled=value.pit_route?.status!=='recorded';el('pit-route-status').textContent=value.pit_route?.status==='recorded'?(value.pit_route.underpass?'Yas Marina’s pit exit passes under the track. The tunnel depth is illustrative.':`Recorded pit entry · pit lane · exit${value.pit_route.merge_resolved?' & merge':''}. Road widths are illustrative.`):(value.pit_route?.reason||'The recorded pit-lane route is unavailable for this stop.');draw();
  }
  function select(a,b,allowed){driver=a;rival=b;eligible=new Set(allowed||[]);scene?.select(a,b);if(data)draw();}
  function clockText(t){const h=Math.floor(t/3600),m=Math.floor(t%3600/60),s=(t%60).toFixed(1).padStart(4,'0');return `${h?`${h}:`:''}${String(m).padStart(2,'0')}:${s}`;}
  function draw(){if(!data)return;
    if(data.kind!=='recorded'){el('leaderboard-rows').innerHTML='<tr><td colspan="4">Running-order data is unavailable for this replay.</td></tr>';if(fallback)drawMap([]);return;}
    const rows=data.drivers.map(d=>{const c=asOf(data.classification?.[d.number],clock).row,l=location(data.positions?.[d.number],clock);return {...d,position:c?.[1]??null,gap:c?.[2]??'Unavailable',updated:c?.[0]??null,...l};}).sort((a,b)=>(a.position??999)-(b.position??999)||a.number-b.number);
    el('replay-time').value=clock;el('replay-clock').textContent=clockText(clock);const inPit=clock>=data.pit_entry&&clock<=data.pit_exit;
    el('pit-state').textContent=clock<data.pit_entry?'APPROACHING PIT ENTRY':inPit?'IN THE PIT LANE':'BACK ON TRACK';el('pit-state').classList.toggle('in-pit',inPit);if((window.ButterflyScene?.routeHeight(data.pit_route,clock)||0)<-.2)el('pit-state').textContent='IN THE PIT EXIT TUNNEL';
    el('replay-time').setAttribute('aria-valuetext',`${clockText(clock)}, ${el('pit-state').textContent.toLowerCase()}`);
    const selected=rows.find(d=>d.number===driver),comparison=rows.find(d=>d.number===rival);
    for(const [id,row]of [['selected-car',selected],['comparison-car',comparison]]){el(id).textContent=row?`${row.code} · ${row.team}`:'Choose an eligible rival';el(id).style.setProperty('--team',row?.color||'#97a9b5');}
    el('leaderboard-rows').innerHTML=rows.map(d=>{const active=d.number===driver,against=d.number===rival,can=eligible.has(d.number),age=d.updated===null?null:clock-d.updated;return `<tr class="${active?'selected-row':against?'rival-row':''}" data-number="${d.number}"><td>${d.position??'N/A'}</td><td><button data-driver="${d.number}" ${!can||active?'disabled':''} aria-label="${can&&!active?'Compare with ':''}${escape(d.name)}${active?', selected driver':against?', comparison driver':''}"><i data-color="${escape(d.color||'#97a9b5')}"></i><span>${escape(d.code)} <small>${escape(d.team)}</small></span>${active?'<b>YOU</b>':against?'<b>VS</b>':''}</button></td><td title="Last reported gap to leader">${escape(d.gap??'Unavailable')}</td><td class="update-age" title="Age of last classification update">${age===null?'N/A':`${Math.floor(age)}s`}</td></tr>`;}).join('');
    for(const mark of el('leaderboard-rows').querySelectorAll('[data-color]'))mark.style.background=mark.dataset.color;
    scene?.update(rows,clock);if(fallback)drawMap(rows);
  }
  function drawMap(rows){const raw=data.track?.points;if(!raw?.length)return;const xs=raw.map(p=>p[0]),ys=raw.map(p=>p[1]),minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys),scale=530/Math.max(maxX-minX,maxY-minY),x=v=>35+(v-minX)*scale,y=v=>35+(maxY-v)*scale,path=raw.map((p,i)=>`${i?'L':'M'}${x(p[0])} ${y(p[1])}`).join(' ');
    const route=data.pit_route;let pitMarkup='';if(route?.status==='recorded'){for(const [a,b,color,zone]of [[0,route.lane_start,'#6ce5eb','entry'],[route.lane_start,route.lane_end,'#8fe0ae','lane'],[route.lane_end,route.points.length-1,'#f8d15e','exit']]){const d=route.points.slice(a,b+1).map((p,i)=>`${i?'L':'M'}${x(p[0])} ${y(p[1])}`).join(' ');pitMarkup+=`<path data-pit-zone="${zone}" d="${d}" fill="none" stroke="${color}" stroke-width="4"/>`;}if(route.underpass){const p=route.underpass.crossing;pitMarkup+=`<text x="${x(p[0])+8}" y="${y(p[1])-12}" fill="#f8d15e" font-size="10">PIT EXIT TUNNEL · below track</text>`;}}
    el('track-map').setAttribute('viewBox',`0 0 ${70+(maxX-minX)*scale} ${70+(maxY-minY)*scale}`);el('track-map').innerHTML=`<title>Recorded circuit and car locations at the replay time</title><path d="${path}Z" fill="none" stroke="#576b72" stroke-width="9"/>`+pitMarkup+rows.filter(r=>r.location).map(r=>`<g><circle cx="${x(r.location[0])}" cy="${y(r.location[1])}" r="${r.number===driver||r.number===rival?7:4}" fill="${escape(r.color||'#97a9b5')}" stroke="${r.number===driver?'#8fe0ae':r.number===rival?'#f8d15e':'#101c22'}" stroke-width="2"/><text x="${x(r.location[0])+9}" y="${y(r.location[1])-8}" fill="#e4ecec" font-size="12">${escape(r.code)}</text></g>`).join('');
  }
  return {init,clear,loading,setData,select,asOf,location};
})();
