const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
process.env.GOOGLE_DRIVE_ENCRYPTION_KEY=Buffer.alloc(32,7).toString('base64');
process.env.GOOGLE_DRIVE_CLIENT_ID='test-client';process.env.GOOGLE_DRIVE_CLIENT_SECRET='test-secret';
process.env.CRON_SECRET='test-cron-secret';
const d=require('../lib/drive');
function load(){assert.ok(fs.existsSync(path.resolve(__dirname,'../api/cleanup-files.js')),'Retention worker must exist');return require('../api/cleanup-files')}
function response(){return{statusCode:200,headers:{},setHeader(k,v){this.headers[k]=v},status(n){this.statusCode=n;return this},json(value){this.body=value;return this},end(value){this.body=value;return this}}}
async function withFetch(fn,run){const previous=global.fetch;global.fetch=fn;try{return await run()}finally{global.fetch=previous}}
test('cleanup requires the cron secret before contacting storage',async()=>{
 const handler=load();await withFetch(()=>{throw Error('No network allowed')},async()=>{for(const headers of [{},{authorization:'Bearer wrong'}]){const res=response();await handler({method:'GET',headers},res);assert.equal(res.statusCode,401)}});
});
test('storage requests preserve cancellation from a cleanup time budget',async()=>{
 load();const controller=new AbortController();controller.abort();
 await withFetch(async(url,options)=>{assert.equal(options.signal.aborted,true);return new Response('{}')},async()=>{await d.request('https://example.invalid',{signal:controller.signal})});
});
test('only matching shop uploads at least ten days old are eligible',()=>{
 const handler=load(),now=Date.parse('2026-11-20T12:00:00Z');
 const base={id:'old-file',createdTime:'2026-11-10T12:00:00Z',parents:['folder'],appProperties:{source:d.SOURCE},mimeType:'text/plain',trashed:false};
 assert.equal(handler.eligible(base,'folder',now),true);
 for(const patch of [{createdTime:'2026-11-10T12:00:00.001Z'},{createdTime:'bad-date'},{parents:['other']},{appProperties:{source:'other'}},{mimeType:'application/vnd.google-apps.folder'},{trashed:true},{id:'../unsafe'}])assert.equal(handler.eligible({...base,...patch},'folder',now),false);
});
test('daily cleanup deletes expired files and never touches recent or unrelated files',async()=>{
 const handler=load(),deleted=[];let query='';
 const old=new Date(Date.now()-11*24*3600*1000).toISOString(),recent=new Date().toISOString();
 await withFetch(async(url,options={})=>{
 const u=String(url);
 if(u.includes('firestore.googleapis.com'))return new Response(JSON.stringify({fields:{driveConnection:{stringValue:d.seal({refreshToken:'cleanup-refresh',folderId:'folder',email:d.SHOP_EMAIL},'connection')}}}));
 if(u.includes('oauth2.googleapis.com'))return new Response(JSON.stringify({access_token:'access',expires_in:3600}));
 if(options.method==='DELETE'){deleted.push(u.split('/').pop());return new Response(null,{status:204})}
 query=new URL(u).searchParams.get('q');return new Response(JSON.stringify({files:[
 {id:'old',createdTime:old,parents:['folder'],appProperties:{source:d.SOURCE},mimeType:'text/plain'},
 {id:'recent',createdTime:recent,parents:['folder'],appProperties:{source:d.SOURCE},mimeType:'text/plain'},
 {id:'unrelated',createdTime:old,parents:['other'],appProperties:{source:d.SOURCE},mimeType:'text/plain'}
 ]}));
 },async()=>{const res=response();await handler({method:'GET',headers:{authorization:'Bearer '+process.env.CRON_SECRET}},res);assert.equal(res.statusCode,200);assert.equal(res.body.deleted,1);assert.deepEqual(deleted,['old']);assert.match(query,/createdTime <=/);assert.match(query,/appProperties has/);assert.match(query,/'folder' in parents/)});
});
test('cleanup reports individual failures and retries already deleted files safely',async()=>{
 const handler=load(),old=new Date(Date.now()-11*24*3600*1000).toISOString();
 await withFetch(async(url,options={})=>{
 const u=String(url);if(u.includes('firestore.googleapis.com'))return new Response(JSON.stringify({fields:{driveConnection:{stringValue:d.seal({refreshToken:'cleanup-refresh',folderId:'folder',email:d.SHOP_EMAIL},'connection')}}}));
 if(u.includes('oauth2.googleapis.com'))return new Response(JSON.stringify({access_token:'access',expires_in:3600}));
 if(options.method==='DELETE')return new Response(null,{status:u.endsWith('/gone')?404:500});
 return new Response(JSON.stringify({files:['gone','failed'].map(id=>({id,createdTime:old,parents:['folder'],appProperties:{source:d.SOURCE},mimeType:'text/plain'}))}));
 },async()=>{const res=response();await handler({method:'GET',headers:{authorization:'Bearer '+process.env.CRON_SECRET}},res);assert.equal(res.statusCode,200);assert.equal(res.body.deleted,1);assert.equal(res.body.failed,1)});
});
test('admin cannot download a file that passed its ten-day expiry',async()=>{
 load();const receipt=d.seal({id:'file',size:1,folderId:'folder',uploadId:'upload'},'receipt');let mediaRead=false;
 await withFetch(async(url)=>{
 const u=String(url);if(u.includes('/orders?'))return new Response(JSON.stringify({documents:[]}));
 if(u.includes('/orders/'))return new Response(JSON.stringify({fields:{files:{arrayValue:{values:[{mapValue:{fields:{storage:{stringValue:'drive'},driveFileId:{stringValue:'file'},receipt:{stringValue:receipt}}}}]}}}}));
 if(u.includes('settings/storage'))return new Response(JSON.stringify({fields:{driveConnection:{stringValue:d.seal({refreshToken:'cleanup-refresh',folderId:'folder',email:d.SHOP_EMAIL},'connection')}}}));
 if(u.includes('oauth2.googleapis.com'))return new Response(JSON.stringify({access_token:'access',expires_in:3600}));
 if(u.includes('alt=media')){mediaRead=true;return new Response('a')}
 return new Response(JSON.stringify({id:'file',size:'1',parents:['folder'],appProperties:{source:d.SOURCE,uploadId:'upload'},createdTime:new Date(Date.now()-11*24*3600*1000).toISOString()}));
 },async()=>{const res=response();await require('../api/drive-file')({method:'GET',headers:{authorization:'Bearer admin'},query:{code:'PR-TEST',index:'0',start:'0'}},res);assert.equal(res.statusCode,410);assert.equal(mediaRead,false)});
});
