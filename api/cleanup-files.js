const crypto=require('node:crypto');
const d=require('../lib/drive');
function eligible(file,folderId,now=Date.now()){
 const created=Date.parse(file.createdTime);
 return typeof file.id==='string'&&/^[\w-]{1,200}$/.test(file.id)
  &&Number.isFinite(created)&&created+d.RETENTION_MS<=now&&!file.trashed
  &&file.mimeType!=='application/vnd.google-apps.folder'
  &&Array.isArray(file.parents)&&file.parents.includes(folderId)
  &&file.appProperties?.source===d.SOURCE&&file.appProperties?.purpose!=='payment-qr';
}
module.exports=async function(req,res){
 const started=Date.now();
 d.noStore(res);
 if(req.method!=='GET')return res.status(405).json({error:'Method not allowed'});
 try{
  if(!process.env.CRON_SECRET)d.fail(503,'Cleanup is not configured.');
  const expected=Buffer.from('Bearer '+process.env.CRON_SECRET),provided=Buffer.from(req.headers.authorization||'');
  if(provided.length!==expected.length||!crypto.timingSafeEqual(provided,expected))d.fail(401,'Unauthorized.');
  const signal=AbortSignal.timeout(Math.max(1,started+50000-Date.now()));
  const connection=await d.getConnection(signal);
  if(!connection)return res.status(200).json({deleted:0,failed:0,connected:false});
  const now=Date.now(),cutoff=new Date(now-d.RETENTION_MS).toISOString(),deadline=started+40000;
  const folder=connection.folderId.replace(/['\\]/g,'');
  let pageToken='',deleted=0,failed=0,scanned=0,more=false;
  do{
   if(Date.now()>=deadline){more=true;break;}
   const params=new URLSearchParams({q:`'${folder}' in parents and trashed = false and mimeType != 'application/vnd.google-apps.folder' and createdTime <= '${cutoff}' and appProperties has { key='source' and value='${d.SOURCE}' }`,fields:'nextPageToken,incompleteSearch,files(id,parents,appProperties,createdTime,mimeType,trashed)',pageSize:'100',orderBy:'createdTime',spaces:'drive'});
   if(pageToken)params.set('pageToken',pageToken);
   const response=await d.driveRequest(connection,'https://www.googleapis.com/drive/v3/files?'+params,{signal});
   if(!response.ok)d.fail(502,'Could not list expired files. Cleanup will retry on the next run.');
   const result=await response.json();
   if(!Array.isArray(result.files))d.fail(502,'Could not verify the cleanup file list.');
   const files=result.files.filter(file=>eligible(file,connection.folderId,now));
   scanned+=result.files.length;
   for(let start=0;start<files.length;start+=5){
    if(Date.now()>=deadline){more=true;break;}
    await Promise.all(files.slice(start,start+5).map(async file=>{
     try{const removed=await d.driveRequest(connection,'https://www.googleapis.com/drive/v3/files/'+encodeURIComponent(file.id),{method:'DELETE',signal});if(removed.ok||removed.status===404)deleted++;else failed++;}
     catch{failed++;}
    }));
   }
   pageToken=result.nextPageToken||'';
   if(result.incompleteSearch)more=true;
   if(pageToken&&(Date.now()>=deadline||scanned>=1000))more=true;
  }while(pageToken&&!more);
  if(failed)console.warn('Expired file cleanup failures:',failed);
  return res.status(200).json({deleted,failed,more,cutoff,retentionDays:d.RETENTION_DAYS});
 }catch(e){return d.errorResponse(res,e);}
};
module.exports.eligible=eligible;
