const {login}=require("../scripts/rehearsal.cjs");
(async()=>{const token=await login("historian");
const rows=[];for(const id of ["exam-241874","exam-241874","exam-241874"]){
const url=process.env.BASE_URL+"/api/folio/"+id+"?at=7";
const response=await fetch(url,{headers:{Authorization:"Bearer "+token}});const s=await response.json();
const row={folio:s.folio,v:s.version,node:response.headers.get("x-node"),cache:response.headers.get("x-cache"),phase:s.phase,request:response.headers.get("x-request-id")};
rows.push(row);console.log("GET /api/folio/"+row.folio+"?at="+row.v+"   "+row.node+"   X-Cache: "+row.cache+"   "+row.phase)
}require("node:fs").writeFileSync("exports/cache-probe-replay.json",JSON.stringify(rows,null,2))})()

