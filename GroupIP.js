// GroupIP 2.11.0 | Surge iOS | No routing changes. Only GET requests.
// Set false to skip known direct routes. Dynamic groups may still use DIRECT.
const includeDirect = true;
const parallel = 4;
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
  return text.replace(/^未取得（(.+)）$/,'$1').replace('策略组未返回实际节点','节点未返回')
    .replace('无可用节点地址','无节点地址').replace('域名无可用缓存','无 DNS 缓存')
    .replace('非住宅（机房等）','非住宅').replace('类型未知','未知')
    .replace('非公网地址','非公网').replace('检测已关闭','已关闭')
    .replace('查询未确认','未确认').replace('限流，稍后重试','限流')
    .replace(/ · /g,'·');
}
// Each Chinese label is two characters. ISP uses its natural width.
function field(key, value) {
  return key + ': ' + value;
}
function addressLines(side, address, location, attributes, provider) {
  const lines=[field(side,shortDetail(address))];
  if (location !== undefined) {
    lines.push(field('位置',location||'城市未知'),
      field('属性',shortDetail(attributes)),field('ISP',organization(provider)));
  }
  return lines;
}
function renderRow(r) {
  const direct = r.target === 'DIRECT';
  const label = name => clean(clean(name).replace(/[\u{1F1E6}-\u{1F1FF}]+/gu,'')) || '未命名';
  const group=label(r.group), target=label(r.target);
  const route=group===target ? compact(group,30) : compact(group,12)+'→'+compact(target,17);
  const entry = clean(r.entry);
  const source = entry.endsWith('（推断）') ? ' [推]' : entry.endsWith('（DNS 候选）') ? ' [候选]' : entry.endsWith('（配置）') ? ' [配]' : '';
  const [address,place] = entry.replace(/（(DNS 候选|配置|连接|推断)）$/,'').split(' / ')[0].split(' · ');
  const ip = direct ? '' : literal(address);
  const attributes = [r.kind||'类型未知',r.origin].filter(Boolean).join(' · ');
  const lines = [quality(r.score)+' '+route];
  if(ip) {
    const same = ip === r.ip;
    const location = cityByIP.get(ip) || (same && r.place) || place || '城市未知';
    lines.push(...addressLines('入口',ip+source,location,entryLabel(ip),
      preferredProvider(ip)));
  } else {
    lines.push(...addressLines('入口',direct ? '直连' : entry || '未取得'));
  }
  lines.push('');
  if(r.ip) {
    lines.push(...addressLines('落地',r.ip,cityByIP.get(r.ip)||r.place||'城市未知',attributes,preferredProvider(r.ip)));
  } else {
    lines.push(...addressLines('落地',r.error || (r.deferred ? '待下轮检测' : '本轮超时')));
  }
  return lines.join('\n');
}
function displayRows(list) {
  const rank = r => bandOf(r.score) === 4 ? Infinity : r.score;
  return list.map((row,i)=>({row,i,rank:rank(row)}))
    .sort((a,b)=>a.rank-b.rank || a.i-b.i)
    .map(item=>renderRow(item.row));
}
function end(message) {
  if (finished) return;
  finished = true;
  for (const job of queue) if (!job.url) for (const row of job.rows) row.deferred = true;
  const now = new Date();
  const count = rows.filter(r => r.ip).length;
  const counts = bands.map(() => 0);
  for (const r of rows) counts[bandOf(r.score)]++;
  const lines = [];
  if (partial) lines.push('仅读到手选组');
  if (message) lines.push(message);
  const waiting = queue.filter(j => !j.url).length;
  if (waiting) lines.push('待测 '+waiting+' 条');
  if (rows.length) lines.push((lines.length?'\n':'')+displayRows(rows).join('\n\n'));
  const pending = queue.find(job => !job.ready);
  if (queue.length) {
    try { $persistentStore.write(String(pending ? pending.index : 0), cursorKey); } catch (_) {}
  }
  const failures=rows.filter(r=>r.target!=='DIRECT'&&!literal(clean(r.entry).split(' · ')[0]));
  if(failures.length) {
    const reasons=new Map();
    for(const r of failures) {
      const key=r.entry||r.error||'查询未完成';
      reasons.set(key,(reasons.get(key)||0)+1);
    }
    console.log('[GroupIP 2.11] 外部节点名 '+external.size+'，入口缺失 '+failures.length+'，'+
      Array.from(reasons,([k,v])=>k+' × '+v).join('，'));
  }
  const highest = [3,2,1,0,4].find(i => counts[i]) ?? 4;
  $done({
    title: '出口 ' + count + '/' + rows.length + ' · 已评 ' + (rows.length-counts[4]) + ' · ' + pad(now.getHours()) + ':' + pad(now.getMinutes()),
    content: lines.join('\n'), icon: 'network', 'icon-color': bands[highest][3]
  });
}
// Index external policies by group, never guess across equal names.
const byIdentifier = new Map(), external = new Map(), sources = new Map(), downloads = new Map(), dnsTasks = new Map();
const options = typeof $argument === 'string' ? $argument.split('&') : [];
const allowSubscription = options.includes('subscription=1');
const allowDoH = options.includes('dns=1');
const unquote = s => clean(s).replace(/^"|"$/g,'');
function indexExternal(data) {
  for (const item of Array.isArray(data['external-policies']) ? data['external-policies'] : []) {
    if (!item || !clean(item.name) || !clean(item.group)) continue;
    if (!external.has(item.name)) external.set(item.name,[]);
    external.get(item.name).push(item);
    if(clean(item.identifier)) byIdentifier.set(item.identifier,item);
  }
}
async function readGroups() {
  const data = await local('/v1/profiles/section?name=Proxy%20Group');
  const lines = Array.isArray(data.content) ? data.content : cleanLines(data.content);
  for (const line of lines) {
    if(typeof line !== 'string' || /^\s*[#;]/.test(line)) continue;
    const pos=line.indexOf('=');
    if(pos<1) continue;
    const parts=line.slice(pos+1).match(/(?:[^,"]|"[^"]*")+/g)||[];
    const attrs=new Map();
    for(const part of parts) {
      const i=part.indexOf('=');
      if(i>0) attrs.set(part.slice(0,i).trim().toLowerCase(),unquote(part.slice(i+1)));
    }
    sources.set(unquote(line.slice(0,pos)),{
      url:attrs.get('policy-path'), prefix:attrs.get('external-policy-name-prefix')||'',
      includes:(attrs.get('include-other-group')||'').split(',').map(clean).filter(Boolean),
      via:attrs.get('underlying-proxy'), modified:/underlying-proxy\s*=/i.test(attrs.get('external-policy-modifier')||'')
    });
  }
}
function cleanLines(body) { return typeof body==='string' ? body.split(/\r?\n/) : []; }
function originFor(group,name,visited=new Set()) {
  const root=!visited.size;
  if(visited.has(group)||visited.size>=64) return null;
  visited.add(group);
  const source=sources.get(group);
  const matches=external.get(name)||[];
  const item=matches.find(x=>x.group===group);
  if(item) return {item,source};
  if(source) {
    for(const child of source.includes) {
      const hit=originFor(child,name,visited);
      if(hit) return hit;
    }
    if(source.url && !matches.length) return {source};
  }
  if(root && matches.length===1 && !known.has(name))
    return {item:matches[0],source:sources.get(matches[0].group)};
  return null;
}
function readSubscription(body) {
  const proxies=new Map();
  if(typeof body!=='string'||body.length>4194304) return proxies;
  let active=!/^\s*\[[^\]]+\]\s*$/m.test(body);
  for(const line of cleanLines(body)) {
    if(/^\s*\[/.test(line)) {active=/^\s*\[Proxy\]\s*$/i.test(line);continue;}
    if(!active||/^\s*[#;]/.test(line)) continue;
    const i=line.indexOf('=');
    if(i<=0) continue;
    const endpoint=fromLine(line.slice(i+1));
    if(endpoint) proxies.set(unquote(line.slice(0,i)),endpoint);
  }
  return proxies;
}
function getText(url,timeout) {
  return new Promise(resolve=>{
    try {
      $httpClient.get({url,timeout,'auto-cookie':false,'auto-redirect':false},(err,res,body)=>
        resolve(!err&&res&&+res.status===200?body:''));
    } catch(_) {resolve('');}
  });
}
async function subscriptionHost(source,name) {
  const url=source.url;
  if(!allowSubscription || !/^https:\/\/[a-z0-9.-]+(?::\d+)?(?:[/?][^\s]*)?$/i.test(url)||/^https:\/\/masked[/?]/i.test(url)) return '';
  if(!downloads.has(url)) downloads.set(url,getText(url,3).then(readSubscription));
  const entries=await downloads.get(url);
  const raw=source.prefix && name.startsWith(source.prefix) ? name.slice(source.prefix.length) : name;
  const p=entries.get(raw);
  if(!p) return '';
  if(p.via && p.via!=='DIRECT') return endpoint(p.via);
  return validHost(p.host);
}
function validHost(value) {
  const host=literal(value)||clean(value).replace(/:\d+$/,'');
  if(!host||/^masked$/i.test(host))return '';
  return literal(host)||(/^[a-z0-9._-]+$/i.test(host)?host.toLowerCase().replace(/\.$/,''):'');
}
async function locate(row) {
  const group=row.owner, name=row.target;
  for(const key of row.path||[]) {
    const via=sources.get(key)?.via;
    if(via && via!=='DIRECT') return endpoint(via);
  }
  if(row.dynamic) {
    const info=await bounded(local('/v1/policy_groups/select?group_name='+encodeURIComponent(name)),450,{});
    const raw=clean(info.policy);
    const selected=byIdentifier.get(raw)?.name||raw;
    if(!selected || selected===name || /^POLICY::/.test(selected) || sources.has(selected) ||
       /^(DIRECT|REJECT|DROP)$/i.test(selected)) return endpoint(name);
    row.target=selected;
    if(byIdentifier.has(raw)) row.owner=byIdentifier.get(raw).group;
    row.dynamic=false;
    return locate(row);
  }
  const match=originFor(group,name);
  if(!match) {
    if((external.get(name)||[]).length>1&&!known.has(name)) {row.reason='外部节点重名';return '';}
    return endpoint(name);
  }
  const {item,source}=match;
  row.reason='订阅未提供地址';
  if(source?.via && source.via!=='DIRECT') return endpoint(source.via);
  if(source?.modified) {row.reason='链式代理入口未知';return '';}
  // Some builds expose a server field or accept the opaque ID in detail.
  // Neither is required by Surge. Never decode an opaque identifier.
  const host=validHost(item?.server||item?.serverAddress||item?.host) ||
    (item?.identifier ? await endpoint(item.identifier) : '');
  if(host) return host;
  if(source?.url && !finished) {
    row.reason=allowSubscription?'订阅不可读或未匹配':'已关闭订阅补查';
    row.source=source;
  }
  return '';
}
// Opt-in only: DNS queries disclose the node hostname to the resolver.
async function resolveCandidate(host) {
  if(!allowDoH || !host.includes('.') || /\.(local|internal|lan|localhost|home|test|invalid|example|arpa)$/i.test(host)) return '';
  if(!dnsTasks.has(host)) dnsTasks.set(host,(async()=>{
    for(const type of [1,28]) {
      if(finished) break;
      try {
        const data=JSON.parse(await getText('https://dns.google/resolve?name='+encodeURIComponent(host)+'&type='+type,2));
        if(data.Status!==0 || !Array.isArray(data.Answer)) continue;
        const hit=data.Answer.find(a=>a.type===type&&publicAddress(literal(a.data)));
        if(hit) return literal(hit.data);
      } catch(_) {}
    }
    return '';
  })());
  return dnsTasks.get(host);
}

async function listGroups(){
  let data=await bounded(local('/v1/policies?include_external=true'),1500,{});
  indexExternal(data);
  if(!Array.isArray(data['policy-groups']) || !data['policy-groups'].length)
    data=await bounded(local('/v1/policies'),1500,{});
  const names=data['policy-groups'];
  return Array.isArray(names)?names.filter(x=>typeof x==='string'&&x):[];
}
// Local only. Never log or send proxy definitions, hostnames or DNS cache.
function local(path){
  return new Promise(resolve=>{
    try{$httpAPI('GET',path,{},d=>resolve(d||{}));}catch(_){resolve({});}
  });
}
function literal(value){
  const s=clean(value).replace(/^\[([^\]]+)\](?::\d+)?$/,'$1').replace(/^(\d+\.\d+\.\d+\.\d+):\d+$/,'$1');
  if(/^\d{1,3}(\.\d{1,3}){3}$/.test(s)&&s.split('.').every(x=>+x<256))return s;
  if (/^::ffff:/i.test(s) && s.includes('.')) return literal(s.slice(7));
  if (/^:(?!:)|(?:^|[^:]):$/.test(s)) return '';
  if(!/^[a-f\d:]+$/i.test(s)||!s.includes(':')||/:::/.test(s))return '';
  const halves=s.split('::'),fields=s.split(':').filter(Boolean);
  return fields.every(x=>x.length<=4)&&((halves.length===1&&fields.length===8)||(halves.length===2&&fields.length<8))?s:'';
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
  if (ip.includes(':')) return /^[23][0-9a-f]{3}:/i.test(ip) && !/^2001:0*db8:/i.test(ip);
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
function entryLabel(ip) {
  if(!entryEnabled) return '检测已关闭';
  return entryTypes.get(ip) || (publicAddress(ip)?'待检测':'非公网地址');
}
function canonical(ip) {
  const s=literal(ip).toLowerCase();
  if(!s.includes(':')) return s;
  const [l,r='']=s.split('::');
  const a=l?l.split(':'):[], b=r?r.split(':'):[];
  return [...a,...Array(8-a.length-b.length).fill('0'),...b].map(v=>parseInt(v,16).toString(16)).join(':');
}
function classifyEntry(ip,data) {
  if(!data || !canonical(ip) || canonical(data.ip||data.address)!==canonical(ip)) return '';
  const raw=data.connection_type || data.connectionType || data.connection?.type ||
    data.reputation?.connection_type || data.type || data.connection;
  return typeLabels.get(clean(raw).toLowerCase().replace(/[_-]/g,' '))||'';
}
async function completeEntryTypes(){
  if(!entryEnabled || finished) return;
  const unique=new Map();
  for(const row of rows) {
    if(row.target==='DIRECT') continue;
    const ip=literal(clean(row.entry).split(' · ')[0]);
    if(!publicAddress(ip)) continue;
    const key=canonical(ip);
    if(!unique.has(key)) unique.set(key,new Set());
    unique.get(key).add(ip);
  }
  if(!unique.size) return;
  const now=Date.now(), deadline=now+4100;
  let saved={};
  try { saved=JSON.parse($persistentStore.read(typeCacheKey)||'{}')||{}; } catch(_) {}
  const valid=new Set(typeLabels.values());
  const cache=new Map((Array.isArray(saved.items)?saved.items:[]).filter(x=>
    Array.isArray(x)&&publicAddress(x[0])&&valid.has(x[1]?.label)&&x[1].until>now&&x[1].until<=now+21600000));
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
        $httpClient.get({url:svc.url+encodeURIComponent(ip),timeout:2,'auto-redirect':false,'auto-cookie':false},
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
        cache.set(key,{label,until:now+21600000});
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
  if(!d || d.success!==true || (d.ip && canonical(d.ip)!==canonical(ip))) return;
  if(!cityByIP.has(ip) && chineseCity(d.city)) cityByIP.set(ip,locationOf(ip,d));
  if(d.connection) rememberProvider(ip,d.connection);
}
async function completeCities(){
  if(!onlineCities || finished) return;
  const pending=new Set(), now=Date.now(), ttl=6*3600000;
  let cache=new Map();
  try{
    const saved=JSON.parse($persistentStore.read(providerKey)||'[]');
    if(Array.isArray(saved)) cache=new Map(saved.filter(item=>Array.isArray(item)&&
      item[1]?.until>now&&item[1].until<=now+ttl));
  }catch(_){}
  function collect(ip,place){
    if(!publicAddress(ip))return;
    if(place && !place.endsWith('未知'))cityByIP.set(ip,place);
    if(cache.has(ip))applyLookup(ip,cache.get(ip));
    pending.add(ip);
  }
  for(const r of rows){
    collect(r.ip,r.place);
    const [ip,place]=clean(r.entry).replace(/（(DNS 候选|配置|连接|推断)）$/,'').split(' / ')[0].split(' · ');
    if(r.target!=='DIRECT')collect(ip,place);
  }
  const ips=[...pending].filter(ip=>!cache.has(ip) &&
    (!cityByIP.has(ip) || (lookupISP&&!providers.has(ip))));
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
              if(d.success===true && (!d.ip||canonical(d.ip)===canonical(ip))){
                const record={success:true,ip,city:chineseCity(d.city),until:now+ttl,
                  connection:{isp:providerName(d.connection?.isp)}};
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
const descriptions = new Map();
function describe(ip) {
  if (!descriptions.has(ip)) descriptions.set(ip, [ip, locationOf(ip)].join(' · '));
  return descriptions.get(ip);
}
const known=new Map(), detailCache=new Map();
function fromLine(line){
  const parts=line.split(',').map(x=>x.trim().replace(/^"|"$/g,''));
  if(!/^(http|https|socks5(-tls)?|ss|snell|vmess|trojan|hysteria2?|tuic(-v5)?|anytls|vless|ssh|naive|shadowtls)$/i.test(parts[0]))return null;
  const via=parts.find(x=>/^underlying-proxy\s*=/i.test(x));
  return {host:parts[1],via:via?via.slice(via.indexOf('=')+1).trim().replace(/^"|"$/g,''):''};
}
async function readProxies(){
  const data=await local('/v1/profiles/section?name=Proxy');
  const lines=Array.isArray(data.content)?data.content:String(data.content||'').split(/\r?\n/);
  for(const l of lines){
    if(typeof l!=='string'||/^\s*[#;]/.test(l))continue;
    const i=l.indexOf('='),p=fromLine(l.slice(i+1));
    if(i>0&&p)known.set(l.slice(0,i).trim().replace(/^"|"$/g,''),p);
  }
}
async function endpoint(name,seen=new Set()){
  if(finished||!name||seen.has(name)||seen.size>=10)return '';
  seen.add(name);
  let p=known.get(name);
  if(!p){
    if(!detailCache.has(name))detailCache.set(name,bounded(local('/v1/policies/detail?policy_name='+encodeURIComponent(name)),700,{}).then(d=>{
      const a=typeof d.policy==='object'&&d.policy?d.policy:d;
      let line=clean(a.line||a.descriptor||a['policy-descriptor']);
      if(line.startsWith(name+' ')||line.startsWith(name+'='))line=line.slice(line.indexOf('=')+1).trim();
      return fromLine(line)||{host:clean(a.server||a.serverAddress||a.host||a.hostname),via:clean(a['underlying-proxy']||a.underlyingProxy)};
    }));
    p=await detailCache.get(name);
  }
  if(p.via&&p.via!=='DIRECT')return endpoint(p.via,seen);
  return validHost(p.host);
}
// Scan once for all requested hosts. Do not mistake resolver IPs for answers.
function dnsIndex(data, hosts) {
  const index = new Map();
  const normalize = value => clean(value).toLowerCase().replace(/\.$/, '');
  const answer = /^(a|aaaa|ip|ips|address|addresses|answer[s]?|result[s]?|record[s]?|ipv[46]|value|data|rdata|v[46])$/i;
  function walk(value, host, depth) {
    if (!value || depth > 10) return;
    if (typeof value === 'string' && host) {
      for (const token of value.split(/[\s,;]+/)) {
        const ip = literal(token);
        if (!ip || /^198\.(18|19)\./.test(ip) || ip === '0.0.0.0' || ip === '::') continue;
        if (!index.has(host)) index.set(host, new Set());
        index.get(host).add(ip);
      }
      return;
    }
    if (typeof value !== 'object') return;
    if (Array.isArray(value)) {
      for (const item of value) walk(item, host, depth + 1);
      return;
    }
    const domain = normalize(value.domain || value.hostname || value.host || value.name);
    if (hosts.has(domain)) host = domain;
    for (const key of Object.keys(value)) {
      const name = normalize(key);
      if (hosts.has(name)) walk(value[key], name, depth + 1);
      else if (host && answer.test(key)) walk(value[key], host, depth + 1);
      else if (!host && !(domain && answer.test(key))) walk(value[key], '', depth + 1);
    }
  }
  walk(data, '', 0);
  return index;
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
function peerOf(rec) {
  return socketIP(rec.proxyServerAddress)||socketIP(rec.proxyAddress)||socketIP(rec.proxyRemoteAddress);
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
    for(const key of ['finalPolicy','policyName','policy','isDirect','proxyServerAddress','proxyAddress','proxyRemoteAddress','remoteAddress']){
      if(rec[key]) merged[key]=rec[key];
    }
    byURL.set(url,merged);
  }
}
function scanRunning(){
  if(polling||finished||closed||!running.size) return;
  polling=true;
  lastScan=Promise.resolve().then(async()=>{
    const targets=new Set([...running].filter(url=>{
      const rec=byURL.get(url)||{};
      return !peerOf(rec)&&!socketIP(rec.remoteAddress)&&!directRecord(rec);
    }));
    if(!targets.size)return;
    capture(await bounded(local('/v1/requests/active'),450,{}),targets);
  }).catch(()=>{}).then(()=>{
    polling=false;
    if(!finished&&!closed&&running.size) setTimeout(scanRunning,180);
  });
}
async function enrich() {
  const active=queue.filter(j=>j.url&&j.rows[0].target!=='DIRECT');
  if(!active.length) return;
  const urls=new Set(active.map(j=>j.url));
  const recent=bounded(local('/v1/requests/recent'),1200,{});
  await lastScan;
  capture(await recent,urls);
  for(const job of active){
    if(directRecord(byURL.get(job.url)||{})) {
      for(const row of job.rows) row.target='DIRECT';
    }
  }
  // A dynamic group can use a different node for every request.
  // Use only this probe's record, never the first or fastest member.
  await bounded(pool(active,async job=>{
    const row=job.rows[0], rec=byURL.get(job.url)||{};
    if(directRecord(rec)||!row.dynamic || row.host) return;
    const raw=clean(rec.finalPolicy || rec.policyName || rec.policy);
    const selected=byIdentifier.get(raw)?.name||raw;
    if(!selected || selected===row.owner || selected==='DIRECT' || sources.has(selected) ||
       !(external.has(selected)||known.has(selected))) return;
    row.target=selected;
    if(byIdentifier.has(raw)) row.owner=byIdentifier.get(raw).group;
    row.dynamic=false;
    if(peerOf(rec)) return;
    const host=await locate(row);
    if(!finished && host) {
      row.host=host;
      if(literal(host)) row.entry=describe(host)+'（配置）';
    }
  }),1800,null);
  // Only fetch missing addresses. Never follow redirects or store the subscription.
  if(allowSubscription) await bounded(pool(active,async job=>{
    const first=job.rows[0];
    const rec=byURL.get(job.url)||{};
    if(first.target==='DIRECT'||first.host||!first.source||peerOf(rec)||socketIP(rec.remoteAddress)) return;
    const host=await subscriptionHost(first.source,first.target);
    if(!host || finished) return;
    for(const row of job.rows) {
      row.host=host;
      if(literal(host)) row.entry=describe(host)+'（配置）';
    }
  }),3400,null);
  const hosts = new Set(active.map(j => j.rows[0].host).filter(h => h && !literal(h)));
  const dns=hosts.size ? await bounded(local('/v1/dns'),1200,{}) : {};
  const candidates = hosts.size ? dnsIndex(dns, hosts) : new Map();
  for (const job of active) {
    const rec = byURL.get(job.url) || {};
    if(directRecord(rec)) continue;
    const peer = peerOf(rec);
    const remote=socketIP(rec.remoteAddress);
    const host = job.rows[0].host;
    let entry;
    if (peer) entry = describe(peer) + '（连接）';
    else if(remote && (!host || literal(host)===remote ||
      (!literal(host) && (!candidates.get(host)?.size || candidates.get(host).has(remote))))) {
      entry=describe(remote)+(host && (literal(host)===remote || candidates.get(host)?.has(remote)) ? '（连接）' : '（推断）');
    } else if (host && !literal(host)) {
      const ips = candidates.get(host) || new Set();
      if (ips.size) {
        const sample = Array.from(ips).slice(0, 3).map(describe);
        entry = sample.join(' / ') + (ips.size > 3 ? ' 等' + ips.size + '个' : '') + '（DNS 候选）';
      } else entry = allowDoH?'域名未解析':'域名无可用缓存';
    } else if(!host) {
      const row=job.rows[0];
      entry='未取得（'+(row.reason||(row.dynamic?'策略组未返回实际节点':'无可用节点地址'))+'）';
    }
    if (entry) for (const row of job.rows) row.entry = entry;
  }
  if(allowDoH) await bounded(pool(active,async job=>{
    const row=job.rows[0];
    if(row.entry!=='域名未解析') return;
    const ip=await resolveCandidate(row.host);
    if(ip&&!finished) for(const r of job.rows) r.entry=describe(ip)+'（DNS 候选）';
  }),2600,null);
}
function parse(body){
  let d;
  try{d=JSON.parse(body);}catch(_){return {error:'非 JSON 响应'};}
  const ip=literal(d&&d.ip);
  if(!ip) return {error:'无有效 IP'};
  const isp=providerName(d.isp)||providerName(d.connection?.isp);
  if(isp) rememberProvider(ip,{isp});
  const n=d.fraudScore;
  const score=(typeof n==='number'||(typeof n==='string'&&/^\d+(\.\d+)?$/.test(n)))&&+n>=0&&+n<=100?+n:null;
  return {ip,score,place:locationOf(ip,d),
    kind:d.isResidential===true?'住宅':d.isHosting===true||d.isDatacenter===true||d.isDataCenter===true?'机房':d.isResidential===false?'非住宅（机房等）':'',
    origin:d.isBroadcast===true?'广播':d.isBroadcast===false?'原生':''};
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
// Probe with the group itself. Give the local lookups their own small pool.
async function worker() {
  while (!finished && next < queue.length && Date.now() < stopStarting) {
    const job = queue[next++];
    job.url = 'https://my.ippure.com/v1/info?gip=' + Date.now() + runToken + '-' + job.index;
    if (job.rows[0].target !== 'DIRECT') scheduleLookup(job);
    const request=probe(job.policy,job.url);
    if(job.rows[0].target!=='DIRECT'){
      running.add(job.url);
      if(running.size===1) scanRunning();
    }
    const result=await request;
    running.delete(job.url);
    if (finished) return;
    for (const row of job.rows) Object.assign(row, result);
    job.ready = true;
  }
}
const available = Array.from({length: parallel}, () => Promise.resolve());
let lane = 0;
function scheduleLookup(job) {
  const slot = lane++ % available.length;
  available[slot] = available[slot].then(async () => {
    if (finished || closed) return;
    const first=job.rows[0];
    const host = await locate(first);
    for(const row of job.rows) row.reason=first.reason;
    if (!host || closed || finished) return;
    const entry = literal(host) ? describe(host) + '（配置）' : '';
    for (const row of job.rows) Object.assign(row, {host, entry});
  }).catch(() => {});
}
async function main(){
  const localProfiles=bounded(Promise.all([readProxies(),readGroups()]),1200,null);
  const names=await listGroups();
  await localProfiles;
  let decisions={},groups={};
  try{const details=$surge.selectGroupDetails();decisions=details.decisions||{};groups=details.groups||{};}catch(_){}
  partial=!names.length;
  const all=new Set([...names,...Object.keys(groups),...Object.keys(decisions)]);
  if(!all.size)return end('未读到策略组，请确认配置含策略组且脚本有权读取。');
  const jobs=new Map();
  for(const group of all){
    let target=group;
    const seen=new Set();
    while(own(decisions,target)&&typeof decisions[target]==='string'&&decisions[target]){
      if(seen.has(target))break;
      seen.add(target);
      target=decisions[target];
    }
    const identified=byIdentifier.get(target);
    if(identified) target=identified.name;
    if(/^POLICY::/.test(target)) target=group;
    const path=Array.from(seen);
    const owner=identified?.group||(all.has(target)?target:path[path.length-1]||group);
    const row={group,target,owner,path:path.includes(owner)?path:path.concat(owner),dynamic:all.has(target)};
    rows.push(row);
    if(seen.has(target)){row.error='循环引用';continue;}
    if(/^(REJECT(?:-.*)?|DROP)$/i.test(target)){row.error='拒绝策略';continue;}
    if(!includeDirect&&/^DIRECT$/i.test(target)){row.error='已跳过直连';continue;}
    // Share only known fixed selections. Identically named external nodes
    // may belong to separate subscriptions. Always probe through a group.
    const fixed=seen.size>0 && !all.has(target) && (target==="DIRECT" || !partial);
    const last=Array.from(seen).pop();
    const key=fixed && !row.path.some(g=>sources.get(g)?.via)?JSON.stringify(['select',target==='DIRECT'?'':last,target]):JSON.stringify(['group',group]);
    if(!jobs.has(key))jobs.set(key,{policy:group,rows:[],index:jobs.size});
    jobs.get(key).rows.push(row);
  }
  queue=Array.from(jobs.values());
  let offset=0;
  try{offset=Number($persistentStore.read(cursorKey))||0;}catch(_){}
  if(offset>0&&offset<queue.length)queue=queue.slice(offset).concat(queue.slice(0,offset));
  await Promise.all(Array.from({length:Math.min(parallel,queue.length)},worker));
  if(!finished){
    await bounded(Promise.all(available), 1500, null);
    closed = true;
    await enrich().catch(()=>{});
    await Promise.all([completeCities().catch(()=>{}),completeEntryTypes().catch(()=>{})]);
    end();
  }
}
setTimeout(()=>end('本轮超时，刷新续测'),56000);
main().catch(()=>end('读取策略或处理结果失败，请重新刷新。'));
