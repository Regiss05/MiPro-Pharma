module.exports={output:"standalone",async rewrites(){return[{source:"/api/:p*",destination:(process.env.API_URL||"http://backend:4000")+"/api/:p*"}]}};
