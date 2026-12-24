// Extrae todas las piezas 'economy' a un formato simple: por estructura, posiciones, normales, índices.
import {NodeIO} from '@gltf-transform/core';import {ALL_EXTENSIONS} from '@gltf-transform/extensions';import {MeshoptDecoder} from 'meshoptimizer';import fs from 'fs';
await MeshoptDecoder.ready;const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.decoder':MeshoptDecoder});
const R='/tmp/an/_authorod_svitylo-3d-anatomy-data/package/releases/1.2.0/';const m=JSON.parse(fs.readFileSync(R+'manifest.json'));
const en=JSON.parse(fs.readFileSync(R+'names/en.json')).entries,la=JSON.parse(fs.readFileSync(R+'names/la.json')).entries;
const mesh2s=new Map();m.structures.forEach((s,i)=>(s.meshes||[]).forEach(k=>mesh2s.set(k,i)));
const parts=[];const blobs=[];let off=0;const Q=process.argv[2]||'economy';
for(const c of m.chunks){if(!['skeletal','muscular','visceral','cardiovascular','nervous','lymphoid','regions'].includes(c.system))continue;
 const d=await io.read(R+c.files[Q].path);const nd=d.getRoot().listNodes().find(n=>n.getMesh()),M=nd.getWorldMatrix(),p=nd.getMesh().listPrimitives()[0];
 const P=p.getAttribute('POSITION'),N=p.getAttribute('NORMAL'),ID=p.getAttribute('_ID'),ix=p.getIndices().getArray();const v=[],id=[];
 const g=new Map();for(let t=0;t<ix.length;t+=3){ID.getElement(ix[t],id);const k=id[0];if(!g.has(k))g.set(k,{mat:id[1],t:[]});g.get(k).t.push(ix[t],ix[t+1],ix[t+2])}
 if(parts.length==0)console.log('id sample',[...g.keys()].slice(0,5),c.meshStart,c.meshCount,nd.getExtras());
 for(const [k,o] of g){const map=new Map(),pos=[],nor=[],idx=[],mt=[];for(const q of o.t){let j=map.get(q);if(j===undefined){j=map.size;map.set(q,j);P.getElement(q,v);for(let r=0;r<3;r++)pos.push(M[r]*v[0]+M[4+r]*v[1]+M[8+r]*v[2]+M[12+r]);N.getElement(q,v);nor.push(...v.slice(0,3));ID.getElement(q,id);mt.push(id[1])}idx.push(j)}
  const mi=k; const si=mesh2s.get(mi)??mesh2s.get(c.meshStart+mi);const s=m.structures[si];if(!s){console.log('?',c.id,k);continue}
  const mb=Buffer.from(new Uint32Array(mt).buffer);const fb=Buffer.from(new Float32Array([...pos,...nor]).buffer),ib=Buffer.from(new Uint32Array(idx).buffer);
  let path=[],q=s.parent;while(q){path.unshift(en[q].name);q=m.structures.find(x=>x.id===q).parent}
  parts.push({id:s.id,system:s.system,name:en[s.id].name,la:la[s.id]?.name,side:s.side||'',path:path.join(' > '),color:m.materials[o.mat]?.color,mat:m.materials[o.mat]?.kind,nv:map.size,nt:idx.length/3,off});blobs.push(fb,ib,mb);off+=fb.length+ib.length+mb.length}
}
fs.writeFileSync('/tmp/an/mats.json',JSON.stringify(m.materials));fs.writeFileSync('/tmp/an/raw.bin',Buffer.concat(blobs));fs.writeFileSync('/tmp/an/raw.json',JSON.stringify(parts));console.log(parts.length,off/1e6);
