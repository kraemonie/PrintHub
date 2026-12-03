const d=require('../lib/drive');
module.exports=async function(req,res){
 d.noStore(res);
 if(req.method!=='GET')return res.status(405).json({error:'Method not allowed'});
 try{const connection=await d.getConnection();return res.status(200).json({provider:'drive',connected:!!connection,maxFileBytes:d.MAX_FILE_BYTES,chunkBytes:d.CHUNK_BYTES,retentionDays:d.RETENTION_DAYS});}
 catch(e){return d.errorResponse(res,e);}
};
