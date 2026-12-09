'use strict';
// A shared optical scene refracts the authored wallpaper, never DOM text.
// Bezels sample the same moving light field as the background. Their color and
// brightness respond to both the environment and each panel's scroll position.
(() => {
  const root = document.documentElement;
  const canvas = document.getElementById('glass-field');
  if (!canvas) return;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const reducedTransparency = matchMedia('(prefers-reduced-transparency: reduce)');
  const MAX_SURFACES = 16;
  const palette = [
    [232, 0, 32],    // Ferrari red
    [255, 128, 0],   // McLaren papaya
    [39, 244, 210],  // Mercedes teal
    [54, 113, 198],  // Red Bull blue
    [34, 153, 113],  // Aston Martin green
    [100, 196, 255], // Williams blue
    [255, 135, 188]  // Alpine pink
  ].map(c => c.map(v => v / 255));
  const gl = canvas.getContext('webgl', {alpha:false, antialias:false, depth:false, stencil:false, powerPreference:'low-power'});
  if (!gl) { root.dataset.glass = 'css'; return; }
  const vertex = `attribute vec2 aPosition; void main(){gl_Position=vec4(aPosition,0.,1.);}`;
  const fragment = `
    precision mediump float;
    uniform vec2 uViewport;
    uniform vec2 uScale;
    uniform vec2 uLights[3];
    uniform vec3 uColors[3];
    uniform vec4 uRects[${MAX_SURFACES}];
    uniform float uRadii[${MAX_SURFACES}];
    uniform int uCount;
    uniform float uTransparency;
    vec3 environment(vec2 p) {
      vec3 c=vec3(.025,.039,.059);
      vec2 scale=vec2(max(uViewport.x,620.),max(uViewport.y,660.));
      for(int i=0;i<3;i++){
        vec2 d=(p-uLights[i])/scale;
        float pool=exp(-dot(d*vec2(2.4,2.7),d*vec2(2.4,2.7)));
        c+=uColors[i]*pool*(i==0?.25:i==1?.20:.14);
      }
      vec2 q=(p-uLights[0])/scale;
      float seamDistance=(q.y+.30*q.x)*20.;
      float seam=exp(-seamDistance*seamDistance)*exp(-q.x*q.x*4.);
      c+=uColors[0]*seam*.028;
      return min(c,vec3(.37));
    }
    float roundedRect(vec2 p,vec2 halfSize,float r){
      vec2 q=abs(p)-halfSize+r;
      return length(max(q,0.))+min(max(q.x,q.y),0.)-r;
    }
    vec2 normalAt(vec2 p,vec2 halfSize,float r){
      vec2 q=abs(p)-halfSize+r;
      vec2 n=max(q,0.);
      if(dot(n,n)<.001) n=q.x>q.y?vec2(1.,0.):vec2(0.,1.);
      return normalize(n)*sign(p+vec2(.0001));
    }
    void main(){
      vec2 p=vec2(gl_FragCoord.x,uViewport.y*uScale.y-gl_FragCoord.y)/uScale;
      vec3 color=environment(p);
      for(int i=0;i<${MAX_SURFACES};i++){
        if(i>=uCount) break;
        vec4 rect=uRects[i];
        vec2 local=p-rect.xy;
        float d=roundedRect(local,rect.zw,uRadii[i]);
        if(d>14.) continue;
        if(d>0.){color*=1.-.10*exp(-d*.20); continue;}
        if(uTransparency<.5) continue;
        float depth=-d;
        // Flat interiors have zero displacement and bezel illumination. Avoid
        // redundant environment and normal work across most of each panel.
        if(depth>=19.){
          color=color*.9248+vec3(.00752,.01128,.01692);
          break;
        }
        vec2 normal=normalAt(local,rect.zw,uRadii[i]);
        float bezel=1.-smoothstep(0.,19.,depth);
        float lens=sin(bezel*1.5707963);
        // Spatial displacement is strongest in the rolled bezel, zero centrally.
        vec2 offset=normal*34.*lens*lens;
        vec3 refracted=environment(p+offset);
        vec3 reflected=environment(p-normal*(75.+55.*lens));
        vec3 illumination=vec3(0.);
        for(int j=0;j<3;j++){
          vec2 direction=normalize(uLights[j]-p+vec2(.001));
          float facing=pow(max(dot(normal,direction),0.),3.);
          vec2 delta=(p-uLights[j])/max(uViewport,vec2(620.,660.));
          float proximity=exp(-dot(delta,delta)*1.6);
          illumination+=uColors[j]*facing*proximity*.42;
        }
        float rimDistance=depth-1.1,innerDistance=(depth-6.0)/2.5;
        float rim=exp(-rimDistance*rimDistance);
        float innerRim=exp(-innerDistance*innerDistance);
        color=mix(color,refracted*.92+vec3(.008,.012,.018),.94);
        color+=reflected*lens*.25;
        color+=(vec3(.018)+illumination)*rim;
        color+=illumination*innerRim*.24;
        break;
      }
      gl_FragColor=vec4(color,1.);
    }`;
  let program;
  function compile(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source); gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) { gl.deleteShader(shader); throw new Error('Glass shader unavailable'); }
    return shader;
  }
  function setup() {
    const vs=compile(gl.VERTEX_SHADER,vertex),fs=compile(gl.FRAGMENT_SHADER,fragment);
    program=gl.createProgram(); gl.attachShader(program,vs); gl.attachShader(program,fs); gl.linkProgram(program);
    gl.deleteShader(vs); gl.deleteShader(fs);
    if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw new Error('Glass material unavailable');
    gl.useProgram(program);
    const buffer=gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,-1,1,1,-1,1,1]),gl.STATIC_DRAW);
    const position=gl.getAttribLocation(program,'aPosition');
    gl.enableVertexAttribArray(position); gl.vertexAttribPointer(position,2,gl.FLOAT,false,0,0);
  }
  try { setup(); } catch (_) { root.dataset.glass='css'; return; }
  let uniforms;
  function locate() {
    uniforms=Object.fromEntries(['uViewport','uScale','uLights[0]','uColors[0]','uRects[0]','uRadii[0]','uCount','uTransparency'].map(n=>[n,gl.getUniformLocation(program,n)]));
  }
  locate();
  let surfaces=[],geometryDirty=true,width=0,height=0,frame=0,lastPaint=0,lastClock=0,sceneTime=0,lost=false,quality=1,slowFrames=0;
  const rects=new Float32Array(MAX_SURFACES*4),radii=new Float32Array(MAX_SURFACES);
  const lights=new Float32Array(6),colors=new Float32Array(9);
  const ease=x=>x*x*(3-2*x);
  function teamColor(time, shift) {
    const phase=time/18+shift,index=Math.floor(phase),fraction=ease(phase-index);
    return palette[index%palette.length].map((v,i)=>v+(palette[(index+1)%palette.length][i]-v)*fraction);
  }
  function layout() {
    width=innerWidth; height=innerHeight;
    // Bound fill-rate on Retina/mobile; no per-tile contexts or DOM cloning.
    const scale=Math.min(devicePixelRatio||1,1.25,Math.sqrt(900000/(width*height)))*quality;
    canvas.width=Math.max(1,Math.round(width*scale)); canvas.height=Math.max(1,Math.round(height*scale));
    gl.viewport(0,0,canvas.width,canvas.height);
    const all=[...document.querySelectorAll('.panel,.header nav,.header-actions .motion-button,.export-button')];
    surfaces=all.filter(e=>e.getClientRects().length && getComputedStyle(e).visibility!=='hidden');
    geometryDirty=false;
  }
  function paint() {
    if (lost || document.hidden) return;
    if (geometryDirty) layout();
    let count=0;
    for (const element of surfaces) {
      const b=element.getBoundingClientRect();
      if (b.bottom< -16 || b.top>height+16 || !b.width || !b.height) continue;
      rects.set([b.x+b.width/2,b.y+b.height/2,b.width/2,b.height/2],count*4);
      radii[count]=Math.min(parseFloat(getComputedStyle(element).borderTopLeftRadius)||22,b.width/2,b.height/2);
      if (++count===MAX_SURFACES) break;
    }
    // 9 / 12 s traversals, 25% shorter than the previous 12 / 16 s paths.
    const a=sceneTime*Math.PI/9,b=sceneTime*Math.PI/12;
    lights.set([width*(.36+.30*Math.sin(a)),height*(.35+.25*Math.cos(a*.83)),
      width*(.70+.28*Math.sin(b+1.9)),height*(.48+.30*Math.cos(b)),
      width*(.24+.26*Math.sin(a*.72+3.5)),height*(.86+.28*Math.cos(b+2.1))]);
    for(let i=0;i<3;i++) colors.set(teamColor(sceneTime,i*2.2),i*3);
    gl.useProgram(program);
    gl.uniform2f(uniforms.uViewport,width,height);
    gl.uniform2f(uniforms.uScale,canvas.width/width,canvas.height/height);
    gl.uniform2fv(uniforms['uLights[0]'],lights); gl.uniform3fv(uniforms['uColors[0]'],colors);
    gl.uniform4fv(uniforms['uRects[0]'],rects); gl.uniform1fv(uniforms['uRadii[0]'],radii);
    gl.uniform1i(uniforms.uCount,count); gl.uniform1f(uniforms.uTransparency,reducedTransparency.matches?0:1);
    gl.drawArrays(gl.TRIANGLES,0,6);
    root.dataset.glass='refractive';
    canvas.dataset.quality=quality.toFixed(2);
    canvas.dataset.frame=String(++frame);
    canvas.dataset.time=sceneTime.toFixed(3);
  }
  const running=()=>root.dataset.motion!=='paused' && !reducedMotion.matches && !document.hidden && !lost;
  let request=0,dirty=true;
  function tick(now) {
    request=0;
    if (document.hidden || lost) { lastClock=0; return; }
    if (running() && lastClock) {
      const elapsed=now-lastClock;
      sceneTime+=Math.min(elapsed/1000,.25);
      // Adapt to sustained missed frames on software renderers or older GPUs.
      // Changing resolution preserves the same light field and animation clock.
      slowFrames=elapsed>80?slowFrames+1:Math.max(0,slowFrames-1);
      if(slowFrames>=4 && quality>.5){
        quality=Math.max(.5,quality*.75);geometryDirty=true;slowFrames=0;
      }
    }
    lastClock=now;
    if (dirty || (running() && now-lastPaint>=1000/30)) { paint(); lastPaint=now; dirty=false; }
    if (running()) request=requestAnimationFrame(tick);
  }
  function invalidate(layoutChanged=false) {
    geometryDirty=geometryDirty||layoutChanged; dirty=true;
    if (!request) request=requestAnimationFrame(tick);
  }
  addEventListener('scroll',()=>invalidate(),{passive:true});
  addEventListener('resize',()=>invalidate(true),{passive:true});
  const observer=new ResizeObserver(()=>invalidate(true));
  document.querySelectorAll('.panel,.header nav,.header-actions').forEach(e=>observer.observe(e));
  new MutationObserver(()=>invalidate(true)).observe(document.querySelector('main'),{subtree:true,attributes:true,attributeFilter:['hidden']});
  document.fonts?.ready.then(()=>invalidate(true));
  document.addEventListener('ambientmotionchange',()=>{lastClock=0;invalidate();});
  document.addEventListener('visibilitychange',()=>{lastClock=0;invalidate();});
  reducedMotion.addEventListener('change',()=>{lastClock=0;invalidate();});
  reducedTransparency.addEventListener('change',()=>invalidate());
  canvas.addEventListener('webglcontextlost',event=>{
    event.preventDefault(); lost=true; root.dataset.glass='css';
    cancelAnimationFrame(request); request=0;
  });
  canvas.addEventListener('webglcontextrestored',()=>{
    try { setup(); locate(); lost=false; invalidate(true); } catch (_) { root.dataset.glass='css'; }
  });
  invalidate(true);
})();
