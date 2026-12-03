const crypto=require('node:crypto');
const d=require('./drive');
const MAX_QR_BYTES=2*1024*1024;
const PAYMENT_URL=d.FIRESTORE+'/settings/payment';
const IMAGE_TYPES={'image/png':'png','image/jpeg':'jpg','image/webp':'webp'};
function validateImage(value){
 const mimeType=value?.mimeType,data=value?.data;
 if(!IMAGE_TYPES[mimeType]||typeof data!=='string'||!data.length||data.length>Math.ceil(MAX_QR_BYTES/3)*4||!/^[A-Za-z0-9+/]*={0,2}$/.test(data))d.fail(400,'Choose a PNG, JPG or WebP payment QR up to 2 MB.');
 const bytes=Buffer.from(data,'base64');
 if(!bytes.length||bytes.length>MAX_QR_BYTES||bytes.toString('base64')!==data)d.fail(400,'Invalid payment QR image.');
 const valid=mimeType==='image/png'?bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex')):mimeType==='image/jpeg'?bytes.length>=3&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255:bytes.length>=12&&bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP';
 if(!valid)d.fail(400,'This file is not a supported image.');
 return{bytes,mimeType,name:'payment-qr.'+IMAGE_TYPES[mimeType]};
}
async function settings(){
 const response=await d.request(PAYMENT_URL);
 if(response.status===404)return null;
 if(!response.ok)d.fail(503,'Cannot load payment settings.');
 return response.json();
}
function receiptFromSettings(doc){
 const fields=doc?.fields?.qrFile?.mapValue?.fields;
 if(!fields)return null;
 const receipt=d.receiptForFields(fields,'payment-qr');
 if(receipt.size>MAX_QR_BYTES||!IMAGE_TYPES[receipt.mimeType])d.fail(400,'Invalid payment QR receipt.');
 return receipt;
}
async function folder(connection){
 const parent=connection.folderId.replace(/['\\]/g,'');
 const q=`'${parent}' in parents and trashed = false and mimeType = 'application/vnd.google-apps.folder' and appProperties has { key='source' and value='${d.SOURCE}' } and appProperties has { key='purpose' and value='payment-qr' }`;
 const listed=await d.driveRequest(connection,'https://www.googleapis.com/drive/v3/files?'+new URLSearchParams({q,fields:'files(id)',pageSize:'1'}));
 if(!listed.ok)d.fail(502,'Could not find the payment QR folder.');
 const existing=(await listed.json()).files?.[0]?.id;if(existing)return existing;
 const created=await d.driveRequest(connection,'https://www.googleapis.com/drive/v3/files?fields=id',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:'Shop Payment QR',mimeType:'application/vnd.google-apps.folder',parents:[connection.folderId],appProperties:{source:d.SOURCE,purpose:'payment-qr'}})});
 if(!created.ok)d.fail(502,'Could not create the payment QR folder.');
 const id=(await created.json()).id;if(!id)d.fail(502,'Payment QR folder is unavailable.');return id;
}
async function verify(connection,receipt){
 const response=await d.driveRequest(connection,'https://www.googleapis.com/drive/v3/files/'+encodeURIComponent(receipt.id)+'?fields=id,parents,appProperties,size,mimeType,trashed');
 if(response.status===404)return null;
 if(!response.ok)d.fail(502,'Could not check the payment QR image.');
 const asset=await response.json();
 if(asset.trashed||Number(asset.size)!==receipt.size||asset.mimeType!==receipt.mimeType||!asset.parents?.includes(receipt.folderId)||asset.appProperties?.source!==d.SOURCE||asset.appProperties?.purpose!=='payment-qr'||asset.appProperties?.uploadId!==receipt.uploadId)d.fail(403,'The payment QR image does not match its receipt.');
 const parent=await d.driveRequest(connection,'https://www.googleapis.com/drive/v3/files/'+encodeURIComponent(receipt.folderId)+'?fields=parents,mimeType,appProperties,trashed');
 if(!parent.ok)d.fail(403,'Payment QR folder is unavailable.');
 const f=await parent.json();
 if(f.trashed||f.mimeType!=='application/vnd.google-apps.folder'||!f.parents?.includes(connection.folderId)||f.appProperties?.source!==d.SOURCE||f.appProperties?.purpose!=='payment-qr')d.fail(403,'Payment QR folder does not belong to this shop.');
 return asset;
}
async function upload(connection,image,token){
 const previous=await settings(),parentId=await folder(connection),uploadId=crypto.randomUUID();
 const boundary='GianelynQr'+crypto.randomBytes(12).toString('hex');
 const metadata={name:image.name,mimeType:image.mimeType,parents:[parentId],appProperties:{source:d.SOURCE,purpose:'payment-qr',uploadId}};
 const payload=Buffer.concat([Buffer.from('--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n'+JSON.stringify(metadata)+'\r\n--'+boundary+'\r\nContent-Type: '+image.mimeType+'\r\n\r\n'),image.bytes,Buffer.from('\r\n--'+boundary+'--\r\n')]);
 const created=await d.driveRequest(connection,'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,size,mimeType',{method:'POST',headers:{'Content-Type':'multipart/related; boundary='+boundary},body:payload});
 if(!created.ok)d.fail(502,'Could not upload the payment QR to Drive.');
 const asset=await created.json();
 if(!asset.id||Number(asset.size)!==image.bytes.length||asset.mimeType!==image.mimeType)d.fail(502,'The payment QR upload could not be verified.');
 const receipt=d.seal({id:asset.id,size:image.bytes.length,mimeType:image.mimeType,folderId:parentId,uploadId,purpose:'payment-qr'},'receipt');
 const fields={qrUrl:{stringValue:'/api/payment-qr?v='+encodeURIComponent(asset.id)},qrFile:{mapValue:{fields:{storage:{stringValue:'drive'},driveFileId:{stringValue:asset.id},receipt:{stringValue:receipt},byteSize:{integerValue:String(image.bytes.length)},mimeType:{stringValue:image.mimeType}}}}};
 const saved=await d.request(PAYMENT_URL+'?updateMask.fieldPaths=qrUrl&updateMask.fieldPaths=qrFile',{method:'PATCH',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({fields})});
 if(!saved.ok){
  await d.driveRequest(connection,'https://www.googleapis.com/drive/v3/files/'+encodeURIComponent(asset.id),{method:'DELETE'}).catch(()=>{});
  d.fail(502,'Could not save the payment QR. The previous image is unchanged.');
 }
 try{
  const old=receiptFromSettings(previous);
  if(old&&old.id!==asset.id&&await verify(connection,old)){
   const removed=await d.driveRequest(connection,'https://www.googleapis.com/drive/v3/files/'+encodeURIComponent(old.id),{method:'DELETE'});
   if(!removed.ok&&removed.status!==404)console.warn('Previous payment QR cleanup failed.');
  }
 }catch{console.warn('Previous payment QR cleanup failed.');}
 return{saved:true,url:fields.qrUrl.stringValue};
}
module.exports={MAX_QR_BYTES,validateImage,settings,receiptFromSettings,verify,upload};
