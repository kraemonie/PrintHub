const test = require('node:test');
const assert = require('node:assert/strict');
const { Readable } = require('node:stream');
const path = require('node:path');
process.env.GOOGLE_DRIVE_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
process.env.GOOGLE_DRIVE_CLIENT_ID = 'test-client';
process.env.GOOGLE_DRIVE_CLIENT_SECRET = 'test-secret';
process.env.GOOGLE_DRIVE_REDIRECT_URI = 'https://printhub-portal.vercel.app/api/drive-callback';
const modulePath = path.resolve(__dirname, '../lib/drive.js');
const load = () => { assert.ok(require('node:fs').existsSync(modulePath), 'Drive backend must exist'); return require(modulePath); };
function response() { return {statusCode:200,headers:{},setHeader(k,v){this.headers[k.toLowerCase()]=v},status(n){this.statusCode=n;return this},json(v){this.body=v;return this},end(v){this.body=v;return this}}; }
async function withFetch(fn, body) { const saved=global.fetch;global.fetch=fn;try{return await body()}finally{global.fetch=saved} }

test('connection secrets are encrypted and purpose-bound; tamper and expiry are rejected',()=>{
 const d=load(); const sealed=d.seal({refreshToken:'private-token',expiresAt:Date.now()+10000},'connection');
 assert.ok(!sealed.includes('private-token'));
 assert.equal(d.unseal(sealed,'connection').refreshToken,'private-token');
 assert.throws(()=>d.unseal(sealed,'upload'));
 const changed=sealed.slice(0,20)+(sealed[20]==='A'?'B':'A')+sealed.slice(21);
 assert.throws(()=>d.unseal(changed,'connection'));
 assert.throws(()=>d.unseal(d.seal({expiresAt:Date.now()-1},'upload'),'upload'));
});
test('accepts the inclusive 50 MiB limit and rejects empty, oversized, and executable files',()=>{
 const d=load(); assert.equal(d.validateFile({name:'print.pdf',size:50*1024*1024}).size,50*1024*1024);
 for(const size of [0,-1,50*1024*1024+1,1.2])assert.throws(()=>d.validateFile({name:'print.pdf',size}));
 assert.throws(()=>d.validateFile({name:'print.html',size:1}));
 assert.throws(()=>d.validateFile({name:'../print.pdf',size:1}));
});
test('chunks stay below Vercel limit and may only end short at EOF',()=>{
 const d=load(),total=25*1024*1024;
 assert.deepEqual(d.chunkRange(0,4*1024*1024,total),{start:0,end:4*1024*1024-1,total});
 assert.deepEqual(d.chunkRange(24*1024*1024,1024*1024,total),{start:24*1024*1024,end:total-1,total});
 for(const args of [[0,4*1024*1024+1,total],[1,4*1024*1024,total],[0,1024,total],[total,1,total]])assert.throws(()=>d.chunkRange(...args));
});
test('upload tickets cannot redirect the backend to arbitrary hosts',()=>{
 const d=load(); assert.equal(d.validSessionUrl('https://www.googleapis.com/upload/drive/v3/files?upload_id=abc'),true);
 for(const url of ['http://www.googleapis.com/upload/drive/v3/files','https://evil.example/upload/drive/v3/files','https://www.googleapis.com.evil.example/upload/drive/v3/files','https://www.googleapis.com/drive/v3/files','https://user@www.googleapis.com/upload/drive/v3/files'])assert.equal(d.validSessionUrl(url),false);
});
test('unauthenticated admins cannot initiate OAuth or read private files',async()=>{
 load();
 for(const [file,method] of [['drive-connect','POST'],['drive-file','GET']]){
 const res=response();await require('../api/'+file)({method,headers:{},query:{}},res);assert.equal(res.statusCode,401);
 }
});
test('OAuth callback rejects invalid state before calling Google',async()=>{
 load();const res=response();await withFetch(()=>{throw Error('Must not contact Google')},async()=>{
 await require('../api/drive-callback')({method:'GET',headers:{},query:{code:'stolen',state:'bad'}},res);
 });assert.equal(res.statusCode,303);assert.match(res.headers.location,/drive=error/);
});
test('a completed upload only returns a receipt after Google confirms exact size',async()=>{
 const d=load();const ticket=d.seal({url:'https://www.googleapis.com/upload/drive/v3/files?upload_id=abc',name:'print.pdf',mimeType:'application/pdf',size:1,folderId:'folder',uploadId:'upload',expiresAt:Date.now()+10000},'upload');
 await withFetch(async url=>{
 if(String(url).includes('firestore.googleapis.com'))return new Response(JSON.stringify({fields:{driveConnection:{stringValue:d.seal({refreshToken:'refresh',folderId:'folder',email:d.SHOP_EMAIL},'connection')}}}));
 if(String(url).includes('oauth2.googleapis.com'))return new Response(JSON.stringify({access_token:'access',expires_in:3600}));
 return new Response(JSON.stringify({id:'file',size:'2'}));
 },async()=>{
 const req=Readable.from([Buffer.from('a')]);req.method='POST';req.headers={'x-upload-ticket':ticket,'x-upload-offset':'0','content-length':'1'};req.query={};const res=response();await require('../api/drive-chunk')(req,res);
 assert.equal(res.statusCode,502);assert.equal(res.body.receipt,undefined);
 });
});
test('a forged Drive receipt cannot be used to delete a file',()=>{
 const d=load();assert.throws(()=>d.receiptForFields({driveFileId:{stringValue:'victim'},receipt:{stringValue:'forged'}}));
 const receipt=d.seal({id:'real',size:100,folderId:'folder',uploadId:'upload'},'receipt');
 assert.throws(()=>d.receiptForFields({driveFileId:{stringValue:'victim'},receipt:{stringValue:receipt}}));
});
test('partial upload is reported without leaking session credentials',async()=>{
 const d=load();const ticket=d.seal({url:'https://www.googleapis.com/upload/drive/v3/files?upload_id=secret',name:'print.pdf',mimeType:'application/pdf',size:8*1024*1024,folderId:'folder',uploadId:'upload',expiresAt:Date.now()+10000},'upload');
 await withFetch(async url=>{
 if(String(url).includes('firestore.googleapis.com'))return new Response(JSON.stringify({fields:{driveConnection:{stringValue:d.seal({refreshToken:'refresh',folderId:'folder',email:d.SHOP_EMAIL},'connection')}}}));
 if(String(url).includes('oauth2.googleapis.com'))return new Response(JSON.stringify({access_token:'access',expires_in:3600}));
 return new Response(null,{status:308,headers:{Range:'bytes=0-4194303'}});
 },async()=>{
 const req=Readable.from([Buffer.alloc(4*1024*1024)]);req.method='POST';req.headers={'x-upload-ticket':ticket,'x-upload-offset':'0','content-length':String(4*1024*1024)};const res=response();await require('../api/drive-chunk')(req,res);
 assert.equal(res.statusCode,200);assert.deepEqual(res.body,{complete:false,nextOffset:4*1024*1024});
 });
});
test('deleting a Drive order removes its file before deleting the Firestore order',async()=>{
 const d=load(),receipt=d.seal({id:'file',size:1,folderId:'folder',uploadId:'upload'},'receipt');const mutations=[];
 await withFetch(async (url,options={})=>{
 const u=String(url);if(options.method==='DELETE')mutations.push(u);
 if(u.includes('settings/storage'))return new Response(JSON.stringify({fields:{driveConnection:{stringValue:d.seal({refreshToken:'refresh',folderId:'folder',email:d.SHOP_EMAIL},'connection')}}}));
 if(u.includes('oauth2.googleapis.com'))return new Response(JSON.stringify({access_token:'access',expires_in:3600}));
 if(u.includes('/orders/')&&options.method!=='DELETE')return new Response(JSON.stringify({updateTime:'now',fields:{files:{arrayValue:{values:[{mapValue:{fields:{storage:{stringValue:'drive'},driveFileId:{stringValue:'file'},receipt:{stringValue:receipt}}}}]}}}}));
 if(u.includes('googleapis.com/drive/v3/files/file')&&options.method!=='DELETE')return new Response(JSON.stringify({id:'file',size:'1',parents:['folder'],appProperties:{source:d.SOURCE,uploadId:'upload'}}));
 return new Response(null,{status:204});
 },async()=>{const res=response();await require('../api/delete-order')({method:'POST',headers:{authorization:'Bearer firebase'},body:{code:'PR-TEST'}},res);assert.equal(res.statusCode,200);assert.equal(mutations.length,2);assert.match(mutations[0],/drive\/v3\/files\/file/);assert.match(mutations[1],/orders\/PR-TEST/);});
});
test('cleanup failure preserves the order for retry',async()=>{
 const d=load(),receipt=d.seal({id:'file',size:1,folderId:'folder',uploadId:'upload'},'receipt');let removedOrder=false;
 await withFetch(async (url,options={})=>{
 const u=String(url);if(u.includes('/orders/')&&options.method==='DELETE')removedOrder=true;
 if(u.includes('settings/storage'))return new Response(JSON.stringify({fields:{driveConnection:{stringValue:d.seal({refreshToken:'refresh',folderId:'folder',email:d.SHOP_EMAIL},'connection')}}}));
 if(u.includes('oauth2.googleapis.com'))return new Response(JSON.stringify({access_token:'access',expires_in:3600}));
 if(u.includes('/orders/'))return new Response(JSON.stringify({updateTime:'now',fields:{files:{arrayValue:{values:[{mapValue:{fields:{storage:{stringValue:'drive'},driveFileId:{stringValue:'file'},receipt:{stringValue:receipt}}}}]}}}}));
 if(options.method==='DELETE')return new Response('{}',{status:500});
 return new Response(JSON.stringify({id:'file',size:'1',parents:['folder'],appProperties:{source:d.SOURCE,uploadId:'upload'}}));
 },async()=>{const res=response();await require('../api/delete-order')({method:'POST',headers:{authorization:'Bearer firebase'},body:{code:'PR-TEST'}},res);assert.equal(res.statusCode,502);assert.equal(removedOrder,false);});
});
