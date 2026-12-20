// GroupIP 2.16.0 | Surge iOS | No routing changes. Only GET requests.
// Set false to skip known direct routes. Dynamic groups may still use DIRECT.
const includeDirect = true;
const parallel = 4;
const cacheTTL = 6*60*60*1000;
const stopStarting = Date.now() + 36500; // reserve time for the last probes and enrichment
let closed = false;
const cursorKey = 'GroupIP_cursor_v1';
const own = (obj,k) => Object.prototype.hasOwnProperty.call(obj,k);
const clean = x => typeof x === 'string' ? x.replace(/[\r\n\t]/g,' ').trim() : '';
const pad = x => ('0'+x).slice(-2);
let finished=false, partial=false, rows=[], queue=[], next=0;
// Presentation thresholds only. Keep IPPure fraudScore unchanged.
const bands = [
  [20, '🟢', '低风险', '#30B86C'],
  [40, '🟡', '中风险', '#E9B600'],
  [70, '🟠', '较高风险', '#F48B27'],
  [101,'🔴', '高风险', '#F34B45'],
  [null,'⚪', '未评分', '#92969D']
];
function bandOf(score) {
  if (!Number.isFinite(score) || score < 0 || score > 100) return 4;
  return bands.findIndex(b => score < b[0]);
}
function quality(score) {
  const level = bandOf(score);
  return level === 4 ? '⚪ 未评分' : bands[level][1]+' '+score;
}
// Display only. Preserve the ends of long names so node numbers remain visible.
function compact(text, budget) {
  const chars=Array.from(text);
  const width=c=>c.charCodeAt(0)<128?1:2;
  const size=chars.reduce((sum,c)=>sum+width(c),0);
  if(size<=budget) return text;
  let tail='', head='', left=budget-2;
  while(chars.length && left-width(chars[chars.length-1])>=Math.ceil((budget-2)*0.65)) {
    const c=chars.pop();
    tail=c+tail;
    left-=width(c);
  }
  for(const c of chars) {
    if(width(c)>left) break;
    head+=c;
    left-=width(c);
  }
  return head.trimEnd()+'…'+tail.trimStart();
}
function organization(value) {
  const raw=clean(value).replace(/^运营商 /,'').replace(/\s+/g,' ');
  const name=raw.replace(/\s+AS\d+$/i,'')
    .replace(/(?:[\s,，]+(?:co\.?|ltd\.?|llc|inc\.?|limited|corp\.?|corporation|gmbh|plc))+$/i,'')
    .replace(/(?:股份有限|有限责任|有限)公司$/,'');
  return compact(name||raw||'未知',24);
}
function shortDetail(text) {
  return text
    .replace('非住宅（机房等）','非住宅').replace('类型未知','未知')
    .replace('非公网地址','非公网').replace('检测已关闭','已关闭')
    .replace('查询未确认','未确认').replace('限流，稍后重试','限流')
    .replace(/ · /g,'·');
}
// Every label uses two Chinese characters.
function field(key, value) {
  return key + ': ' + value;
}
function addressLines(side, address, location, attributes, provider) {
  const lines=[field(side,shortDetail(address))];
  if (location !== undefined) {
    lines.push(field('位置',location||'城市未知'),
      field('属性',shortDetail(attributes)),field('网络',organization(provider)));
  }
  return lines;
}
function renderRow(r) {
  const direct = r.target === 'DIRECT';
  const label = name => clean(clean(name).replace(/[\u{1F1E6}-\u{1F1FF}]+/gu,'')) || '未命名';
  const group=label(r.group), target=label(r.target);
  const route=group===target ? compact(group,30) : compact(group,12)+'→'+compact(target,17);
  const ip = direct ? '' : r.entryIP;
  const attributes = [r.kind||'类型未知',r.origin].filter(Boolean).join(' · ');
  const lines = [quality(r.score)+' '+route];
  if(ip) {
    const same = ip === r.ip;
    const location = cityByIP.get(ip) || (same && r.place) || entryCity(ip);
    lines.push(...addressLines('入口',ip,location,entryLabel(ip),
      preferredProvider(ip)));
  } else {
    lines.push(...addressLines('入口',direct ? '直连' : '未取得'));
  }
  lines.push('');
  if(r.ip) {
    lines.push(...addressLines('落地',r.ip,cityByIP.get(r.ip)||r.place||'城市未知',attributes,preferredProvider(r.ip)));
  } else {
    lines.push(...addressLines('落地',r.error || (r.deferred ? '待下轮检测' : '本轮超时')));
  }
  return lines.join('\n');
}
function end(message) {
  if (finished) return;
  finished = true;
  for (const row of queue) if (!row.url) row.deferred = true;
  const now = new Date();
  const count = rows.filter(r => r.ip).length;
  const counts = bands.map(() => 0);
  for (const r of rows) counts[bandOf(r.score)]++;
  const lines = [];
  if (partial) lines.push('仅读到手选组');
  if (message) lines.push(message);
  const waiting = queue.filter(j => !j.url).length;
  if (waiting) lines.push('待测 '+waiting+' 条');
  if (rows.length) lines.push((lines.length?'\n':'')+rows.map(renderRow).join('\n\n'));
  const pending = queue.find(job => !job.ready);
  if (queue.length) {
    try { $persistentStore.write(String(pending ? pending.index : 0), cursorKey); } catch (_) {}
  }
  const missing=queue.filter(r=>r.url && r.target!=='DIRECT'&&!r.entryIP).length;
  if(missing) console.log('[GroupIP 2.16] 未匹配入口 '+missing);
  const highest = [3,2,1,0,4].find(i => counts[i]) ?? 4;
  $done({
    title: '出口 ' + count + '/' + rows.length + ' · 已评 ' + (rows.length-counts[4]) + ' · ' + pad(now.getHours()) + ':' + pad(now.getMinutes()),
    content: lines.join('\n'), icon: 'network', 'icon-color': bands[highest][3]
  });
}
// External identifiers are only used to display the selected node name.
const byIdentifier=new Map(), external=new Set();
const options=typeof $argument==='string'?$argument.split('&'):[];
function indexExternal(data) {
  for (const item of Array.isArray(data['external-policies']) ? data['external-policies'] : []) {
    if (!item || !clean(item.name) || !clean(item.group)) continue;
    external.add(item.name);
    if(clean(item.identifier)) byIdentifier.set(item.identifier,item.name);
  }
}
async function listGroups(){
  let data=await bounded(local('/v1/policies?include_external=true'),1500,{});
  indexExternal(data);
  if(!Array.isArray(data['policy-groups']) || !data['policy-groups'].length)
    data=await bounded(local('/v1/policies'),1500,{});
  const names=data['policy-groups'];
  return Array.isArray(names)?names.filter(x=>typeof x==='string'&&x):[];
}
function local(path){
  return new Promise(resolve=>{
    try{$httpAPI('GET',path,{},d=>resolve(d||{}));}catch(_){resolve({});}
  });
}
// A port is valid after an IPv6 literal only when the address is bracketed.
function literal(value){
  let s=clean(value).toLowerCase();
  const socket=s.match(/^\[([^\]]+)\](?::(\d+))?$/)||s.match(/^(\d+(?:\.\d+){3}):(\d+)$/);
  if(socket){
    if(+socket[2]>65535)return '';
    s=socket[1];
  }
  if(!s.includes(':'))return /^(?:\d{1,3}\.){3}\d{1,3}$/.test(s)&&
    s.split('.').every(x=>+x<256&&String(+x)===x)?s:'';
  s=s.replace(/%[a-z0-9_.-]+$/,'');
  if(s.includes('.')){
    const pos=s.lastIndexOf(':')+1;
    const v4=literal(s.slice(pos));
    if(!v4)return '';
    const [a,b,c,d]=v4.split('.').map(Number);
    s=s.slice(0,pos)+(a*256+b).toString(16)+':'+(c*256+d).toString(16);
  }
  const halves=s.split('::');
  if(halves.length>2)return '';
  const fields=part=>part?part.split(':'):[];
  const left=fields(halves[0]),right=fields(halves[1]);
  const gaps=8-left.length-right.length;
  if(halves.length===1?gaps!==0:gaps<1)return '';
  const parts=[...left,...Array(gaps).fill('0'),...right];
  if(!parts.every(x=>/^[a-f0-9]{1,4}$/.test(x)))return '';
  const words=parts.map(x=>parseInt(x,16));
  if(words.slice(0,5).every(x=>x===0)&&words[5]===65535){
    return [words[6]>>8,words[6]&255,words[7]>>8,words[7]&255].join('.');
  }
  let start=-1,len=1;
  for(let i=0;i<8;){
    if(words[i]){i++;continue;}
    const j=i;
    while(i<8&&!words[i])i++;
    if(i-j>len){start=j;len=i-j;}
  }
  const hex=words.map(x=>x.toString(16));
  return start<0?hex.join(':'):hex.slice(0,start).join(':')+'::'+hex.slice(start+len).join(':');
}
// Set false to disable all third-party city enrichment.
const onlineCities = true;
const cityByIP = new Map();
const cityNames = {
  'los angeles':'洛杉矶',la:'洛杉矶','san jose':'圣何塞','san francisco':'旧金山',
  'las vegas':'拉斯维加斯',seattle:'西雅图',dallas:'达拉斯',chicago:'芝加哥',
  'new york':'纽约','new york city':'纽约',miami:'迈阿密',ashburn:'阿什本',
  portland:'波特兰',fremont:'弗里蒙特','santaclara':'圣克拉拉','santa clara':'圣克拉拉',
  'hong kong':'香港',kowloon:'九龙',macau:'澳门',macao:'澳门',taipei:'台北',
  singapore:'新加坡',tokyo:'东京',osaka:'大阪',seoul:'首尔',busan:'釜山',
  london:'伦敦',frankfurt:'法兰克福','frankfurt am main':'法兰克福',amsterdam:'阿姆斯特丹',
  paris:'巴黎',sydney:'悉尼',toronto:'多伦多',vancouver:'温哥华',bangkok:'曼谷',
  beijing:'北京',shanghai:'上海',guangzhou:'广州',shenzhen:'深圳',dongguan:'东莞',
  hangzhou:'杭州',nanjing:'南京',wuhan:'武汉',chengdu:'成都',chongqing:'重庆',
  tianjin:'天津',qingdao:'青岛',xiamen:'厦门',fuzhou:'福州',foshan:'佛山'
};
function chineseCity(value) {
  const name=clean(value);
  return /^[一-鿿· ]+$/.test(name) ? name.replace(/市$/,'') :
    (own(cityNames,name.toLowerCase()) ? cityNames[name.toLowerCase()] : '');
}
function locationOf(ip,data={}) {
  const city=chineseCity(data.city);
  if(city) return city;
  let code=clean(data.countryCode || data.country_code);
  if(!code) {
    try { code=clean($utils.geoip(ip)); } catch (_) {}
  }
  return ({HK:'香港',MO:'澳门',SG:'新加坡'})[code.toUpperCase()] || '城市未知';
}
function publicAddress(ip) {
  if (!ip || literal(ip)!==ip) return false;
  if (ip.includes(':')) return /^[23][0-9a-f]{3}:/i.test(ip) && !/^(?:2001:db8:|3fff:[0-9a-f]{0,3}:)/i.test(ip);
  const [a,b,c]=ip.split('.').map(Number);
  return a>0 && a<224 && a!==10 && a!==127 && !(a===100&&b>=64&&b<=127) &&
    !(a===169&&b===254) && !(a===172&&b>=16&&b<=31) &&
    !(a===192&&(b===168||(b===0&&(c===0||c===2)))) &&
    !(a===198&&(b===18||b===19||(b===51&&c===100))) && !(a===203&&b===0&&c===113);
}
// Separate from the exit score. Only submit the displayed public entry IP.
const entryTypes = new Map();
const entryEnabled = !options.includes('entry=0');
const typeCacheKey = 'GroupIP_entry_types_v1';
const typeLabels = new Map([
  ['residential','住宅'],['residential proxy','住宅 · 代理'],
  ['hosting','机房'],['datacenter','机房'],['data center','机房'],
  ['mobile','移动网络'],['vpn','VPN'],['proxy','代理'],['tor','Tor'],['tor exit','Tor']
]);
const validTypes=new Set(typeLabels.values());
function entryLabel(ip) {
  if(!entryEnabled) return '检测已关闭';
  return entryTypes.get(ip) || (publicAddress(ip)?'待检测':'非公网地址');
}
function classifyEntry(ip,data) {
  const expected=literal(ip);
  if(!data || !expected || literal(data.ip||data.address)!==expected) return '';
  const raw=data.connection_type || data.connectionType || data.connection?.type ||
    data.reputation?.connection_type || data.type || data.connection;
  return typeLabels.get(clean(raw).toLowerCase().replace(/[_-]/g,' '))||'';
}
async function completeEntryTypes(){
  if(!entryEnabled || finished) return;
  const unique=new Map();
  for(const row of rows) {
    if(row.target==='DIRECT') continue;
    const ip=row.entryIP;
    if(!publicAddress(ip)) continue;
    const key=literal(ip);
    if(!unique.has(key)) unique.set(key,new Set());
    unique.get(key).add(ip);
  }
  // Query the address itself if the IPv6 exit has no usable classification.
  if(v6Supplement)for(const r of rows){
    if(ipv6Public(r.ip)&&needsKind(r)&&!unique.has(r.ip))unique.set(r.ip,new Set([r.ip]));
  }
  if(!unique.size) return;
  const now=Date.now(), deadline=now+4100;
  let saved={};
  try { saved=JSON.parse($persistentStore.read(typeCacheKey)||'{}')||{}; } catch(_) {}
  const valid=validTypes;
  const cache=new Map((Array.isArray(saved.items)?saved.items:[]).filter(x=>
    Array.isArray(x)&&publicAddress(x[0])&&valid.has(x[1]?.label)&&x[1].until>now&&x[1].until<=now+cacheTTL));
  const services=[
    {url:'https://ip.cotoax.com/api/v2?ip=',limit:5},
    {url:'https://ipaddress.you/api/reputation/',limit:20}
  ];
  for(const [i,svc] of services.entries()){
    const prior=saved.calls?.[i];
    svc.times=Array.isArray(prior)?prior.filter(t=>Number.isFinite(t)&&t>now-60000&&t<=now):[];
    svc.pause=Math.min(now+3600000,Number(saved.pause?.[i])||0);
  }
  const pending=[];
  function set(key,value){for(const ip of unique.get(key)) entryTypes.set(ip,value);}
  for(const [key] of unique) {
    if(cache.has(key)) set(key,cache.get(key).label);
    else pending.push(key);
  }
  if(!pending.length) return;
  function request(svc,ip) {
    return new Promise(resolve=>{
      try {
        $httpClient.get({url:svc.url+(svc.url.endsWith('/')?ip:encodeURIComponent(ip)),timeout:2,'auto-redirect':false,'auto-cookie':false},
          (err,res,body)=>{
            let data;
            try{data=JSON.parse(body);}catch(_){}
            if(+res?.status===429 || data?.ip==='API Rate Limited' || data?.type==='API Rate Limited'){
              const h=res?.headers||{};
              const retry=Number(h['Retry-After']||h['retry-after'])||60;
              svc.pause=Date.now()+Math.min(3600,Math.max(10,retry))*1000;
            }
            resolve(!err && +res?.status===200 ? classifyEntry(ip,data) : '');
          });
      } catch(_) {resolve('');}
    });
  }
  let stopped=false;
  await bounded(pool(pending,async key=>{
    const ip=unique.get(key).values().next().value;
    let tried=false;
    for(const svc of services) {
      const t=Date.now();
      if(stopped||finished||t>=deadline) return;
      if(t<svc.pause || svc.times.length>=20 || svc.times.filter(n=>n>t-10000).length>=svc.limit) continue;
      svc.times.push(t);
      tried=true;
      const label=await bounded(request(svc,ip),Math.min(2050,deadline-t),'');
      if(stopped||finished) return;
      if(label) {
        cache.set(key,{label,until:now+cacheTTL});
        set(key,label);
        return;
      }
    }
    set(key,tried?'查询未确认':'限流，稍后重试');
  }),4200,null);
  stopped=true;
  try {
    $persistentStore.write(JSON.stringify({items:[...cache].slice(-256),
      calls:services.map(s=>s.times),pause:services.map(s=>s.pause)}),typeCacheKey);
  } catch(_) {}
}

// Keep ISP names distinct from AS owners and bare AS numbers.
const providers=new Map();
const providerKey='GroupIP_provider_v2';
const lookupISP=options.includes('isp=1');
function providerName(value){
  const name=clean(value).replace(/\bAS\d+\b/gi,'').replace(/^[\s:-]+|[\s:-]+$/g,'');
  return /^(?:unknown|n\/a|null|none|未知|-+|(?:AS)?\d+)$/i.test(name) ? '' : name;
}
function rememberProvider(ip,data) {
  const isp=providerName(data.isp);
  if(isp&&!providers.has(ip)) providers.set(ip,isp);
}
function preferredProvider(ip){
  return providers.get(ip)||'未获取';
}
function applyLookup(ip,d){
  if(!d || d.success!==true || (d.ip && literal(d.ip)!==literal(ip))) return;
  if(!cityByIP.has(ip) && chineseCity(d.city)) cityByIP.set(ip,locationOf(ip,d));
  if(d.connection) rememberProvider(ip,d.connection);
}
async function completeCities(){
  if(!onlineCities || finished) return;
  const pending=new Set(), now=Date.now();
  let cache=new Map();
  try{
    const saved=JSON.parse($persistentStore.read(providerKey)||'[]');
    if(Array.isArray(saved)) cache=new Map(saved.filter(item=>Array.isArray(item)&&
      item[1]?.until>now&&item[1].until<=now+cacheTTL));
  }catch(_){}
  function collect(ip,place){
    if(!publicAddress(ip))return;
    if(place && !place.endsWith('未知'))cityByIP.set(ip,place);
    if(pending.has(ip))return;
    if(cache.has(ip))applyLookup(ip,cache.get(ip));
    pending.add(ip);
  }
  for(const r of rows){
    collect(r.ip,r.place);
    if(r.entryIP)collect(r.entryIP,entryCity(r.entryIP));
  }
  // A cached city alone must not suppress a missing ISP lookup (or vice versa).
  const ips=[...pending].filter(ip=>!cityByIP.has(ip) || (lookupISP&&!providers.has(ip)));
  if(!ips.length)return;
  let limited=false;
  const deadline=Date.now()+3200;
  await bounded(pool(ips,async ip=>{
    if(limited||Date.now()>=deadline)return;
    const url='https://ipwho.is/'+ip+'?lang=zh-CN&fields=ip,success,country_code,city,connection';
    await new Promise(resolve=>{
      try {
        $httpClient.get({url,timeout:2,'auto-redirect':false,'auto-cookie':false},(err,res,body)=>{
          if(+res?.status===429) limited=true;
          try {
            if(!finished&&!err&&+res?.status===200){
              const d=JSON.parse(body);
              if(d.success===true && (!d.ip||literal(d.ip)===literal(ip))){
                const record={success:true,ip,city:chineseCity(d.city)||cityByIP.get(ip),until:now+cacheTTL,
                  connection:{isp:providerName(d.connection?.isp)||providerName(d.isp)||providers.get(ip)}};
                if(record.city||record.connection.isp){
                  cache.set(ip,record);
                  applyLookup(ip,record);
                }
              }
            }
          } catch(_) {}
          resolve();
        });
      } catch(_){resolve();}
    });
  }),3500,null);
  if(cache.size)try{$persistentStore.write(JSON.stringify([...cache].slice(-256)),providerKey);}catch(_){}
}
// Only use explicit provider classifications. A negative hosting flag is not
// sufficient evidence for residential access.
const v6Supplement = options.includes('v6=1');
const v6Key='GroupIP_ipv6_v1';
function truth(v){
  if(v===true||v===1||v==='1'||v==='true')return true;
  if(v===false||v===0||v==='0'||v==='false')return false;
}
function riskKind(risk={}){
  if(truth(risk.is_datacenter))return '机房';
  if(truth(risk.is_mobile))return '移动网络';
  if(truth(risk.is_tor))return 'Tor';
  if(truth(risk.is_vpn))return 'VPN';
  if(truth(risk.is_proxy))return '代理';
  return '';
}
function ipv6Public(ip){
  return !!ip && ip.includes(':') && publicAddress(ip);
}
function needsKind(row){
  return !row.kind || row.kind==='非住宅（机房等）';
}
async function supplementV6(){
  if(!v6Supplement||finished||(!entryEnabled&&!lookupISP))return;
  const needs=new Map();
  function add(ip,kind){
    if(!ipv6Public(ip))return;
    const isp=lookupISP && !providers.has(ip);
    if(!kind&&!isp)return;
    needs.set(ip,{kind:kind||!!needs.get(ip)?.kind,isp});
  }
  const valid=validTypes;
  for(const r of rows){
    if(r.target!=='DIRECT')add(r.entryIP,entryEnabled&&!valid.has(entryTypes.get(r.entryIP)));
    add(r.ip,entryEnabled&&needsKind(r));
  }
  if(!needs.size)return;
  const now=Date.now(),deadline=now+3200;
  let saved={};
  try{saved=JSON.parse($persistentStore.read(v6Key)||'{}')||{};}catch(_){}
  const cache=new Map((Array.isArray(saved.items)?saved.items:[]).filter(x=>
    Array.isArray(x)&&x[1]?.until>now&&x[1].until<=now+cacheTTL));
  let pause=Number(saved.pause)||0;
  const outcomes=new Map();
  function count(key){outcomes.set(key,1+(outcomes.get(key)||0));}
  function use(ip,item){
    if(lookupISP&&item.isp)rememberProvider(ip,item);
    if(entryEnabled&&valid.has(item.kind)&&!valid.has(entryTypes.get(ip)))entryTypes.set(ip,item.kind);
  }
  await bounded(pool([...needs.keys()],async ip=>{
    const wanted=needs.get(ip);
    const prior=cache.get(ip);
    if(prior){
      use(ip,prior);
      if((!wanted.isp||providers.has(ip))&&(!wanted.kind||valid.has(entryTypes.get(ip))))return;
    }
    if(Date.now()<pause){count('限流');return;}
    if(Date.now()>=deadline){count('待查');return;}
    const reply=await bounded(new Promise(resolve=>{
      try{
        $httpClient.get({url:'https://api.ipquery.io/'+ip+'?format=json',timeout:3,
          'auto-redirect':false,'auto-cookie':false},(err,res,body)=>{
            resolve({status:+res?.status||0,body:err?'':body});
          });
      }catch(_){resolve(null);}
    }),Math.min(3000,deadline-Date.now()),null);
    if(finished)return;
    if(reply?.status===429){pause=Date.now()+60000;count('限流');return;}
    if(reply?.status!==200){count(reply?.status?'HTTP '+reply.status:'超时或失败');return;}
    let d;
    try{d=JSON.parse(reply.body);}catch(_){}
    if(literal(d?.ip)!==ip){count('响应不匹配');return;}
    const isp=lookupISP?providerName(d.isp?.isp||d.isp):'';
    const kind=entryEnabled?riskKind(d.risk||{}):'';
    const item={isp:isp||prior?.isp,kind:kind||prior?.kind,until:now+cacheTTL};
    if(isp||kind){cache.set(ip,item);use(ip,item);}
    count((wanted.kind&&!valid.has(entryTypes.get(ip)))||(wanted.isp&&!providers.has(ip))?'信息不全':'已补齐');
  }),3350,null);
  try{$persistentStore.write(JSON.stringify({items:[...cache].slice(-256),pause}),v6Key);}catch(_){}
  if(outcomes.size)console.log('[GroupIP IPv6] '+Array.from(outcomes,([k,n])=>k+' '+n).join('，'));
}

function entryCity(ip) {
  if(!cityByIP.has(ip)) {
    const city=locationOf(ip);
    if(city && !city.endsWith('未知'))cityByIP.set(ip,city);
    return city;
  }
  return cityByIP.get(ip);
}
const bounded = (task, ms, fallback) => Promise.race([
  task.catch(() => fallback), new Promise(resolve => setTimeout(() => resolve(fallback), ms))
]);

async function pool(items,run) {
  let i=0;
  await Promise.all(Array.from({length:Math.min(parallel,items.length)},async()=>{
    while(!finished && i<items.length) await run(items[i++]);
  }));
}
// Match only this run's IPPure probes. One reader serves concurrent groups.
const running=new Set(), byURL=new Map();
const runToken=String(Math.floor(Math.random()*1e9)).padStart(9,'0');
let polling=false, lastScan=Promise.resolve();
function socketIP(value){
  const ip=literal(clean(value).replace(/\s*\([^()]*\)\s*$/,''));
  return !ip || /^(?:198\.(?:18|19)\.|127\.|0\.0\.0\.0$|::1?$)/.test(ip) ? '' : ip;
}
function directRecord(rec){
  return rec.isDirect===true || /^(DIRECT|REJECT|DROP)$/i.test(clean(rec.finalPolicy||rec.policyName||rec.policy));
}
function capture(result,targets){
  const records=Array.isArray(result)?result:result?.requests;
  if(!Array.isArray(records)) return;
  for(const rec of records){
    const url=clean(rec?.URL||rec?.url).split(/[&#]/,1)[0];
    if(!targets.has(url)) continue;
    const prev=byURL.get(url)||{};
    const merged={...prev};
    for(const key of ['finalPolicy','policyName','policy','isDirect']){
      if(rec[key]) merged[key]=rec[key];
    }
    if(!prev.remoteAddress) merged.remoteAddress=socketIP(rec.remoteAddress);
    byURL.set(url,merged);
    if(merged.remoteAddress || directRecord(merged)) running.delete(url);
  }
}
function scanRunning(){
  if(polling||finished||closed||!running.size) return;
  polling=true;
  lastScan=Promise.resolve().then(async()=>{
    const targets=new Set(running);
    if(!targets.size)return;
    capture(await bounded(local('/v1/requests/active'),450,{}),targets);
  }).catch(()=>{}).then(()=>{
    if(!finished&&!closed&&running.size) {
      setTimeout(()=>{polling=false;scanRunning();},180);
    } else polling=false;
  });
}
async function enrich() {
  const active=queue.filter(j=>j.url&&j.target!=='DIRECT');
  if(!active.length) return;
  const urls=new Set(active.map(j=>j.url));
  const recent=bounded(local('/v1/requests/recent'),1200,{});
  await lastScan;
  capture(await recent,urls);
  // Use only the remote socket of this specific probe. Never synthesize an entry.
  for(const row of active){
    const rec=byURL.get(row.url);
    if(!rec) continue;
    if(directRecord(rec)) {
      row.target='DIRECT';
      continue;
    }
    if(row.dynamic){
      for(const value of [rec.finalPolicy,rec.policyName,rec.policy]){
        const raw=clean(value);
        const selected=byIdentifier.get(raw)||raw;
        if(external.has(selected)){row.target=selected;break;}
      }
    }
    row.entryIP=rec.remoteAddress;
  }
}
function parse(body){
  let d;
  try{d=JSON.parse(body);}catch(_){return {error:'非 JSON 响应'};}
  const ip=literal(d&&d.ip);
  if(!ip) return {error:'无有效 IP'};
  const isp=providerName(d.isp?.isp || d.isp)||providerName(d.connection?.isp);
  if(isp) rememberProvider(ip,{isp});
  const n=d.fraudScore;
  const score=(typeof n==='number'||(typeof n==='string'&&/^\d+(\.\d+)?$/.test(n)))&&+n>=0&&+n<=100?+n:null;
  return {ip,score,place:locationOf(ip,d),
    kind:truth(d.isResidential)===true?'住宅':truth(d.isHosting)||truth(d.isDatacenter)||truth(d.isDataCenter)?'机房':truth(d.isResidential)===false?'非住宅（机房等）':'',
    origin:truth(d.isBroadcast)===true?'广播':truth(d.isBroadcast)===false?'原生':''};
}
function probe(policy,url){
  return new Promise(resolve=>{
    try{$httpClient.get({url,policy,timeout:6,'auto-redirect':false,
      headers:{Accept:'application/json','Cache-Control':'no-cache'}},(err,res,body)=>{
      if(err||!res) return resolve({error:'连接失败或超时'});
      const status=Number(res.status);
      if(status!==200) return resolve({error:status===429?'IPPure 限流':'HTTP '+status});
      resolve(parse(body));
    });}catch(_){resolve({error:'请求失败'});}
  });
}
// Probe through the group itself.
async function worker() {
  while (!finished && next < queue.length && Date.now() < stopStarting) {
    const row=queue[next++];
    row.url='https://my.ippure.com/v1/info?gip='+Date.now()+runToken+'-'+row.index;
    const request=probe(row.group,row.url);
    if(row.target!=='DIRECT'){
      running.add(row.url);
      scanRunning();
    }
    const result=await request;
    running.delete(row.url);
    if(finished) return;
    Object.assign(row,result,{ready:true});
  }
}
// Only section keys are needed. Never retain, log or fetch the values.
function sectionNames(content){
  const lines=Array.isArray(content)?content:typeof content==='string'?content.split(/\r?\n/):[];
  const order=new Set();
  for(const line of lines){
    if(typeof line!=='string'||/^\s*[#;]/.test(line))continue;
    const key=line.match(/^\s*(?:"([^"]+)"|([^=]+?))\s*=/);
    const name=key&&clean(key[1]||key[2]);
    if(name)order.add(name);
  }

  return order;
}
async function completeSelections(all,decisions,groups){
  const noGroupData=!Object.keys(groups).length;
  const missing=[...all].filter(g=>!clean(decisions[g])&&(noGroupData||own(groups,g)));
  const found=new Map();
  await bounded(pool(missing,async g=>{
    const data=await bounded(local('/v1/policy_groups/select?group_name='+encodeURIComponent(g)),450,{});
    const selected=clean(data.policy);
    if(selected && selected!==g)found.set(g,selected);
  }),1200,null);
  return Object.assign(Object.create(null),decisions,Object.fromEntries(found));
}
async function main(){
  const [names,configured]=await Promise.all([
    listGroups(),bounded(local('/v1/profiles/section?name=Proxy%20Group').then(d=>sectionNames(d.content)),900,[])
  ]);
  let decisions={},groups={};
  try{const details=$surge.selectGroupDetails();decisions=details.decisions||{};groups=details.groups||{};}catch(_){}
  partial=!names.length;
  const available=new Set([...names,...Object.keys(groups),...Object.keys(decisions)]);
  const all=new Set([...Array.from(configured).filter(name=>available.has(name)),...available]);
  decisions=await completeSelections(all,decisions,groups);
  if(!all.size)return end('未读到策略组，请确认配置含策略组且脚本有权读取。');
  for(const group of all){
    let target=group;
    const seen=new Set();
    while(own(decisions,target)&&typeof decisions[target]==='string'&&decisions[target]){
      if(seen.has(target))break;
      seen.add(target);
      target=decisions[target];
    }
    const cycle=seen.has(target);
    if(byIdentifier.has(target)) target=byIdentifier.get(target);
    if(/^POLICY::/.test(target)) target=group;
    const row={group,target,dynamic:all.has(target)};
    rows.push(row);
    if(cycle){row.error='循环引用';continue;}
    if(/^(REJECT(?:-.*)?|DROP)$/i.test(target)){row.error='拒绝策略';continue;}
    if(!includeDirect&&/^DIRECT$/i.test(target)){row.error='已跳过直连';continue;}
    // Resolve each group through its own request, including nested groups.
    row.index=queue.length;
    queue.push(row);
  }
  let offset=0;
  try{offset=Number($persistentStore.read(cursorKey))||0;}catch(_){}
  if(offset>0&&offset<queue.length)queue=queue.slice(offset).concat(queue.slice(0,offset));
  await Promise.all(Array.from({length:Math.min(parallel,queue.length)},worker));
  if(!finished){
    closed = true;
    await enrich().catch(()=>{});
    await Promise.all([completeCities().catch(()=>{}),completeEntryTypes().catch(()=>{})]);
    await supplementV6().catch(()=>{});
    if(v6Supplement && entryEnabled)for(const r of rows){
      if(!ipv6Public(r.ip)||!needsKind(r))continue;
      const kind=entryTypes.get(r.ip);
      if(kind && validTypes.has(kind) &&
        !(r.kind && kind.startsWith('住宅')))r.kind=kind;
    }
    end();
  }
}
setTimeout(()=>end('本轮超时，刷新续测'),56000);
main().catch(()=>end('读取策略或处理结果失败，请重新刷新。'));
