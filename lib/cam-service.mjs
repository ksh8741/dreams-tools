const SOOP_HEADERS={'User-Agent':'Mozilla/5.0','Referer':'https://www.sooplive.com/'};
const ID=/^[a-zA-Z0-9_-]{1,40}$/;
function imageUrl(raw,id){try{const u=new URL(raw?.startsWith('//')?'https:'+raw:raw);if(u.protocol==='https:'&&(/(^|\.)sooplive\.(com|co\.kr)$/.test(u.hostname)))return u.href}catch{}return 'https://stimg.sooplive.com/LOGO/'+id.slice(0,2)+'/'+id+'/m/'+id+'.webp'}
async function upstream(url){const r=await fetch(url,{headers:SOOP_HEADERS,signal:AbortSignal.timeout(9000)});if(!r.ok)throw new Error('SOOP 서버 응답 오류 ('+r.status+')');return r.json()}
export async function handleApi(request){
 const u=new URL(request.url);const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':status===200?'public, max-age=30, s-maxage=60':'no-store'}});
 if(request.method!=='GET')return json({error:'지원하지 않는 요청입니다.'},405);
 try{
  if(u.pathname==='/api/cam-search'){
   const q=(u.searchParams.get('nickname')||'').trim();if(!q||q.length>50)return json({error:'아이디 또는 닉네임을 입력하세요.'},400);
   const j=await upstream('https://sch.sooplive.com/api.php?m=bjSearch&v=3.0&szOrder=score&szKeyword='+encodeURIComponent(q));
   const rows=Array.isArray(j.DATA)?j.DATA:Array.isArray(j.data)?j.data:[];
   return json({results:rows.map(x=>{const id=String(x.user_id||x.userId||x.bj_id||'');return{user_id:id,nickname:String(x.user_nick||x.userNick||x.nickname||id),profile_image:imageUrl(x.station_logo||x.profile_image,id)}}).filter(x=>ID.test(x.user_id)).slice(0,20)});
  }
  if(u.pathname==='/api/cam-profile'){
   const id=u.searchParams.get('id')||'';if(!ID.test(id))return json({error:'아이디 형식이 올바르지 않습니다.'},400);
   const j=await upstream('https://chapi.sooplive.com/api/'+encodeURIComponent(id)+'/station');
   if(!j.station?.user_id)return json({error:'방송국을 찾을 수 없습니다.'},404);
   const broad=j.broad||null,bno=String(broad?.broad_no||broad?.broadNo||'');const validBno=/^\d+$/.test(bno);return json({user_id:String(j.station.user_id),nickname:String(j.station.user_nick||id),profile_image:imageUrl(j.profile_image,id),live:!!broad&&validBno,broad_no:validBno?bno:null,thumbnail:validBno&&broad?'https://liveimg.sooplive.co.kr/h/'+bno+'.webp':'',title:String(broad?.broad_title||broad?.title||'')});
  }
  return json({error:'찾을 수 없는 경로입니다.'},404);
 }catch(err){return json({error:err.name==='TimeoutError'?'SOOP 응답이 지연되고 있어요. 다시 시도해 주세요.':'SOOP 정보를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.'},502)}
}
