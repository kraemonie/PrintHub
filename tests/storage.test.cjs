const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
async function load(){const name=path.resolve(__dirname,'../storage.mjs');assert.ok(require('node:fs').existsSync(name),'Storage client must exist');return import(pathToFileURL(name));}
test('browser uploads exactly 25 MiB in seven chunks and returns verified metadata',async()=>{
 const s=await load(),original=global.fetch;const chunks=[];
 global.fetch=async(url,options={})=>{
 if(url==='/api/drive-upload')return new Response(JSON.stringify({ticket:'ticket',chunkBytes:4*1024*1024}));
 const start=Number(options.headers['X-Upload-Offset']);chunks.push([start,options.body.size]);
 const complete=start+options.body.size===25*1024*1024;
 return new Response(JSON.stringify(complete?{complete:true,file:{storage:'drive',driveFileId:'file',byteSize:25*1024*1024,receipt:'receipt'}}:{complete:false,nextOffset:start+options.body.size}));
 };
 try{const f=new Blob([new Uint8Array(25*1024*1024)]);Object.defineProperty(f,'name',{value:'test.pdf'});const result=await s.uploadFile(f,{provider:'drive',maxFileBytes:25*1024*1024});assert.equal(result.driveFileId,'file');assert.equal(chunks.length,7);assert.equal(chunks[6][1],1024*1024);assert.ok(chunks.every(([,length])=>length<=4*1024*1024));}finally{global.fetch=original}
});
test('browser rejects oversized files before contacting storage',async()=>{
 const s=await load(),original=global.fetch;let called=false;global.fetch=()=>{called=true;throw Error()};
 try{await assert.rejects(()=>s.uploadFile({name:'x.pdf',size:25*1024*1024+1},{provider:'drive',maxFileBytes:25*1024*1024}));assert.equal(called,false)}finally{global.fetch=original}
});
test('browser resumes from the confirmed offset after a lost chunk response',async()=>{
 const s=await load(),original=global.fetch;let lost=false;const starts=[];
 global.fetch=async(url,options={})=>{
 if(url==='/api/drive-upload')return new Response(JSON.stringify({ticket:'ticket',chunkBytes:4*1024*1024}));
 if(options.headers['X-Upload-Status']==='true')return new Response(JSON.stringify({complete:false,nextOffset:4*1024*1024}));
 const start=Number(options.headers['X-Upload-Offset']);starts.push(start);
 if(!lost){lost=true;throw Error('Network lost after Google received chunk')}
 return new Response(JSON.stringify({complete:true,file:{storage:'drive',driveFileId:'file',byteSize:5*1024*1024,receipt:'receipt'}}));
 };
 try{const file=new Blob([new Uint8Array(5*1024*1024)]);Object.defineProperty(file,'name',{value:'test.pdf'});await s.uploadFile(file,{provider:'drive',maxFileBytes:25*1024*1024});assert.deepEqual(starts,[0,4*1024*1024]);}finally{global.fetch=original}
});
test('private download checks complete length and authenticates every chunk',async()=>{
 const s=await load(),original=global.fetch;let calls=0;
 global.fetch=async(url,options)=>{assert.equal(options.headers.Authorization,'Bearer admin');calls++;return new Response(new Uint8Array(calls===1?4*1024*1024:1))};
 try{const blob=await s.readFile({storage:'drive',byteSize:4*1024*1024+1,mimeType:'application/pdf'},'PR-TEST',0,'admin');assert.equal(blob.size,4*1024*1024+1);assert.equal(calls,2);}finally{global.fetch=original}
});
test('files outside Drive are rejected without contacting another storage service',async()=>{
 const s=await load(),original=global.fetch;
 let called=false;global.fetch=async()=>{called=true;return new Response('old file')};
 try{await assert.rejects(()=>s.readFile({url:'https://other-storage.example/document.html',name:'document.html'},'PR-TEST',0,'admin'));assert.equal(called,false);}finally{global.fetch=original}
});
test('missing Drive connection never falls back to another file service',async()=>{
 const s=await load(),original=global.fetch;
 global.fetch=async()=>new Response('{}',{status:404});
 try{const response={statusCode:200,setHeader(){},status(n){this.statusCode=n;return this},json(v){this.body=v}};await require('../api/storage-status')({method:'GET'},response);assert.equal(response.body.provider,'drive');assert.equal(response.body.connected,false);assert.equal(response.body.maxFileBytes,25*1024*1024);}finally{global.fetch=original}
});
