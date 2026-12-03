// Serves the public Firebase web settings from Vercel environment variables so the repo holds no project values.
module.exports=async function(req,res){
 if(req.method!=='GET')return res.status(405).json({error:'Method not allowed'});
 const firebase={apiKey:process.env.FIREBASE_API_KEY,authDomain:process.env.FIREBASE_AUTH_DOMAIN,projectId:process.env.FIREBASE_PROJECT_ID,appId:process.env.FIREBASE_APP_ID};
 if(Object.values(firebase).some(v=>!v))return res.status(503).json({error:'Site configuration is missing. Add the FIREBASE_* variables in Vercel.'});
 res.setHeader('Cache-Control','public, max-age=300');
 return res.status(200).json({shopName:'PrintHub',firebase});
};
