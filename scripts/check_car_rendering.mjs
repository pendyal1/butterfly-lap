/** Inspect the actual prepared GLB, independently of WebGL/browser availability. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {gunzipSync} from 'node:zlib';
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {normalizeCar,colorCar,visibleBounds,CAR_GROUND_Y,contactShadow,movementYaw,fieldCarTemplate,FOCUS_SCALE,FIELD_SCALE} from '../static/car-model.mjs';

import {routeHeight,carRouteHeight} from '../static/pit-route.mjs';

const bytes=gunzipSync(fs.readFileSync('static/assets/car.glb.gz'));
const gltf=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
const raw=gltf.scene,original=raw.matrix.clone(),car=normalizeCar(raw);
assert.deepEqual(raw.matrix.elements,original.elements,'Imported transform must remain intact');
const bounds=visibleBounds(car),size=bounds.getSize(new THREE.Vector3()),center=bounds.getCenter(new THREE.Vector3());
assert.ok(Math.abs(size.z-5)<1e-5,'Longitudinal display length is five scene units');
assert.ok(Math.abs(bounds.min.y)<1e-5,'Lowest visible geometry rests at local ground');
assert.ok(Math.abs(center.x)<1e-5&&Math.abs(center.z)<1e-5,'Visible car is centered on its recorded location');
assert.ok(size.y<size.x&&size.x<size.z,'Height, width and length are not swapped');
let meshes=0,vertices=0,triangles=0,hiddenOverlays=0;const wheels=new Map();
car.traverse(mesh=>{
  if(!mesh.isMesh)return;meshes++;
  const p=mesh.geometry.attributes.position,n=mesh.geometry.attributes.normal,index=mesh.geometry.index;
  assert.ok(p&&n&&p.count===n.count);vertices+=p.count;triangles+=(index?.count||p.count)/3;
  for(let i=0;i<p.count;i++){
    assert.ok(Number.isFinite(p.getX(i))&&Number.isFinite(p.getY(i))&&Number.isFinite(p.getZ(i)),'Finite geometry');
    const length=Math.hypot(n.getX(i),n.getY(i),n.getZ(i));assert.ok(Number.isFinite(length)&&length>.98&&length<1.02,'Unit surface normals');
  }
  if(index)for(let i=0;i<index.count;i++)assert.ok(index.getX(i)>=0&&index.getX(i)<p.count,'Valid triangle indices');
  const material=Array.isArray(mesh.material)?mesh.material[0]:mesh.material;
  if(material.opacity===0){hiddenOverlays++;assert.equal(mesh.visible,false);assert.equal(material.depthWrite,false);}
  if(/tyre_tread/.test(material.name))for(let i=0;i<p.count;i++){
    const v=new THREE.Vector3().fromBufferAttribute(p,i).applyMatrix4(mesh.matrixWorld);
    const key=`${v.x<0?'left':'right'}-${v.z<0?'front':'rear'}`;
    const q=wheels.get(key)||{vertices:0,minY:Infinity};q.vertices++;q.minY=Math.min(q.minY,v.y);wheels.set(key,q);
  }
});
// An independent landmark identifies the actual model's rear, not an assumed axis.
let rear;car.traverse(mesh=>{if(mesh.isMesh&&/rear_light/.test(mesh.material.name)){const b=new THREE.Box3().setFromObject(mesh);rear=b.getCenter(new THREE.Vector3());}});
assert.ok(rear&&rear.z>2,'Rear light must be behind canonical nose -Z');
const headings=[[1,0],[0,1],[-1,0],[0,-1],[2,3],[-2,3],[-2,-3],[2,-3]];
for(const h of headings){
 const yaw=movementYaw(h),forward=new THREE.Vector3(-rear.x,0,-rear.z).normalize().applyAxisAngle(new THREE.Vector3(0,1,0),yaw);
 const expected=new THREE.Vector3(h[0],0,-h[1]).normalize();assert.ok(forward.dot(expected)>.999999,'Actual car nose points in movement direction');
}
assert.equal(movementYaw([0,0],1.7),1.7,'Stationary car must not snap to north');assert.equal(movementYaw(null,-.7),-.7);
assert.equal(wheels.size,4,'Four wheel quadrants exist');
for(const wheel of wheels.values()){assert.ok(wheel.vertices>100);assert.ok(wheel.minY>=-.001&&wheel.minY<.08,'Tyres meet the model ground');}
assert.ok(hiddenOverlays>=3,'Removed branding cannot occlude the body or be picked');
const red=colorCar(car,'#ef2345'),blue=colorCar(car,'#249bff');let recolored=0;
red.traverse(mesh=>{if(!mesh.isMesh)return;
 const mat=Array.isArray(mesh.material)?mesh.material[0]:mesh.material;
 if(/paint|carbon1|white/i.test(mat.name)){assert.equal(mat.color.getHexString(),'ef2345');recolored++;}
});
let bluePaint=false;blue.traverse(mesh=>{if(mesh.isMesh&&/paints/.test(mesh.material.name)){bluePaint=true;assert.equal(mesh.material.color.getHexString(),'249bff');}});assert.ok(bluePaint&&recolored>0,'Team materials remain independent');
const nested=new THREE.Group();nested.position.set(4,8,-12);nested.rotation.y=.2;const box=new THREE.Mesh(new THREE.BoxGeometry(2,1,6),new THREE.MeshStandardMaterial());nested.add(box);nested.updateMatrix();const nestedMatrix=nested.matrix.clone();const normalized=normalizeCar(nested);assert.deepEqual(nested.matrix.elements,nestedMatrix.elements);assert.ok(Math.abs(visibleBounds(normalized).min.y)<1e-5,'Grounding works with translated imported roots');
const shadow=contactShadow();assert.equal(shadow.material.depthWrite,false);assert.equal(shadow.userData.contactShadow,true);assert.ok(CAR_GROUND_Y+shadow.position.y>.012&&CAR_GROUND_Y<.04,'Contact shade lies above asphalt and below the tyres');
const field=fieldCarTemplate(car),fieldBounds=visibleBounds(field);let fieldTriangles=0,fieldMeshes=0,fieldVertices=0;const wheelQuadrants=new Set();
field.traverse(mesh=>{if(!mesh.isMesh)return;fieldMeshes++;fieldTriangles+=mesh.geometry.index.count/3;const pos=mesh.geometry.attributes.position;fieldVertices+=pos.count;for(let i=0;i<pos.count;i++){const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i);assert.ok([x,y,z].every(Number.isFinite));if(Math.abs(x)>.55&&y<.8&&Math.abs(z)>.8)wheelQuadrants.add(`${x<0?'left':'right'}-${z<0?'front':'rear'}`);}});
assert.equal(wheelQuadrants.size,4,'Field LOD keeps all four exposed wheel regions');
assert.ok(fieldMeshes<=8,'Background parts are batched by material');assert.ok(fieldTriangles<triangles*.3,'Field LOD bounds triangle cost');assert.ok(fieldTriangles>1000,'Field is a geometric F1 model, not a box proxy');
assert.ok(fieldBounds.min.distanceTo(bounds.min)<.12&&fieldBounds.max.distanceTo(bounds.max)<.12,'Field silhouette preserves original F1 proportions');assert.ok(FOCUS_SCALE/FIELD_SCALE>1.8,'Both focus cars are clearly enlarged');
const route={status:'recorded',underpass:{schematic:true},scene_scale:1,times:[100,101,102],points:[[0,0],[5,0],[10,0]],heights:[0,-2.8,0]};
assert.equal(routeHeight(route,100.5),-1.4);assert.equal(routeHeight(route,99),0);assert.equal(carRouteHeight(route,{'4':[[90,105]]},4,101,[5,0]),-2.8);
assert.equal(carRouteHeight(route,{'4':[[90,105]]},44,101,[5,0]),0,'Car on the main-track bridge never follows another car into the tunnel');
assert.equal(carRouteHeight(route,{'4':[[90,105]]},4,101,[5,5]),0,'Distant pit-window car stays at track height');
const report={model:'2026 Ferrari SF-26, prepared derivative',checks:['finite positions','unit normals','valid indices','four tyre quadrants','preserved imported transforms','centered visible bounds','tyre grounding','independent team materials','hidden transparent overlays','contact shade depth ordering','rear-light forward-axis fixture','eight movement directions','stationary heading preservation','geometry-derived field F1 LOD','four field wheel regions','focus scale contrast','pit tunnel height interpolation','main-track bridge isolation'],meshes,vertices,triangles,field_lod:{meshes:fieldMeshes,vertices:fieldVertices,triangles:fieldTriangles,focus_scale:FOCUS_SCALE,field_scale:FIELD_SCALE},hidden_overlays:hiddenOverlays,normalized_bounds:{min:bounds.min.toArray(),max:bounds.max.toArray()},wheels:Object.fromEntries(wheels),scope:'Geometry/material checks. Browser screenshots separately inspect visual appearance; approximate source positions are not spatial ground truth.'};
fs.mkdirSync('artifacts',{recursive:true});fs.writeFileSync('artifacts/render-validation.json',JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));
