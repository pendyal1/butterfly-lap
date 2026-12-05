import unittest
from app.pit_geometry import pit_route, pit_windows


def route_fixture():
    track=[[0,0],[1000,0],[1000,1000],[0,1000]]
    anchors=[[100,0,0],[110,200,-50],[120,400,-50],[130,800,-50],
             [140,1100,-50],[145,1100,200],[150,1000,400],[160,1000,800]]
    rows=[]
    for a,b in zip(anchors,anchors[1:]):
        for t in range(a[0],b[0]):
            u=(t-a[0])/(b[0]-a[0]);rows.append([t,a[1]+u*(b[1]-a[1]),a[2]+u*(b[2]-a[2])])
    rows.append(anchors[-1]);return track,rows


class PitGeometryTests(unittest.TestCase):
    def test_observed_xy_is_preserved_and_three_zones_are_ordered(self):
        track,rows=route_fixture();route=pit_route(track,rows,115,140,'monza')
        self.assertEqual(route['status'],'recorded');self.assertLess(route['lane_start'],route['lane_end'])
        self.assertGreater(route['lane_start'],0);self.assertLess(route['lane_end'],len(route['points'])-1)
        for time,p in zip(route['times'],route['points']):self.assertEqual(p,next(r[1:] for r in rows if r[0]==time))
        self.assertFalse(any(route['heights']));self.assertIsNone(route['underpass']);self.assertTrue(route['merge_resolved'])

    def test_only_yas_marina_crossing_gets_schematic_depth(self):
        track,rows=route_fixture();route=pit_route(track,rows,115,140,'abu-dhabi')
        self.assertTrue(route['underpass']['schematic']);self.assertEqual(route['underpass']['depth'],-2.8)
        self.assertLess(min(route['heights']),-2);self.assertEqual(route['heights'][0],0);self.assertEqual(route['heights'][-1],0)
        self.assertAlmostEqual(route['underpass']['crossing'][0],1000)
        shifted=[[t,x+3000,y-500] for t,x,y in rows]
        moved=pit_route([[x+3000,y-500] for x,y in track],shifted,115,140,'abu-dhabi')
        self.assertEqual(route['heights'],moved['heights'])

    def test_missing_samples_are_not_bridged(self):
        track,rows=route_fixture()
        self.assertEqual(pit_route(track,rows[:20]+rows[25:],115,140,'monza')['status'],'unavailable')
        self.assertEqual(pit_route(track,rows[:10],115,140,'monza')['status'],'unavailable')

    def test_no_crossing_does_not_invent_tunnel(self):
        track,rows=route_fixture();route=pit_route(track,rows[:41],115,130,'abu-dhabi')
        self.assertIsNone(route['underpass']);self.assertFalse(any(route['heights']))

    def test_field_windows_use_adjacent_laps_and_same_clock(self):
        rows=[{'driver':'4','lap':10,'pit_in_ns':120e9},{'driver':'4','lap':11,'pit_out_ns':145e9},
              {'driver':'44','lap':10,'pit_in_ns':125e9},{'driver':'44','lap':12,'pit_out_ns':150e9},
              {'driver':'1','lap':3,'pit_in_ns':0},{'driver':'1','lap':4,'pit_out_ns':120e9}]
        self.assertEqual(pit_windows(rows,100,160),{'4':[[120,145]]})
        self.assertEqual(pit_windows(rows,300,360),{})
