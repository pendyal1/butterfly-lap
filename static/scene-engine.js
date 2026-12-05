/*! Butterfly Lap race scene. Three.js MIT; display car CC-BY-4.0 Dave Love SketchFab. */
import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';

let templatePromise;
async function loadCar(){
  if(!templatePromise)templatePromise=(async()=>{
    const response=await fetch('/assets/car.glb.gz');if(!response.ok)throw Error('Car asset unavailable');
    const stream=response.body.pipeThrough(new DecompressionStream('gzip'));
    const gltf=await new GLTFLoader().parseAsync(await new Response(stream).arrayBuffer(),'');
    const raw=gltf.scene,box=new THREE.Box3().setFromObject(raw),size=box.getSize(new THREE.Vector3());
    // glTF can retain a Z-up source hierarchy. Rotate once into Y-up, nose along -Z.
    const root=new THREE.Group();root.add(raw);
    if(size.y>size.z&&size.y>size.x)raw.rotation.x-=Math.PI/2;
    root.updateMatrixWorld(true);const bounds=new THREE.Box3().setFromObject(root),s=bounds.getSize(new THREE.Vector3()),center=bounds.getCenter(new THREE.Vector3());
    raw.position.sub(center);raw.position.y+=s.y/2;root.scale.setScalar(5/Math.max(s.x,s.z));
    return root;
  })();
  return templatePromise;
}
function simpleCar(color){
  const g=new THREE.Group(),paint=new THREE.MeshStandardMaterial({color,roughness:.45}),black=new THREE.MeshStandardMaterial({color:0x12181b,roughness:.8});
  function box(x,y,z,a,b,c,mat){const mesh=new THREE.Mesh(new THREE.BoxGeometry(a,b,c),mat);mesh.position.set(x,y,z);g.add(mesh);}
  box(0,.45,0,1.1,.55,3.7,paint);box(0,.3,-1.9,2.5,.2,.5,paint);box(0,.8,1.8,2.1,.18,.5,paint);
  box(0,.85,.2,.55,.3,.9,black);
  for(const x of [-1,1])for(const z of [-1.25,1.25]){const m=new THREE.Mesh(new THREE.CylinderGeometry(.48,.48,.42,12),black);m.rotation.z=Math.PI/2;m.position.set(x,.48,z);g.add(m);}
  return g;
}
function paintCar(template,color){
  const car=template.clone(true);
  car.traverse(m=>{if(!m.isMesh)return;const materials=Array.isArray(m.material)?m.material:[m.material];
    const recolored=materials.map(mat=>{const c=mat.clone();if(/paint|carbon1|white/i.test(c.name))c.color.set(color);return c;});
    m.material=Array.isArray(m.material)?recolored:recolored[0];});return car;
}
function road(points,width,color,height=0){
  const coords=[],indices=[];
  for(let i=0;i<points.length;i++){
    const a=points[(i+points.length-1)%points.length],b=points[(i+1)%points.length],dx=b.x-a.x,dz=b.z-a.z,len=Math.hypot(dx,dz)||1;
    for(const sign of [-1,1])coords.push(points[i].x+sign*(-dz/len)*width/2,height,points[i].z+sign*(dx/len)*width/2);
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
  let trackGroup=new THREE.Group(),cars=new Map(),labels=new Map(),convert,selected,rival,disposed=false,mode='orbit',lastRows=[],modelLoaded=false;
  scene.add(trackGroup);const overlay=document.createElement('div');overlay.className='car-labels';host.append(overlay);
  function render(){if(disposed)return;renderer.render(scene,camera);for(const [id,label]of labels){const car=cars.get(id);label.hidden=!car?.visible;if(label.hidden)continue;const p=car.position.clone();p.y+=4;p.project(camera);label.style.left=`${(p.x+1)*host.clientWidth/2}px`;label.style.top=`${(-p.y+1)*host.clientHeight/2}px`;label.hidden=p.z>1||Math.abs(p.x)>1.1||Math.abs(p.y)>1.1;}}
  controls.addEventListener('change',render);
  const observer=new ResizeObserver(()=>{const w=host.clientWidth,h=host.clientHeight;if(!w||!h)return;renderer.setSize(w,h);camera.aspect=w/h;camera.updateProjectionMatrix();render();});observer.observe(host);
  const raycaster=new THREE.Raycaster(),pointer=new THREE.Vector2();let down;
  renderer.domElement.addEventListener('pointerdown',e=>{down=[e.clientX,e.clientY];});
  renderer.domElement.addEventListener('pointerup',e=>{if(!down||Math.hypot(e.clientX-down[0],e.clientY-down[1])>5)return;const r=renderer.domElement.getBoundingClientRect();pointer.set((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1);raycaster.setFromCamera(pointer,camera);const hits=raycaster.intersectObjects([...cars.values()],true);if(hits.length){let obj=hits[0].object;while(obj.parent&&!obj.userData.driver)obj=obj.parent;if(obj.userData.driver)onSelect(obj.userData.driver);}});
  function focus(type){mode=type;const car=cars.get(selected);let target=new THREE.Vector3();if(type==='driver'&&car?.visible)target=car.position.clone();controls.target.copy(target);camera.position.copy(target).add(type==='top'?new THREE.Vector3(0,245,.01):type==='driver'?new THREE.Vector3(14,12,18):new THREE.Vector3(75,165,145));camera.lookAt(target);controls.update();render();}
  function clearCar(g){g.traverse(m=>{if(!m.isMesh)return;if(!g.userData.detailed)m.geometry?.dispose();(Array.isArray(m.material)?m.material:[m.material]).forEach(mat=>mat.dispose());});g.clear();g.userData.detailed=false;}
  function setData(data){
    for(const car of cars.values()){scene.remove(car);clearCar(car);}cars.clear();labels.clear();overlay.replaceChildren();scene.remove(trackGroup);trackGroup.traverse(o=>{o.geometry?.dispose();if(o.material)o.material.dispose();});trackGroup=new THREE.Group();scene.add(trackGroup);
    const raw=data.track?.points;if(!raw?.length){render();return;}
    const xs=raw.map(p=>p[0]),ys=raw.map(p=>p[1]),cx=(Math.min(...xs)+Math.max(...xs))/2,cy=(Math.min(...ys)+Math.max(...ys))/2,scale=200/Math.max(Math.max(...xs)-Math.min(...xs),Math.max(...ys)-Math.min(...ys));
    convert=p=>new THREE.Vector3((p[0]-cx)*scale,0,-(p[1]-cy)*scale);
    const pts=raw.map(convert);pts.push(pts[0].clone());trackGroup.add(road(pts,3.1,0x6a756c,-.04));trackGroup.add(road(pts,2.35,0x3e4b51,.01));
    const line=new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts.map(p=>p.clone().setY(.05))),new THREE.LineDashedMaterial({color:0x859697,dashSize:1,gapSize:2,transparent:true,opacity:.35}));line.computeLineDistances();trackGroup.add(line);
    const grid=new THREE.GridHelper(280,28,0x284048,0x1b3037);grid.position.y=-.3;trackGroup.add(grid);
    const pit=(data.positions?.[data.driver]||[]).filter(p=>p[0]>=data.pit_entry&&p[0]<=data.pit_exit).map(p=>convert([p[1],p[2]]).setY(.15));
    if(pit.length>1)trackGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pit),new THREE.LineBasicMaterial({color:0xc5f96a})));
    for(const d of data.drivers||[]){const g=new THREE.Group();g.add(simpleCar(d.color||'#97a9b5'));g.userData={driver:d.number,color:d.color||'#97a9b5'};g.visible=false;scene.add(g);cars.set(d.number,g);const label=document.createElement('span');label.className='car-label';label.textContent=d.code;overlay.append(label);labels.set(d.number,label);}
    focus('orbit');
    loadCar().then(template=>{if(disposed)return;modelLoaded=true;for(const id of [selected,rival])upgrade(id,template);onStatus('Detailed 2026 display cars loaded · team colors');render();}).catch(()=>onStatus('Simplified 3D cars · detailed display asset unavailable'));
  }
  function upgrade(id,template){const g=cars.get(id);if(!g||g.userData.detailed)return;clearCar(g);g.add(paintCar(template,g.userData.color));g.userData.detailed=true;}
  function select(driver,comparison){selected=driver;rival=comparison;for(const [id,g]of cars){if(id!==selected&&id!==rival&&g.userData.detailed){clearCar(g);g.add(simpleCar(g.userData.color));}g.scale.setScalar(id===selected||id===rival?1:.48);const label=labels.get(id);label.className=`car-label ${id===selected?'selected':id===rival?'rival':''}`;if(id===selected||id===rival){if(modelLoaded)loadCar().then(t=>{upgrade(id,t);render();});}}
    render();}
  function update(rows){lastRows=rows;for(const g of cars.values())g.visible=false;for(const row of rows){const g=cars.get(row.number);if(!g||!convert||!row.location)continue;g.visible=true;g.position.copy(convert(row.location));g.position.y=.15;if(row.heading)g.rotation.y=Math.atan2(-row.heading[0],row.heading[1]);}if(mode==='driver'){const car=cars.get(selected);if(car?.visible){const delta=car.position.clone().sub(controls.target);camera.position.add(delta);controls.target.copy(car.position);controls.update();}}render();}
  return {setData,select,update,focus,dispose(){disposed=true;observer.disconnect();controls.dispose();renderer.dispose();scene.traverse(o=>{o.geometry?.dispose();if(o.material)(Array.isArray(o.material)?o.material:[o.material]).forEach(m=>m.dispose());});overlay.remove();renderer.domElement.remove();},get modelLoaded(){return modelLoaded;}};
}
