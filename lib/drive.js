const crypto = require('node:crypto');
const MAX_FILE_BYTES = 25 * 1024 * 1024;
const CHUNK_BYTES = 4 * 1024 * 1024;
const RETENTION_DAYS = 10;
const RETENTION_MS = RETENTION_DAYS * 24 * 60 * 60 * 1000;
const SHOP_EMAIL = 'gianelynprinting@gmail.com';
const SITE = 'https://printhub-portal.vercel.app';
const FIRESTORE = 'https://firestore.googleapis.com/v1/projects/printhub-portal-app/databases/(default)/documents';
const CONNECTION_URL = FIRESTORE + '/settings/storage';
const COOKIE = '__Host-gianelynDrive';
const SOURCE = 'gianelyn-printing-services';
const MIME = {
 pdf:'application/pdf',doc:'application/msword',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
 ppt:'application/vnd.ms-powerpoint',pptx:'application/vnd.openxmlformats-officedocument.presentationml.presentation',
 xls:'application/vnd.ms-excel',xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
 csv:'text/csv',txt:'text/plain',rtf:'application/rtf',odt:'application/vnd.oasis.opendocument.text',
 ods:'application/vnd.oasis.opendocument.spreadsheet',odp:'application/vnd.oasis.opendocument.presentation',
 jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',gif:'image/gif',webp:'image/webp',bmp:'image/bmp',tif:'image/tiff',tiff:'image/tiff'
};
class HttpError extends Error { constructor(status,message){super(message);this.status=status;} }
function fail(status,message){throw new HttpError(status,message)}
function key(){const value=Buffer.from(process.env.GOOGLE_DRIVE_ENCRYPTION_KEY||'','base64');if(value.length!==32)fail(503,'Drive connection is not configured.');return value;}
function seal(value,purpose){
 const iv=crypto.randomBytes(12),cipher=crypto.createCipheriv('aes-256-gcm',key(),iv);
 cipher.setAAD(Buffer.from('gianelyn:v1:'+purpose));
 const data=Buffer.concat([cipher.update(JSON.stringify(value),'utf8'),cipher.final()]);
 return Buffer.concat([iv,cipher.getAuthTag(),data]).toString('base64url');
}
function unseal(value,purpose){
 if(typeof value!=='string'||value.length>16000||!/^[\w-]+$/.test(value))fail(400,'Invalid or expired connection data.');
 try{
  const b=Buffer.from(value,'base64url');if(b.length<29)throw Error();
  const decipher=crypto.createDecipheriv('aes-256-gcm',key(),b.subarray(0,12));
  decipher.setAAD(Buffer.from('gianelyn:v1:'+purpose));decipher.setAuthTag(b.subarray(12,28));
  const data=JSON.parse(Buffer.concat([decipher.update(b.subarray(28)),decipher.final()]).toString());
  if(!data||typeof data!=='object'||(data.expiresAt!==undefined&&(!Number.isFinite(data.expiresAt)||data.expiresAt<Date.now())))throw Error();
  return data;
 }catch{fail(400,'Invalid or expired connection data.');}
}
function validateFile(value){
 const name=value?.name,size=value?.size;
 if(typeof name!=='string'||name.length<1||name.length>200||/[\x00-\x1f\x7f/\\]/.test(name))fail(400,'Choose a printable file with a valid name.');
 const extension=name.split('.').pop().toLowerCase(),mimeType=MIME[extension];
 if(!mimeType||!Number.isSafeInteger(size)||size<1||size>MAX_FILE_BYTES)fail(400,'Choose printable documents or images up to 25 MB each.');
 return {name,size,mimeType};
}
function chunkRange(start,length,total){
 if(!Number.isSafeInteger(start)||!Number.isSafeInteger(length)||!Number.isSafeInteger(total)||total<1||total>MAX_FILE_BYTES||start<0||start%CHUNK_BYTES||length<1||length>CHUNK_BYTES||start+length>total||(start+length<total&&length!==CHUNK_BYTES))fail(400,'Invalid file chunk.');
 return {start,end:start+length-1,total};
}
function validSessionUrl(value){try{const u=new URL(value);return u.protocol==='https:'&&u.hostname==='www.googleapis.com'&&!u.port&&!u.username&&!u.password&&u.pathname==='/upload/drive/v3/files'&&!!u.searchParams.get('upload_id');}catch{return false;}}
function body(req){try{const value=typeof req.body==='string'?JSON.parse(req.body):req.body;if(!value||typeof value!=='object'||Array.isArray(value))throw Error();return value;}catch{fail(400,'Invalid request.');}}
function noStore(res){res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');}
function errorResponse(res,error){const status=error instanceof HttpError?error.status:502;return res.status(status).json({error:error instanceof HttpError?error.message:'Storage is temporarily unavailable. Please retry.'});}
function sameOrigin(req){if(req.headers.origin!==SITE)fail(403,'Open the shop website to continue.');}
async function request(url,options={}){const timeout=AbortSignal.timeout(25000);return fetch(url,{...options,redirect:'manual',signal:options.signal?AbortSignal.any([options.signal,timeout]):timeout});}
async function adminToken(req){
 const authorization=req.headers.authorization||'';
 if(!/^Bearer [^\s]+$/.test(authorization))fail(401,'Please sign in to the admin website.');
 // Only users allowed to read this project's orders may administer storage.
 const response=await request(FIRESTORE+'/orders?pageSize=1',{headers:{authorization}});
 if(response.status===401||response.status===403)fail(403,'Your session cannot manage shop storage. Sign in again.');
 if(!response.ok)fail(503,'Cannot verify your admin session. Please retry.');
 return authorization.slice(7);
}
async function getConnection(signal){
 const response=await request(CONNECTION_URL,{signal});
 if(response.status===404)return null;
 if(!response.ok)fail(503,'Cannot load shop storage. Please retry.');
 const value=(await response.json()).fields?.driveConnection?.stringValue;
 if(!value)return null;
 const connection=unseal(value,'connection');
 if(connection.email!==SHOP_EMAIL||!connection.refreshToken||!connection.folderId)fail(503,'Reconnect the shop Google Drive.');
 return connection;
}
async function saveConnection(connection,firebaseToken){
 const response=await request(CONNECTION_URL+'?updateMask.fieldPaths=driveConnection',{method:'PATCH',headers:{Authorization:'Bearer '+firebaseToken,'Content-Type':'application/json'},body:JSON.stringify({fields:{driveConnection:{stringValue:seal(connection,'connection')}}})});
 if(!response.ok)fail(503,'Could not save the Drive connection. Sign in and reconnect.');
}
let tokenCache=null;
async function accessToken(connection,signal){
 if(tokenCache?.refreshToken===connection.refreshToken&&tokenCache.expiresAt>Date.now())return tokenCache.accessToken;
 const response=await request('https://oauth2.googleapis.com/token',{signal,method:'POST',body:new URLSearchParams({client_id:process.env.GOOGLE_DRIVE_CLIENT_ID||'',client_secret:process.env.GOOGLE_DRIVE_CLIENT_SECRET||'',refresh_token:connection.refreshToken,grant_type:'refresh_token'})});
 const data=await response.json();
 if(!response.ok||!data.access_token)fail(503,'The shop must reconnect Google Drive from the admin website.');
 tokenCache={refreshToken:connection.refreshToken,accessToken:data.access_token,expiresAt:Date.now()+Math.max(0,(Number(data.expires_in)||3600)-120)*1000};
 return data.access_token;
}
async function driveRequest(connection,url,options={}){
 const token=await accessToken(connection,options.signal);
 return request(url,{...options,headers:{...options.headers,Authorization:'Bearer '+token}});
}
function receiptForFields(fields,purpose='order'){
 const r=unseal(fields.receipt?.stringValue,'receipt');
 if((r.purpose||'order')!==purpose||!r.id||r.id!==fields.driveFileId?.stringValue||!r.folderId||!r.uploadId||!Number.isSafeInteger(r.size)||r.size<1||r.size>MAX_FILE_BYTES)fail(400,'File receipt is invalid. The order was kept.');
 return r;
}
async function verifyAsset(connection,receipt){
 const response=await driveRequest(connection,'https://www.googleapis.com/drive/v3/files/'+encodeURIComponent(receipt.id)+'?fields=id,parents,appProperties,size,mimeType,trashed,createdTime');
 if(response.status===404)return null;
 if(!response.ok)fail(502,'Could not check the Drive file. Please retry.');
 const asset=await response.json();
 if(receipt.folderId!==connection.folderId||!asset.parents?.includes(receipt.folderId)||asset.appProperties?.source!==SOURCE||asset.appProperties?.uploadId!==receipt.uploadId||Number(asset.size)!==receipt.size)fail(403,'File does not match the shop upload.');
 return asset;
}
async function deleteAsset(connection,receipt){
 if(!await verifyAsset(connection,receipt))return;
 const response=await driveRequest(connection,'https://www.googleapis.com/drive/v3/files/'+encodeURIComponent(receipt.id),{method:'DELETE'});
 if(!response.ok&&response.status!==404)fail(502,'Could not remove a Drive file. The order was kept; please retry.');
}
module.exports={MAX_FILE_BYTES,CHUNK_BYTES,RETENTION_DAYS,RETENTION_MS,SHOP_EMAIL,SITE,FIRESTORE,CONNECTION_URL,COOKIE,SOURCE,MIME,HttpError,fail,seal,unseal,validateFile,chunkRange,validSessionUrl,body,noStore,errorResponse,sameOrigin,request,adminToken,getConnection,saveConnection,accessToken,driveRequest,receiptForFields,verifyAsset,deleteAsset};
