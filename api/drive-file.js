const d=require('../lib/drive');
module.exports=async function(req,res){
 d.noStore(res);
 if(req.method!=='GET')return res.status(405).json({error:'Method not allowed'});
 try{
  const token=await d.adminToken(req);
  const {code,index,start}=req.query||{};
  if(typeof code!=='string'||!/^PR-[A-Z0-9]{4}$/.test(code)||!/^\d+$/.test(String(index))||!/^\d+$/.test(String(start)))d.fail(400,'Invalid file request.');
  const order=await d.request(d.FIRESTORE+'/orders/'+code,{headers:{Authorization:'Bearer '+token}});
  if(!order.ok)d.fail(order.status===404?404:403,'This order is unavailable.');
  const files=(await order.json()).fields?.files?.arrayValue?.values;
  const fields=files?.[Number(index)]?.mapValue?.fields;
  if(fields?.storage?.stringValue!=='drive')d.fail(400,'This file is not in Drive.');
  const receipt=d.receiptForFields(fields),offset=Number(start);
  if(!Number.isSafeInteger(offset)||offset<0||offset>=receipt.size||offset%d.CHUNK_BYTES)d.fail(400,'Invalid download range.');
  const connection=await d.getConnection();if(!connection)d.fail(503,'Reconnect shop storage.');
  const asset=await d.verifyAsset(connection,receipt);if(!asset||asset.trashed)d.fail(404,'This file is no longer in Drive.');
  const created=Date.parse(asset.createdTime);
  if(!Number.isFinite(created))d.fail(502,'Could not check the file date. Please retry.');
  if(created+d.RETENTION_MS<=Date.now())d.fail(410,'This file expired after 10 days. Please ask the customer to upload it again.');
  const end=Math.min(receipt.size-1,offset+d.CHUNK_BYTES-1);
  const response=await d.driveRequest(connection,'https://www.googleapis.com/drive/v3/files/'+encodeURIComponent(receipt.id)+'?alt=media',{headers:{Range:`bytes=${offset}-${end}`}});
  if(!response.ok)d.fail(502,'Could not read the file. Please retry.');
  const bytes=Buffer.from(await response.arrayBuffer());
  if(bytes.length!==end-offset+1)d.fail(502,'Incomplete file download. Please retry.');
  res.setHeader('Content-Type','application/octet-stream');res.setHeader('Content-Length',String(bytes.length));
  return res.status(200).end(bytes);
 }catch(e){return d.errorResponse(res,e);}
};
