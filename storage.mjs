const CHUNK_BYTES=4*1024*1024;
export const DRIVE_LIMIT=50*1024*1024;
function printMime(file){
 const extension=String(file.name||'').split('.').pop().toLowerCase();
 return ({pdf:'application/pdf',jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',gif:'image/gif',webp:'image/webp',bmp:'image/bmp',tif:'image/tiff',tiff:'image/tiff',txt:'text/plain',csv:'text/csv'})[extension]||'application/octet-stream';
}
async function json(response){
 let value;try{value=await response.json()}catch{throw Error('Storage is unavailable. Please retry.')}
 if(!response.ok)throw Error(value.error||'Storage is unavailable. Please retry.');
 return value;
}
export async function storageStatus(){
 const result=await json(await fetch('/api/storage-status',{cache:'no-store'}));
 if(result.provider!=='drive'||result.maxFileBytes!==DRIVE_LIMIT)throw Error('Cannot check the file limit. Please reload.');
 if(!result.connected)throw Error('The shop Google Drive is not connected. Please contact the shop.');
 return result;
}
export async function uploadFile(file,storage,onProgress=()=>{}){
 if(!file||!Number.isSafeInteger(file.size)||file.size<1||file.size>storage.maxFileBytes)throw Error('Each file must be between 1 byte and '+Math.round(storage.maxFileBytes/1024/1024)+' MB.');
 if(storage.provider!=='drive')throw Error('Shop storage is unavailable.');
 const session=await json(await fetch('/api/drive-upload',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:file.name,size:file.size})}));
 if(typeof session.ticket!=='string'||session.chunkBytes!==CHUNK_BYTES)throw Error('Invalid upload session. Please retry.');
 let offset=0,failures=0,result;
 while(offset<file.size){
  try{
   result=await json(await fetch('/api/drive-chunk',{method:'POST',headers:{'Content-Type':'application/octet-stream','X-Upload-Ticket':session.ticket,'X-Upload-Offset':String(offset)},body:file.slice(offset,Math.min(file.size,offset+CHUNK_BYTES))}));
  }catch(error){
   if(++failures>3)throw error;
   // The last chunk may have arrived even when the response was lost.
   result=await json(await fetch('/api/drive-chunk',{method:'POST',headers:{'X-Upload-Ticket':session.ticket,'X-Upload-Status':'true'}}));
  }
  if(result.complete){
   if(result.file?.storage!=='drive'||result.file.byteSize!==file.size||!result.file.driveFileId||!result.file.receipt)throw Error('Uploaded file size could not be verified.');
   onProgress(1);return result.file;
  }
  if(!Number.isSafeInteger(result.nextOffset)||result.nextOffset<offset||result.nextOffset>=file.size||result.nextOffset%CHUNK_BYTES)throw Error('Upload was interrupted. Please retry.');
  if(result.nextOffset===offset&&++failures>3)throw Error('Upload could not continue. Please retry.');
  offset=result.nextOffset;onProgress(offset/file.size);
 }
 throw Error('The upload did not finish. Please retry.');
}
export async function readFile(file,code,index,token){
 if(file.storage!=='drive')throw Error('This file is not stored in the shop Google Drive.');
 if(!token)throw Error('Please sign in again.');
 if(!Number.isSafeInteger(file.byteSize)||file.byteSize<1||file.byteSize>DRIVE_LIMIT)throw Error('Invalid file size.');
 // Fetch pieces in parallel (4 at a time) so a 50 MB file is not one slow round trip after another.
 const starts=[];for(let start=0;start<file.byteSize;start+=CHUNK_BYTES)starts.push(start);
 const parts=new Array(starts.length);let next=0;
 const fetchPart=async start=>{
  const params=new URLSearchParams({code,index:String(index),start:String(start)});
  const response=await fetch('/api/drive-file?'+params,{headers:{Authorization:'Bearer '+token},cache:'no-store'});
  if(!response.ok){await json(response);throw Error('Could not read the file.')}
  const part=await response.arrayBuffer();
  if(part.byteLength!==Math.min(CHUNK_BYTES,file.byteSize-start))throw Error('Incomplete file download. Please retry.');
  return part;
 };
 const worker=async()=>{while(next<starts.length){const i=next++;parts[i]=await fetchPart(starts[i])}};
 await Promise.all(Array.from({length:Math.min(4,starts.length)},worker));
 // Only render known inert print formats; office formats download as binary.
 return new Blob(parts,{type:printMime(file)});
}
