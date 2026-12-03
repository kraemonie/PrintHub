const d=require('../lib/drive');
const p=require('../lib/payment');
module.exports=async function(req,res){
 d.noStore(res);
 try{
  if(req.method==='POST'){
   const token=await d.adminToken(req);d.sameOrigin(req);
   const image=p.validateImage(d.body(req)),connection=await d.getConnection();
   if(!connection)d.fail(503,'Connect the shop Google Drive before saving a payment QR.');
   return res.status(200).json(await p.upload(connection,image,token));
  }
  if(req.method!=='GET')return res.status(405).json({error:'Method not allowed'});
  const receipt=p.receiptFromSettings(await p.settings());if(!receipt)d.fail(404,'No payment QR is configured.');
  const connection=await d.getConnection();if(!connection)d.fail(503,'Shop storage is unavailable.');
  if(!await p.verify(connection,receipt))d.fail(404,'This payment QR image is unavailable.');
  const response=await d.driveRequest(connection,'https://www.googleapis.com/drive/v3/files/'+encodeURIComponent(receipt.id)+'?alt=media');
  if(!response.ok)d.fail(502,'Could not load the payment QR image.');
  const bytes=Buffer.from(await response.arrayBuffer());if(bytes.length!==receipt.size||bytes.length>p.MAX_QR_BYTES)d.fail(502,'Incomplete payment QR image.');
  res.setHeader('Content-Type',receipt.mimeType);res.setHeader('Content-Length',String(bytes.length));return res.status(200).end(bytes);
 }catch(e){return d.errorResponse(res,e);}
};
