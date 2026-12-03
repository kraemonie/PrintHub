const crypto = require('node:crypto');
const d = require('../lib/drive');
module.exports = async function(req,res){
 d.noStore(res);
 try{
  if(!['GET','POST'].includes(req.method))return res.status(405).json({error:'Method not allowed'});
  const token=await d.adminToken(req);
  if(req.method==='GET'){
   const connection=await d.getConnection();
   return res.status(200).json({configured:!!process.env.GOOGLE_DRIVE_CLIENT_ID,connected:!!connection,email:connection?.email||null});
  }
  d.sameOrigin(req);
  if(!process.env.GOOGLE_DRIVE_CLIENT_ID||!process.env.GOOGLE_DRIVE_CLIENT_SECRET||process.env.GOOGLE_DRIVE_REDIRECT_URI!==d.SITE+'/api/drive-callback')d.fail(503,'Drive connection is not configured.');
  const nonce=crypto.randomBytes(32).toString('base64url');
  const state=d.seal({nonce,firebaseToken:token,expiresAt:Date.now()+600000},'oauth');
  res.setHeader('Set-Cookie',d.COOKIE+'='+state+'; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=600');
  const params=new URLSearchParams({client_id:process.env.GOOGLE_DRIVE_CLIENT_ID,redirect_uri:process.env.GOOGLE_DRIVE_REDIRECT_URI,response_type:'code',scope:'https://www.googleapis.com/auth/drive.file',access_type:'offline',prompt:'consent',login_hint:d.SHOP_EMAIL,state:nonce});
  return res.status(200).json({url:'https://accounts.google.com/o/oauth2/v2/auth?'+params});
 }catch(e){return d.errorResponse(res,e);}
};
