const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
process.env.GOOGLE_DRIVE_ENCRYPTION_KEY=Buffer.alloc(32,7).toString('base64');
const d=require('../lib/drive');
function load(){assert.ok(fs.existsSync(path.resolve(__dirname,'../lib/payment.js')),'Drive payment image support must exist');return require('../lib/payment')}
const png=Buffer.from('89504e470d0a1a0a00000000','hex');
function response(){return{statusCode:200,headers:{},setHeader(k,v){this.headers[k]=v},status(n){this.statusCode=n;return this},json(v){this.body=v;return this},end(v){this.body=v;return this}}}
async function withFetch(fn,run){const previous=global.fetch;global.fetch=fn;try{return await run()}finally{global.fetch=previous}}
test('payment image validation rejects non-image payloads and oversized files',()=>{
 const p=load();assert.equal(p.validateImage({mimeType:'image/png',data:png.toString('base64')}).bytes.length,png.length);
 for(const image of [{mimeType:'image/svg+xml',data:Buffer.from('<svg/>').toString('base64')},{mimeType:'image/png',data:Buffer.from('<script/>').toString('base64')},{mimeType:'image/png',data:Buffer.alloc(2*1024*1024+1).toString('base64')}])assert.throws(()=>p.validateImage(image));
});
test('public QR receipts cannot be reused as order-file receipts',()=>{
 load();const receipt=d.seal({id:'qr',size:100,folderId:'qr-folder',uploadId:'upload',purpose:'payment-qr'},'receipt');
 const fields={driveFileId:{stringValue:'qr'},receipt:{stringValue:receipt}};
 assert.throws(()=>d.receiptForFields(fields));assert.equal(d.receiptForFields(fields,'payment-qr').id,'qr');
});
test('QR uploads require admin login',async()=>{
 load();await withFetch(()=>{throw Error('No network')},async()=>{const res=response();await require('../api/payment-qr')({method:'POST',headers:{},body:{}},res);assert.equal(res.statusCode,401)});
});
test('public QR rendering validates the dedicated folder and serves only image bytes',async()=>{
 const p=load(),receipt=d.seal({id:'qr',size:png.length,folderId:'qr-folder',uploadId:'upload',purpose:'payment-qr',mimeType:'image/png'},'receipt');
 await withFetch(async(url)=>{
 const u=String(url);
 if(u.includes('settings/storage'))return new Response(JSON.stringify({fields:{driveConnection:{stringValue:d.seal({refreshToken:'qr-refresh',folderId:'orders-folder',email:d.SHOP_EMAIL},'connection')}}}));
 if(u.includes('settings/payment'))return new Response(JSON.stringify({fields:{qrFile:{mapValue:{fields:{driveFileId:{stringValue:'qr'},receipt:{stringValue:receipt}}}}}}));
 if(u.includes('oauth2.googleapis.com'))return new Response(JSON.stringify({access_token:'access',expires_in:3600}));
 if(u.includes('alt=media'))return new Response(png);
 if(u.includes('/files/qr-folder'))return new Response(JSON.stringify({parents:['orders-folder'],mimeType:'application/vnd.google-apps.folder',appProperties:{source:d.SOURCE,purpose:'payment-qr'}}));
 return new Response(JSON.stringify({id:'qr',size:String(png.length),mimeType:'image/png',parents:['qr-folder'],appProperties:{source:d.SOURCE,purpose:'payment-qr',uploadId:'upload'}}));
 },async()=>{const res=response();await require('../api/payment-qr')({method:'GET',headers:{}},res);assert.equal(res.statusCode,200);assert.equal(res.headers['Content-Type'],'image/png');assert.deepEqual(res.body,png)});
});
test('automatic ten-day cleanup cannot select a payment QR file',()=>{
 load();assert.equal(require('../api/cleanup-files').eligible({id:'qr',parents:['orders-folder'],createdTime:'2020-01-01T00:00:00Z',mimeType:'image/png',appProperties:{source:d.SOURCE,purpose:'payment-qr'}},'orders-folder'),false);
});
