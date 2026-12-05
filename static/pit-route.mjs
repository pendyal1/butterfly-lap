// Display helpers only. No coordinate, height or road width enters the engine.
export function routeHeight(route,time){
  if(route?.status!=='recorded'||!route.underpass||!Number.isFinite(time))return 0;
  const times=route.times;if(time<times[0]||time>times.at(-1))return 0;
  let i=0;while(i+1<times.length&&times[i+1]<=time)i++;
  if(i+1===times.length)return route.heights[i];
  const u=(time-times[i])/(times[i+1]-times[i]||1);return route.heights[i]+u*(route.heights[i+1]-route.heights[i]);
}
export function carRouteHeight(route,windows,number,time,location){
  if(!route?.underpass||!location)return 0;
  // Do not lower cars racing OVER the tunnel. Require that driver's own observed
  // pit timing window, then project its XY to the pit-exit ribbon.
  const active=(windows?.[number]||[]).some(([a,b])=>time>=a-15&&time<=b+25);if(!active)return 0;
  let best=Infinity,height=0;
  const pts=route.points;
  for(let i=0;i+1<pts.length;i++){
    const a=pts[i],b=pts[i+1],dx=b[0]-a[0],dy=b[1]-a[1],l=dx*dx+dy*dy;
    const u=l?Math.max(0,Math.min(1,((location[0]-a[0])*dx+(location[1]-a[1])*dy)/l)):0;
    const d=Math.hypot(location[0]-a[0]-u*dx,location[1]-a[1]-u*dy);
    if(d<best){best=d;height=route.heights[i]+u*(route.heights[i+1]-route.heights[i]);}
  }
  // Coordinate-frame scale supplied by the route renderer; 0.9 scene units wide.
  return best*(route.scene_scale||1)<=.9?height:0;
}
