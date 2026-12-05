/*! Display-car transforms and materials. Original geometry: Dave Love SketchFab, CC BY 4.0. */
import * as THREE from 'three';

export const CAR_GROUND_Y=.025;
export function visibleBounds(root){
  root.updateMatrixWorld(true);const bounds=new THREE.Box3();
  root.traverseVisible(mesh=>{if(!mesh.isMesh)return;const materials=Array.isArray(mesh.material)?mesh.material:[mesh.material];
    if(materials.every(m=>!m.visible||m.opacity===0))return;
    mesh.geometry.computeBoundingBox();bounds.union(mesh.geometry.boundingBox.clone().applyMatrix4(mesh.matrixWorld));});
  return bounds;
}
export function normalizeCar(raw){
  // Normalize on wrappers: imported node rotations/translations remain untouched.
  const oriented=new THREE.Group(),root=new THREE.Group();oriented.add(raw);root.add(oriented);
  raw.traverse(mesh=>{if(!mesh.isMesh)return;const materials=Array.isArray(mesh.material)?mesh.material:[mesh.material];
    if(materials.every(m=>m.opacity===0||!m.visible))mesh.visible=false;
    for(const m of materials)if(m.opacity===0){m.depthWrite=false;m.visible=false;}});
  // This pinned SF-26 glTF is Y-up, nose +Z (rear-light geometry is at -Z).
  // Both detailed and simplified replay cars use nose -Z.
  oriented.rotation.y=Math.PI;
  const bounds=visibleBounds(root),size=bounds.getSize(new THREE.Vector3()),center=bounds.getCenter(new THREE.Vector3());
  if(!Number.isFinite(size.z)||size.z<=0)throw Error('Invalid display-car bounds');
  oriented.position.set(-center.x,-bounds.min.y,-center.z);
  root.scale.setScalar(5/Math.max(size.x,size.z));
  root.userData.height=size.y*root.scale.x;
  return root;
}
export function colorCar(template,color){
  const car=template.clone(true);
  car.traverse(mesh=>{if(!mesh.isMesh)return;const materials=Array.isArray(mesh.material)?mesh.material:[mesh.material];
    const changed=materials.map(m=>{const copy=m.clone();if(/paint|carbon1|white/i.test(copy.name))copy.color.set(color);return copy;});
    mesh.material=Array.isArray(mesh.material)?changed:changed[0];});
  return car;
}

export const FOCUS_SCALE=1.2, FIELD_SCALE=.65;
// A geometry-derived LOD, not the old box-shaped stand-in. Shared by all field
// cars: cluster vertices, discard collapsed faces and batch by paint/carbon.
// The high-detail source remains intact for the two focused cars.
export function fieldCarTemplate(template,cell=.065){
  template.updateMatrixWorld(true);const groups=new Map();
  template.traverseVisible(mesh=>{
    if(!mesh.isMesh)return;const material=Array.isArray(mesh.material)?mesh.material[0]:mesh.material;
    if(!material.visible||material.opacity===0)return;
    const paint=/paint|carbon1|white/i.test(material.name),key=paint?'paints':material.color.getHexString();
    if(!groups.has(key))groups.set(key,{material,vertices:[],normal:[],counts:[],indices:[],bins:new Map(),faces:new Set()});
    const g=groups.get(key),p=mesh.geometry.attributes.position,n=mesh.geometry.attributes.normal;
    const normalMatrix=new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld),remap=[];
    for(let i=0;i<p.count;i++){
      const v=new THREE.Vector3().fromBufferAttribute(p,i).applyMatrix4(mesh.matrixWorld),normal=new THREE.Vector3().fromBufferAttribute(n,i).applyMatrix3(normalMatrix).normalize();
      const components=normal.toArray(),axis=components.reduce((best,x,i)=>Math.abs(x)>Math.abs(components[best])?i:best,0);
      const bin=[...v.toArray().map(x=>Math.round(x/cell)),axis,Math.sign(components[axis])].join(',');let j=g.bins.get(bin);
      if(j===undefined){j=g.counts.length;g.bins.set(bin,j);g.vertices.push(0,0,0);g.normal.push(0,0,0);g.counts.push(0);}
      for(let a=0;a<3;a++){g.vertices[j*3+a]+=v.getComponent(a);g.normal[j*3+a]+=normal.getComponent(a);}g.counts[j]++;remap.push(j);
    }
    const index=mesh.geometry.index,count=index?.count||p.count;
    for(let i=0;i<count;i+=3){const a=remap[index?index.getX(i):i],b=remap[index?index.getX(i+1):i+1],c=remap[index?index.getX(i+2):i+2];
      if(a===b||b===c||a===c)continue;const face=[a,b,c].sort((x,y)=>x-y).join(',');if(g.faces.has(face))continue;g.faces.add(face);g.indices.push(a,b,c);}
  });
  const root=new THREE.Group();root.userData.height=template.userData.height;
  for(const [key,g]of groups){
    for(let i=0;i<g.counts.length;i++){for(let a=0;a<3;a++)g.vertices[i*3+a]/=g.counts[i];const v=new THREE.Vector3(...g.normal.slice(i*3,i*3+3)).normalize();for(let a=0;a<3;a++)g.normal[i*3+a]=v.getComponent(a);}
    const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(g.vertices,3));geo.setAttribute('normal',new THREE.Float32BufferAttribute(g.normal,3));geo.setIndex(g.indices);geo.computeBoundingSphere();
    const mat=g.material.clone();mat.name=key;root.add(new THREE.Mesh(geo,mat));
  }
  return root;
}
export function contactShadow(){
  const shadow=new THREE.Mesh(new THREE.PlaneGeometry(2.8,5.2),new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,
    vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
    fragmentShader:'varying vec2 vUv;void main(){vec2 q=(vUv-0.5)*2.0;float a=0.30*pow(max(0.0,1.0-dot(q,q)),2.0);gl_FragColor=vec4(0.0,0.0,0.0,a);}'
  }));
  shadow.rotation.x=-Math.PI/2;shadow.position.y=-.008;shadow.userData.contactShadow=true;
  return shadow;
}

export function movementYaw(heading,previous=0){
  if(!heading||!heading.every(Number.isFinite)||Math.hypot(...heading)<1e-9)return previous;
  // Recorded X/Y maps to scene X/-Z. Canonical nose is scene -Z.
  return Math.atan2(-heading[0],heading[1]);
}
