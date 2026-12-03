const crypto = require('node:crypto');
const d = require('../lib/drive');
module.exports = async function(req,res){
 d.noStore(res);res.setHeader('Content-Security-Policy',"default-src 'none'; frame-ancestors 'none'");
 res.setHeader('Set-Cookie',d.COOKIE+'=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0');
 let message='';
 try{
  if(req.method!=='GET')d.fail(405,'Method not allowed.');
  const cookies=(req.headers.cookie||'').split(';').map(v=>v.trim());
  const cookie=cookies.find(v=>v.startsWith(d.COOKIE+'='))?.slice(d.COOKIE.length+1);
  const state=d.unseal(cookie,'oauth');
  const incoming=typeof req.query?.state==='string'?req.query.state:'';
  if(incoming.length!==state.nonce.length||!crypto.timingSafeEqual(Buffer.from(incoming),Buffer.from(state.nonce)))d.fail(400,'Connection expired. Try connecting again.');
  if(req.query.error)d.fail(400,'Google Drive connection was cancelled.');
  if(typeof req.query.code!=='string'||req.query.code.length>4000)d.fail(400,'Missing Google authorization.');
  const exchange=await d.request('https://oauth2.googleapis.com/token',{method:'POST',body:new URLSearchParams({code:req.query.code,client_id:process.env.GOOGLE_DRIVE_CLIENT_ID||'',client_secret:process.env.GOOGLE_DRIVE_CLIENT_SECRET||'',redirect_uri:process.env.GOOGLE_DRIVE_REDIRECT_URI||'',grant_type:'authorization_code'})});
  const tokens=await exchange.json();
  if(!exchange.ok||!tokens.access_token||!tokens.refresh_token)d.fail(400,'Google did not finish authorizing Drive. Please reconnect.');
  const headers={Authorization:'Bearer '+tokens.access_token};
  const about=await d.request('https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)',{headers});
  if(!about.ok)d.fail(502,'Could not verify the connected Google account.');
  const connectedEmail=(await about.json()).user?.emailAddress?.toLowerCase();
  if(!connectedEmail)d.fail(502,'Could not verify the connected Google account.');
  let previous=await d.getConnection(),folderId=previous?.folderId;
  if(folderId){
   const folder=await d.request('https://www.googleapis.com/drive/v3/files/'+encodeURIComponent(folderId)+'?fields=id,trashed',{headers});
   if(!folder.ok||(await folder.json()).trashed)folderId=null;
  }
  if(!folderId){
   const created=await d.request('https://www.googleapis.com/drive/v3/files?fields=id',{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify({name:'PrintHub Orders',mimeType:'application/vnd.google-apps.folder',appProperties:{source:d.SOURCE}})});
   if(!created.ok)d.fail(502,'Could not create the shop upload folder.');
   folderId=(await created.json()).id;
  }
  if(!folderId)d.fail(502,'The shop upload folder is unavailable.');
  await d.saveConnection({refreshToken:tokens.refresh_token,folderId,email:connectedEmail},state.firebaseToken);
  res.setHeader('Location','/admin.html?drive=connected');
 }catch(e){
  message=e instanceof d.HttpError?e.message:'Could not finish the Drive connection. Please try again.';
  res.setHeader('Location','/admin.html?drive=error&message='+encodeURIComponent(message));
 }
 return res.status(303).end();
};
