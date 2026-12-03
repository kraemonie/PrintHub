const crypto=require('node:crypto');
const d=require('../lib/drive');
module.exports=async function(req,res){
 d.noStore(res);
 if(req.method!=='POST')return res.status(405).json({error:'Method not allowed'});
 try{
  d.sameOrigin(req);const file=d.validateFile(d.body(req));
  const connection=await d.getConnection();if(!connection)d.fail(503,'The shop has not connected Google Drive.');
  const uploadId=crypto.randomUUID();
  const started=await d.driveRequest(connection,'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,size,mimeType,createdTime',{method:'POST',headers:{'Content-Type':'application/json; charset=UTF-8','X-Upload-Content-Type':file.mimeType,'X-Upload-Content-Length':String(file.size)},body:JSON.stringify({name:file.name,mimeType:file.mimeType,parents:[connection.folderId],appProperties:{source:d.SOURCE,uploadId}})});
  if(!started.ok)d.fail(502,'Could not start the file upload. Please retry.');
  const url=started.headers.get('location');if(!d.validSessionUrl(url))d.fail(502,'The file upload session is unavailable.');
  const ticket=d.seal({...file,url,folderId:connection.folderId,uploadId,expiresAt:Date.now()+3600000},'upload');
  return res.status(200).json({ticket,chunkBytes:d.CHUNK_BYTES});
 }catch(e){return d.errorResponse(res,e);}
};
