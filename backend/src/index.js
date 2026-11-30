const express=require("express"),helmet=require("helmet"),rate=require("express-rate-limit");
const app=express();app.set("trust proxy",1);
app.use(helmet(),express.json({limit:"1mb"}),rate({windowMs:60000,limit:300}));
app.get("/api/health",(q,s)=>s.json({ok:true}));
app.use("/api",require("./routes"));
app.use((e,q,s,n)=>{const st=e.status||(e.code==="23505"?409:500);if(st===500)console.error(e);
  s.status(st).json({error:st===500?"Erreur du serveur":(e.status?e.message:"Existe déjà")})});
// Migration légère : ajoute le taux de change aux bases créées avant cette fonction
require("./lib").pool.query("ALTER TABLE pharmacies ADD COLUMN IF NOT EXISTS rate numeric(12,2) NOT NULL DEFAULT 2350 CHECK(rate>0)")
  .catch(e=>console.error("migration rate",e)).finally(()=>app.listen(4000,()=>console.log("MiPro API on :4000")));