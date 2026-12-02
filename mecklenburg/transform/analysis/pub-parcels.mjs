import { openCars } from '../carlib.mjs'; import { readFileSync, writeFileSync } from 'node:fs';
const W=`${process.env.MECKLENBURG_WORK_DIR}/`;
const nameOf=new Map(); for (const l of readFileSync(W+'work/county-v3/order.tsv','utf8').split('\n')) if(l){const [p,c]=l.split(/\s+/); nameOf.set(c,p);}
const pic=openCars([W+'work/pi-v5/published.car'],3_000_000); const J=c=>JSON.parse(pic.get(c));
const out=[]; for (const s of J('baguqeeraajzyiype7g3jysxc7jesbsdg275x6vxyq4afc4os4g77neh4glta').shards) for (const e of J(s['/']).properties) out.push(nameOf.get(e.property_cid['/'])??('?'+e.property_cid['/']));
writeFileSync(W+'work/sweep/a1/published-pi-parcels.txt', out.join('\n')+'\n'); console.log(out.length, out.filter(x=>x.startsWith('?')).length);
