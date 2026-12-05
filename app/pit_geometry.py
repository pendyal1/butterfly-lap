"""Display-only pit routes in the selected session's coordinate frame.

XY is observed, not drawn from a generic circuit template. Timing lines delimit
the lane; proximity AND heading find the entry branch and exit merge. Yas Marina
uses a schematic underpass at a transverse crossing, never a claimed Z measure.
"""
import math

YAS_REFERENCE = 'https://www.formula1.com/en/latest/article/abu-dhabi-grand-prix-helpful-information-when-visiting-the-yas-marina-circuit.2U0AuXq2kXyz6OBxk4iJOc'


def projection(p, a, b):
    dx, dy = b[0]-a[0], b[1]-a[1]
    length = dx*dx+dy*dy
    u = max(0, min(1, ((p[0]-a[0])*dx+(p[1]-a[1])*dy)/length)) if length else 0
    q = [a[0]+u*dx, a[1]+u*dy]
    return math.dist(p, q), q, (dx, dy)


def pit_route(track, positions, entry, exit, event):
    span = max(max(p[0] for p in track)-min(p[0] for p in track),
               max(p[1] for p in track)-min(p[1] for p in track))
    if span <= 0:
        return {'status': 'unavailable', 'reason': 'Degenerate circuit coordinates.'}
    segments = list(zip(track, track[1:]+track[:1]))
    rows = [r for r in positions if entry-15 <= r[0] <= exit+25]
    if len(rows) < 6 or any(b[0]-a[0] > 2 for a, b in zip(rows, rows[1:])):
        return {'status': 'unavailable', 'reason': 'Pit-route coordinates are missing or contain a gap over 2 seconds.'}
    if rows[0][0] > entry or rows[-1][0] < exit:
        return {'status': 'unavailable', 'reason': 'Coordinates do not cover both pit timing lines.'}
    distances = [min(projection(r[1:3], a, b)[0] for a, b in segments) for r in rows]
    near = span*.0018  # 0.36 display units; centerline proximity, not road width.
    first = 0
    for i, r in enumerate(rows):
        if r[0] >= entry:
            break
        if distances[i] <= near:
            first = i
    last, merged = len(rows)-1, False
    for i in range(1, len(rows)-2):
        if rows[i][0] < exit+2 or max(distances[i:i+3]) > near:
            continue
        _, _, tangent = min((projection(rows[i][1:3], a, b) for a, b in segments), key=lambda q:q[0])
        motion = [rows[i+1][1]-rows[i-1][1], rows[i+1][2]-rows[i-1][2]]
        norm = math.hypot(*motion)*math.hypot(*tangent)
        # Absolute alignment: source track outline may be stored in either order.
        if norm and abs(sum(a*b for a,b in zip(motion,tangent)))/norm > .88:
            last, merged = i+2, True
            break
    rows = rows[first:last+1]
    if len(rows) < 4:
        return {'status':'unavailable', 'reason':'No distinct pit route could be resolved.'}
    lane_start = min(range(len(rows)), key=lambda i:abs(rows[i][0]-entry))
    lane_end = min(range(len(rows)), key=lambda i:abs(rows[i][0]-exit))
    points = [r[1:3] for r in rows]
    distance = [0.0]
    for a,b in zip(points,points[1:]):
        distance.append(distance[-1]+math.dist(a,b)*200/span)
    result = {'status':'recorded', 'points':points, 'times':[r[0] for r in rows],
              'distance':distance, 'lane_start':lane_start, 'lane_end':lane_end,
              'entry_time':entry, 'exit_time':exit, 'merge_resolved':merged,
              'height_units':'schematic scene units; not measured elevation',
              'heights':[0.0]*len(points), 'underpass':None,
              'note':'Entry branch, pit timing lines and exit route follow this driver’s recorded coordinates. Widths are illustrative.'}
    if event != 'abu-dhabi':
        return result
    crossings = []
    for i,(p,q) in enumerate(zip(points,points[1:])):
        if rows[i][0] < exit-3:
            continue
        ux,uy = q[0]-p[0],q[1]-p[1]
        for a,b in segments:
            vx,vy = b[0]-a[0],b[1]-a[1]
            den = ux*vy-uy*vx
            lengths = math.hypot(ux,uy)*math.hypot(vx,vy)
            if not lengths or abs(den)/lengths < .35:
                continue  # A parallel merge is not a tunnel crossing.
            wx,wy = a[0]-p[0],a[1]-p[1]
            t = (wx*vy-wy*vx)/den
            u = (wx*uy-wy*ux)/den
            if 0 <= t <= 1 and 0 <= u <= 1:
                crossings.append((distance[i]+t*(distance[i+1]-distance[i]),i,t))
    if crossings:
        center,i,t = crossings[0]
        # Broad ramps around a below-track plateau, sized for the display cars.
        def depth(s):
            gap = abs(s-center)
            if gap >= 8:
                return 0.0
            if gap <= 2.5:
                return -2.8
            u = (8-gap)/5.5
            return -2.8*u*u*(3-2*u)
        result['heights'] = [depth(s) for s in distance]
        result['underpass'] = {'center_distance':center, 'depth':-2.8,
            'crossing':[points[i][0]+t*(points[i+1][0]-points[i][0]),points[i][1]+t*(points[i+1][1]-points[i][1])],
            'reference':YAS_REFERENCE, 'schematic':True,
            'note':'Yas Marina’s pit exit crosses beneath the circuit. Tunnel depth and ramps are schematic; XY follows the recorded path.'}
    else:
        result['note'] += ' Yas Marina underpass could not be located from this stop’s coordinates; no tunnel depth is invented.'
    return result


def pit_windows(laps, start, end):
    indexed = {(str(r.get('driver')),r.get('lap')):r for r in laps}
    result = {}
    for (driver,lap),row in indexed.items():
        a,b = row.get('pit_in_ns'),indexed.get((driver,lap+1),{}).get('pit_out_ns') if type(lap) is int else None
        if not isinstance(a,(int,float)) or not isinstance(b,(int,float)):
            continue
        a,b = a/1e9,b/1e9
        if math.isfinite(a) and math.isfinite(b) and 0 < b-a <= 110 and b+30 >= start and a-20 <= end:
            result.setdefault(driver,[]).append([a,b])
    return result
