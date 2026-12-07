// Decode actual browser screenshots so motion checks measure painted pixels.
const {inflateSync}=require('node:zlib');

function decodePng(buffer){
  if(!buffer.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))throw Error('Not a PNG');
  let width,height,channels;const chunks=[];
  for(let offset=8;offset<buffer.length;){
    const size=buffer.readUInt32BE(offset),type=buffer.toString('ascii',offset+4,offset+8),data=buffer.subarray(offset+8,offset+8+size);
    if(type==='IHDR'){
      width=data.readUInt32BE(0);height=data.readUInt32BE(4);channels=data[9]===2?3:data[9]===6?4:0;
      if(data[8]!==8||!channels||data[12]!==0)throw Error('Unsupported screenshot PNG');
    }
    if(type==='IDAT')chunks.push(data);
    offset+=size+12;
  }
  const raw=inflateSync(Buffer.concat(chunks)),stride=width*channels,pixels=Buffer.alloc(stride*height);
  const paeth=(a,b,c)=>{const p=a+b-c,x=Math.abs(p-a),y=Math.abs(p-b),z=Math.abs(p-c);return x<=y&&x<=z?a:y<=z?b:c;};
  for(let y=0;y<height;y++){
    const filter=raw[y*(stride+1)],source=y*(stride+1)+1,row=y*stride;
    if(filter>4)throw Error('Invalid PNG filter');
    for(let x=0;x<stride;x++){
      const left=x>=channels?pixels[row+x-channels]:0,up=y?pixels[row+x-stride]:0,corner=y&&x>=channels?pixels[row+x-stride-channels]:0;
      const predictor=filter===1?left:filter===2?up:filter===3?Math.floor((left+up)/2):filter===4?paeth(left,up,corner):0;
      pixels[row+x]=(raw[source+x]+predictor)&255;
    }
  }
  return {width,height,channels,pixels};
}

function frameDifference(a,b,box){
  if(a.width!==b.width||a.height!==b.height||a.channels!==b.channels)throw Error('Frame dimensions changed');
  const x0=Math.max(0,Math.ceil(box.x)),x1=Math.min(a.width,Math.floor(box.x+box.width));
  const y0=Math.max(0,Math.ceil(box.y)),y1=Math.min(a.height,Math.floor(box.y+box.height));
  let sum=0,changed=0,count=0;
  for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){
    const i=(y*a.width+x)*a.channels;let max=0;
    for(let c=0;c<3;c++){const delta=Math.abs(a.pixels[i+c]-b.pixels[i+c]);sum+=delta;max=Math.max(max,delta);}
    if(max>=4)changed++;count++;
  }
  if(!count)throw Error('Empty frame comparison region');
  return {mean:sum/(count*3),changedFraction:changed/count,pixels:count};
}
module.exports={decodePng,frameDifference};
