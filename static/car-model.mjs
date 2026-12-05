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
