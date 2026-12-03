const d=require('../lib/drive');
async function readChunk(req){
 if(Buffer.isBuffer(req.body))return req.body;
 let size=0,chunks=[];
 for await(const chunk of req){const b=Buffer.isBuffer(chunk)?chunk:Buffer.from(chunk);size+=b.length;if(size>d.CHUNK_BYTES)d.fail(413,'File chunk is too large.');chunks.push(b);}
 return Buffer.concat(chunks);
}
module.exports=async function(req,res){
 d.noStore(res);
 if(req.method!=='POST')return res.status(405).json({error:'Method not allowed'});
 try{
  const ticket=d.unseal(req.headers['x-upload-ticket'],'upload');
  if(!d.validSessionUrl(ticket.url))d.fail(400,'Invalid upload session.');
  const connection=await d.getConnection();if(!connection||connection.folderId!==ticket.folderId)d.fail(409,'Shop storage changed. Please restart the upload.');
  let uploaded;
  if(req.headers['x-upload-status']==='true'){
   uploaded=await d.driveRequest(connection,ticket.url,{method:'PUT',headers:{'Content-Length':'0','Content-Range':'bytes */'+ticket.size},body:Buffer.alloc(0)});
  }else{
   const declared=Number(req.headers['content-length']);if(!Number.isSafeInteger(declared)||declared<1||declared>d.CHUNK_BYTES)d.fail(413,'File chunk is too large or empty.');
   const data=await readChunk(req);if(data.length!==declared)d.fail(400,'Incomplete file chunk. Please retry.');
   const r=d.chunkRange(Number(req.headers['x-upload-offset']),data.length,ticket.size);
   uploaded=await d.driveRequest(connection,ticket.url,{method:'PUT',headers:{'Content-Type':ticket.mimeType,'Content-Length':String(data.length),'Content-Range':`bytes ${r.start}-${r.end}/${r.total}`},body:data});
  }
  if(uploaded.status===308){
   const range=uploaded.headers.get('range'),match=range?.match(/^bytes=0-(\d+)$/);
   const nextOffset=match?Number(match[1])+1:0;
   if(!Number.isSafeInteger(nextOffset)||nextOffset<0||nextOffset>=ticket.size||nextOffset%d.CHUNK_BYTES)d.fail(502,'The upload was interrupted. Please restart it.');
   return res.status(200).json({complete:false,nextOffset});
  }
  if(!uploaded.ok)d.fail(uploaded.status===404?410:502,'File upload failed. Please retry.');
  const file=await uploaded.json();
  if(typeof file.id!=='string'||!/^[\w-]+$/.test(file.id)||Number(file.size)!==ticket.size)d.fail(502,'Uploaded file size could not be verified. Please retry.');
  const receipt=d.seal({id:file.id,size:ticket.size,name:ticket.name,mimeType:ticket.mimeType,folderId:ticket.folderId,uploadId:ticket.uploadId},'receipt');
  const created=Date.parse(file.createdTime);
  const expiresAt=new Date((Number.isFinite(created)?created:Date.now())+d.RETENTION_MS).toISOString();
  return res.status(200).json({complete:true,file:{storage:'drive',driveFileId:file.id,receipt,byteSize:ticket.size,mimeType:ticket.mimeType,expiresAt,url:'https://drive.google.com/file/d/'+file.id+'/view'}});
 }catch(e){return d.errorResponse(res,e);}
};
module.exports.config={api:{bodyParser:false}};
