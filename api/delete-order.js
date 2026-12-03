const d=require('../lib/drive');
module.exports=async function(req,res){
 d.noStore(res);
 if(req.method!=='POST'){res.setHeader('Allow','POST');return res.status(405).json({error:'Method not allowed'});}
 const authorization=req.headers.authorization||'';
 if(!/^Bearer [^\s]+$/.test(authorization))return res.status(401).json({error:'Please sign in again.'});
 try{
  const code=d.body(req).code;
  if(typeof code!=='string'||!/^PR-[A-Z0-9]{4}$/.test(code))d.fail(400,'Invalid order code.');
  const url=d.FIRESTORE+'/orders/'+code;
  const response=await d.request(url,{headers:{authorization}});
  if(response.status===401||response.status===403)d.fail(403,'Your session cannot delete this order. Sign in again.');
  if(response.status===404)d.fail(404,'This order no longer exists.');
  if(!response.ok)d.fail(502,'Could not read the order. Please retry.');
  const order=await response.json(),files=order.fields?.files?.arrayValue?.values;
  if(!Array.isArray(files)||files.length>20)d.fail(400,'Order file list is invalid.');
  const assets=files.map(file=>{
   const fields=file.mapValue?.fields||{};
   if(fields.storage?.stringValue!=='drive')d.fail(400,'This order has a file outside the shop Drive. The order was kept.');
   return d.receiptForFields(fields);
  });
  if(assets.length){
   const connection=await d.getConnection();if(!connection)d.fail(503,'Reconnect Google Drive before deleting this order.');
   for(const asset of new Map(assets.map(asset=>[asset.id,asset])).values())await d.deleteAsset(connection,asset);
  }
  const removed=await d.request(url+'?currentDocument.updateTime='+encodeURIComponent(order.updateTime),{method:'DELETE',headers:{authorization}});
  if(!removed.ok)d.fail(502,'Files were removed but the order changed or could not be deleted. Please retry.');
  return res.status(200).json({deleted:true});
 }catch(e){return d.errorResponse(res,e);}
};
