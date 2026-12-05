"""Prepare the user-supplied CC-BY GLB for a lightweight, recolorable display.

Usage: python scripts/prepare_car.py /path/to/2026_ferrari_sf-26.glb
Geometry is preserved; brand textures, UVs and tangents are removed. No decimation.
"""
import argparse
import gzip
import hashlib
import json
import struct
from pathlib import Path


def prepare(source, destination):
    raw=Path(source).read_bytes()
    magic,version,total=struct.unpack_from('<4sII',raw)
    if magic!=b'glTF' or version!=2 or total!=len(raw):raise ValueError('Expected a complete GLB 2 file.')
    n,kind=struct.unpack_from('<II',raw,12)
    doc=json.loads(raw[20:20+n]);offset=20+n
    size,kind=struct.unpack_from('<II',raw,offset);binary=raw[offset+8:offset+8+size]
    if doc.get('animations') or doc.get('skins'):raise ValueError('This preparation supports rigid display models only.')
    used=set()
    for mesh in doc['meshes']:
        for primitive in mesh['primitives']:
            primitive['attributes']={k:v for k,v in primitive['attributes'].items() if not k.startswith('TEXCOORD') and k!='TANGENT'}
            used.update(primitive['attributes'].values())
            if 'indices' in primitive:used.add(primitive['indices'])
    accessors=sorted(used);remap={old:i for i,old in enumerate(accessors)}
    for mesh in doc['meshes']:
        for primitive in mesh['primitives']:
            primitive['attributes']={k:remap[v] for k,v in primitive['attributes'].items()}
            if 'indices' in primitive:primitive['indices']=remap[primitive['indices']]
    doc['accessors']=[doc['accessors'][i] for i in accessors]
    views=sorted({a['bufferView'] for a in doc['accessors']});mapping={old:i for i,old in enumerate(views)}
    out=bytearray();new_views=[]
    for index in views:
        view=dict(doc['bufferViews'][index]);start=view.get('byteOffset',0)
        while len(out)%4:out.append(0)
        new_offset=len(out);out.extend(binary[start:start+view['byteLength']]);view.update(buffer=0,byteOffset=new_offset);new_views.append(view)
    for a in doc['accessors']:a['bufferView']=mapping[a['bufferView']]
    for m in doc['materials']:
        name=m.get('name','').lower();paint='paint' in name
        m['pbrMetallicRoughness']={'baseColorFactor':([.8,.012,.045,1] if paint else [.045,.055,.065,1]),'roughnessFactor':.35 if paint else .65,'metallicFactor':.3 if paint else .05}
        for key in ('normalTexture','occlusionTexture','emissiveTexture','extensions'):m.pop(key,None)
        if 'decal' in name or name=='numbers':m.update(alphaMode='BLEND',pbrMetallicRoughness={'baseColorFactor':[0,0,0,0]})
    for key in ('images','textures','samplers'):doc.pop(key,None)
    doc['bufferViews']=new_views;doc['buffers']=[{'byteLength':len(out)}]
    doc.setdefault('asset',{}).setdefault('extras',{})['butterfly_lap_modifications']='Texture-free, recolorable derivative; original geometry preserved. Display model, not historical chassis reconstruction.'
    encoded=json.dumps(doc,separators=(',',':')).encode()
    encoded+=b' '*((-len(encoded))%4);out.extend(b'\0'*((-len(out))%4))
    glb=struct.pack('<4sII',b'glTF',2,12+8+len(encoded)+8+len(out))+struct.pack('<II',len(encoded),0x4e4f534a)+encoded+struct.pack('<II',len(out),0x004e4942)+out
    zipped=gzip.compress(glb,mtime=0)
    target=Path(destination);target.parent.mkdir(parents=True,exist_ok=True);target.write_bytes(zipped)
    return {'path':str(target),'bytes':len(zipped),'uncompressed_bytes':len(glb),'sha256':hashlib.sha256(zipped).hexdigest(),'asset':doc['asset']}


if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('source');parser.add_argument('--output',default='static/assets/car.glb.gz');args=parser.parse_args()
    print(json.dumps(prepare(args.source,args.output),indent=2))
