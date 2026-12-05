/*! Butterfly Lap race scene. Three.js MIT; display car CC-BY-4.0 Dave Love SketchFab. */
import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {CAR_GROUND_Y,normalizeCar,colorCar,contactShadow,movementYaw,fieldCarTemplate,FOCUS_SCALE,FIELD_SCALE} from './car-model.mjs';

import {carRouteHeight} from './pit-route.mjs';
export {routeHeight} from './pit-route.mjs';

let templatePromise;
async function loadCar(){
  if(!templatePromise)templatePromise=(async()=>{
    const response=await fetch('/assets/car.glb.gz');if(!response.ok)throw Error('Car asset unavailable');
    const stream=response.body.pipeThrough(new DecompressionStream('gzip'));
    const gltf=await new GLTFLoader().parseAsync(await new Response(stream).arrayBuffer(),'');
    const detail=normalizeCar(gltf.scene);return {detail,field:fieldCarTemplate(detail)};
  })();
  return templatePromise;
}
function road(points,width,color,height=0,closed=true){
  const coords=[],indices=[];
  for(let i=0;i<points.length;i++){
    const a=points[closed?(i+points.length-1)%points.length:Math.max(0,i-1)],b=points[closed?(i+1)%points.length:Math.min(points.length-1,i+1)],dx=b.x-a.x,dz=b.z-a.z,len=Math.hypot(dx,dz)||1;
    for(const sign of [-1,1])coords.push(points[i].x+sign*(-dz/len)*width/2,points[i].y+height,points[i].z+sign*(dx/len)*width/2);
    if(i<points.length-1){const j=i*2;indices.push(j,j+1,j+2,j+1,j+3,j+2);}
  }
  const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(coords,3));geo.setIndex(indices);geo.computeVertexNormals();
  return new THREE.Mesh(geo,new THREE.MeshStandardMaterial({color,side:THREE.DoubleSide,roughness:1}));
}
export function create(host,onSelect,onStatus){
  const renderer=new THREE.WebGLRenderer({antialias:true,alpha:false,powerPreference:'low-power'});
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));renderer.setClearColor(0x101c22);renderer.outputColorSpace=THREE.SRGBColorSpace;
  renderer.domElement.setAttribute('aria-label','Interactive 3D recorded race track. Use the leaderboard and camera buttons for keyboard controls.');host.append(renderer.domElement);
  const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(40,1,.1,1500);
  const controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=false;controls.maxPolarAngle=Math.PI/2.06;controls.minDistance=8;controls.maxDistance=500;
  scene.add(new THREE.HemisphereLight(0xdcefff,0x223b2a,3));const sun=new THREE.DirectionalLight(0xffffff,3);sun.position.set(-60,140,70);scene.add(sun);
  let trackGroup=new THREE.Group(),cars=new Map(),labels=new Map(),convert,selected,rival,disposed=false,mode='orbit',lastRows=[],modelLoaded=false,models,pitRoute,pitWindows={},landmarks=[];
  scene.add(trackGroup);const overlay=document.createElement('div');overlay.className='car-labels';host.append(overlay);
  function render(){if(disposed)return;renderer.render(scene,camera);
    function place(label,p){p.project(camera);label.style.left=`${(p.x+1)*host.clientWidth/2}px`;label.style.top=`${(-p.y+1)*host.clientHeight/2}px`;label.hidden=p.z>1||Math.abs(p.x)>1.1||Math.abs(p.y)>1.1;}
    for(const [id,label]of labels){const car=cars.get(id);label.hidden=!car?.visible;if(label.hidden)continue;const p=car.position.clone();p.y+=(car.userData.height||1)*car.scale.y+.5;place(label,p);}
    for(const {label,point}of landmarks)place(label,point.clone());
  }
  controls.addEventListener('change',render);
  const observer=new ResizeObserver(()=>{const w=host.clientWidth,h=host.clientHeight;if(!w||!h)return;renderer.setSize(w,h);camera.aspect=w/h;camera.updateProjectionMatrix();render();});observer.observe(host);
  const raycaster=new THREE.Raycaster(),pointer=new THREE.Vector2();let down;
  renderer.domElement.addEventListener('pointerdown',e=>{down=[e.clientX,e.clientY];});
  renderer.domElement.addEventListener('pointerup',e=>{if(!down||Math.hypot(e.clientX-down[0],e.clientY-down[1])>5)return;const r=renderer.domElement.getBoundingClientRect();pointer.set((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1);raycaster.setFromCamera(pointer,camera);const hits=raycaster.intersectObjects([...cars.values()].filter(g=>g.visible),true).filter(h=>h.object.visible&&!h.object.userData.contactShadow);if(hits.length){let obj=hits[0].object;while(obj.parent&&!obj.userData.driver)obj=obj.parent;if(obj.userData.driver)onSelect(obj.userData.driver);}});
  function focus(type){mode=type;const car=cars.get(selected);let target=new THREE.Vector3();if(type==='driver'&&car?.visible)target=car.position.clone();if(type==='pit'&&pitRoute?.points?.length){const bounds=new THREE.Box3().setFromPoints(pitRoute.points.map(convert));target=bounds.getCenter(new THREE.Vector3());}const pitSize=type==='pit'&&pitRoute?Math.max(25,new THREE.Box3().setFromPoints(pitRoute.points.map(convert)).getSize(new THREE.Vector3()).length()):40;controls.target.copy(target);camera.position.copy(target).add(type==='top'?new THREE.Vector3(0,245,.01):type==='driver'?new THREE.Vector3(14,12,18):type==='pit'?new THREE.Vector3(pitSize*.35,pitSize*.85,pitSize*.8):new THREE.Vector3(75,165,145));camera.lookAt(target);controls.update();render();}
  function clearCar(g){g.traverse(m=>{if(!m.isMesh)return;if(m.userData.contactShadow)m.geometry?.dispose();(Array.isArray(m.material)?m.material:[m.material]).forEach(mat=>mat.dispose());});g.clear();g.userData.lod=null;}
  function setData(data){
    for(const car of cars.values()){scene.remove(car);clearCar(car);}cars.clear();labels.clear();landmarks=[];overlay.replaceChildren();pitRoute=null;pitWindows=data.pit_windows||{};scene.remove(trackGroup);trackGroup.traverse(o=>{o.geometry?.dispose();if(o.material)o.material.dispose();});trackGroup=new THREE.Group();scene.add(trackGroup);
    const raw=data.track?.points;if(!raw?.length){render();return;}
    const xs=raw.map(p=>p[0]),ys=raw.map(p=>p[1]),cx=(Math.min(...xs)+Math.max(...xs))/2,cy=(Math.min(...ys)+Math.max(...ys))/2,scale=200/Math.max(Math.max(...xs)-Math.min(...xs),Math.max(...ys)-Math.min(...ys));
    convert=p=>new THREE.Vector3((p[0]-cx)*scale,0,-(p[1]-cy)*scale);
    const pts=raw.map(convert);pts.push(pts[0].clone());trackGroup.add(road(pts,3.1,0x6a756c,-.04));trackGroup.add(road(pts,2.35,0x3e4b51,.01));
    const line=new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts.map(p=>p.clone().setY(.05))),new THREE.LineDashedMaterial({color:0x859697,dashSize:1,gapSize:2,transparent:true,opacity:.35}));line.computeLineDistances();trackGroup.add(line);
    const grid=new THREE.GridHelper(280,28,0x284048,0x1b3037);grid.position.y=-.3;trackGroup.add(grid);
    pitRoute=data.pit_route?.status==='recorded'?{...data.pit_route,scene_scale:scale}:null;
    host.dataset.pitRoute=pitRoute?'recorded':'unavailable';host.dataset.underpass=String(!!pitRoute?.underpass);
    function landmark(text,point,kind){const label=document.createElement('span');label.className=`pit-label ${kind}`;label.textContent=text;overlay.append(label);landmarks.push({label,point:point.clone().add(new THREE.Vector3(0,1.6,0))});}
    if(pitRoute){
      const points=pitRoute.points.map((p,i)=>convert(p).setY(pitRoute.heights[i]||0)),start=pitRoute.lane_start,end=pitRoute.lane_end;
      for(const [a,b,color]of [[0,start,0x6ce5eb],[start,end,0xc5f96a],[end,points.length-1,0xb7abfd]]){
        const segment=points.slice(a,b+1).filter((p,i,arr)=>!i||p.distanceTo(arr[i-1])>.015);if(segment.length<2)continue;
        trackGroup.add(road(segment,1.7,0x627480,.006,false));trackGroup.add(road(segment,1.4,0x243940,.014,false));
        const path=new THREE.Line(new THREE.BufferGeometry().setFromPoints(segment.map(p=>p.clone().add(new THREE.Vector3(0,.028,0)))),new THREE.LineBasicMaterial({color}));trackGroup.add(path);
      }
      landmark('PIT ENTRY',points[start],'entry');landmark('PIT LANE',points[Math.floor((start+end)/2)],'lane');landmark('PIT EXIT',points[end],'exit');
      if(pitRoute.underpass){const center=convert(pitRoute.underpass.crossing);landmark('PIT EXIT TUNNEL',center,'tunnel');
        // The main track remains an opaque bridge above the lowered pit ribbon.
        // A cutaway side rail makes the below-track route readable from orbit.
        const tunnel=points.filter(p=>p.y<-.2);if(tunnel.length>1){const rail=tunnel.map(p=>p.clone().add(new THREE.Vector3(.8,.65,0)));trackGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(rail),new THREE.LineDashedMaterial({color:0xb7abfd,dashSize:.4,gapSize:.2})));trackGroup.children.at(-1).computeLineDistances();}
      }
    }
    for(const d of data.drivers||[]){const g=new THREE.Group();g.add(contactShadow());g.userData={driver:d.number,color:d.color||'#97a9b5',height:1};g.visible=false;scene.add(g);cars.set(d.number,g);const label=document.createElement('span');label.className='car-label';label.textContent=d.code;overlay.append(label);labels.set(d.number,label);}
    focus('orbit');
    loadCar().then(value=>{if(disposed)return;models=value;modelLoaded=true;select(selected,rival);onStatus('F1 models across the field · focus cars enlarged');host.dataset.model='detailed';render();}).catch(()=>onStatus('F1 display asset unavailable · use driver labels or the 2D map'));
  }
  function upgrade(id){const g=cars.get(id);if(!g||!models)return;const detailed=id===selected||id===rival,lod=detailed?'focus':'field';if(g.userData.lod===lod)return;clearCar(g);const template=detailed?models.detail:models.field;g.add(colorCar(template,g.userData.color),contactShadow());g.userData.lod=lod;g.userData.height=template.userData.height;}
  function select(driver,comparison){selected=driver;rival=comparison;for(const [id,g]of cars){upgrade(id);g.scale.setScalar(id===selected||id===rival?FOCUS_SCALE:FIELD_SCALE);const label=labels.get(id);label.className=`car-label ${id===selected?'selected':id===rival?'rival':''}`;}
    host.dataset.focusScale=String(FOCUS_SCALE);host.dataset.fieldScale=String(FIELD_SCALE);render();}
  function update(rows,time){lastRows=rows;for(const g of cars.values())g.visible=false;for(const row of rows){const g=cars.get(row.number);if(!g||!convert||!row.location)continue;g.visible=true;g.position.copy(convert(row.location));g.position.y=CAR_GROUND_Y+carRouteHeight(pitRoute,pitWindows,row.number,time,row.location);g.rotation.y=movementYaw(row.heading,g.rotation.y);}if(mode==='driver'){const car=cars.get(selected);if(car?.visible){const delta=car.position.clone().sub(controls.target);camera.position.add(delta);controls.target.copy(car.position);controls.update();}}render();}
  return {setData,select,update,focus,dispose(){disposed=true;observer.disconnect();controls.dispose();renderer.dispose();scene.traverse(o=>{o.geometry?.dispose();if(o.material)(Array.isArray(o.material)?o.material:[o.material]).forEach(m=>m.dispose());});overlay.remove();renderer.domElement.remove();},get modelLoaded(){return modelLoaded;}};
}
