// GroupIP 1.9.1 | Surge iOS | No routing changes. Only GET requests.
// Set false to skip known direct routes. Dynamic groups may still use DIRECT.
const includeDirect = true;
const parallel = 4;
const stopStarting = Date.now() + 40500; // reserve time for the last probes and enrichment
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
// Approximate width in half-width characters. Never shorten an IP address.
const budget = 46;
const width = str => Array.from(str).reduce((n,c) => n + (/^[ -~]$/.test(c) ? 1 : 2),0);
function shorten(s, limit) {
  if (width(s) <= limit) return s;
  if (limit < 3) return '';
  let result = '';
  for (const c of s) {
    if (width(result) + width(c) > limit-2) break;
    result += c;
  }
  return result.trimEnd() + '…';
}
// U+2007 is a digit-width space. Only pad the display, never the address used in requests.
const ipColumns = 15;
function ipCell(ip) {
  if (!literal(ip)) return ip;
  return ip.padEnd(ipColumns, '\u2007');
}
function addressLine(label, ip, place, network, suffix='') {
  const base = label + '  ' + ipCell(ip);
  const org = clean(network).replace(/^运营商 /,'').replace(/\bChina Telecom\b/i,'中国电信')
    .replace(/\bChina Unicom\b/i,'中国联通').replace(/\bChina Mobile\b/i,'中国移动');
  const room = budget + 3 - width((base + suffix).replace(/\u2007/g,' ')) - 2;
  const loc = clean(cityByIP.get(ip) || place);
  const space = room - width(loc) - 3;
  const name = org.replace(/\s+AS\d+$/i,'');
  const provider = width(org) <= space ? org : shorten(name,space);
  return base + '  ' + [loc,provider].filter(Boolean).join(' · ') + suffix;
}
function entryLine(r) {
  if (r.target === 'DIRECT') return '入口  直连，无代理入口';
  const entry = clean(r.entry);
  if (!entry) return '入口  未取得';
  const dns = entry.endsWith('（DNS 候选）');
  const suffix = dns ? ' [候选]' : entry.endsWith('（配置）') ? ' [配]' : '';
  const first = entry.replace(/（(DNS 候选|配置|连接)）$/,'').split(' / ')[0];
  const [ip,place,...rest] = first.split(' · ');
  return addressLine('入口',ip,place,rest.join(' · '),suffix);
}
const plainName = name => clean(name).replace(/[🇦-🇿]{2}/gu,'').trim();
function renderRow(r) {
  const level = bandOf(r.score);
  const badge = bands[level][1] + ' ' + (level === 4 ? '未评分' : r.score) + '  ';
  const tags = [r.kind,r.origin].filter(Boolean).join(' ');
  const tail = tags ? ' · ' + tags : '';
  // Thin spaces leave room for node numbers in the title.
  const fixed = badge+tail;
  const room = Math.floor(budget-width(fixed)+(fixed.split(' ').length-1)*0.5);
  const target = r.target !== r.group ? plainName(r.target).replace(/([一-龥]) +(?=\d)/g,'$1') : '';
  const arrow = width(plainName(r.group)+target)+4 > room ? '→' : ' → ';
  const left = room-width(arrow);
  const group = shorten(plainName(r.group),target ? Math.max(6,left-Math.min(10,width(target))) : room);
  const node = target ? arrow + shorten(target,left-width(group)) : '';
  const exit = r.ip ? addressLine('落地',r.ip,r.place||'城市未知',r.network)
    : '落地  ' + (r.error || (r.deferred ? '待下轮检测' : '本轮超时'));
  return [badge+group+node+tail, entryLine(r), exit].join('\n');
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
  const summary = counts.map((n,i) => n ? bands[i][1] + ' ' + n : '').filter(Boolean).join('   ');
  const lines = [];
  if (summary) lines.push(summary + '   ·   纯净度从高到低');
  if (partial) lines.push('仅读到手选组 · 全组列表不可用');
  if (message) lines.push(message);
  const waiting = queue.filter(j => !j.url).length;
  if (waiting) lines.push('剩余 ' + waiting + ' 条线路，下次刷新优先检测');
  if (rows.length) lines.push(displayRows(rows).join('\n\n'));
  const pending = queue.find(job => !job.ready);
  if (queue.length) {
    try { $persistentStore.write(String(pending ? pending.index : 0), cursorKey); } catch (_) {}
  }
  const highest = [3,2,1,0,4].find(i => counts[i]) ?? 4;
  $done({
    title: '出口 ' + count + '/' + rows.length + '  ·  已评分 ' + (rows.length-counts[4]) + '  ·  ' + pad(now.getHours()) + ':' + pad(now.getMinutes()),
    content: lines.join('\n'), icon: 'network', 'icon-color': bands[highest][3]
  });
}
function listGroups(){
  return new Promise(resolve=>{
    setTimeout(()=>resolve([]),3500);
    try{$httpAPI('GET','/v1/policies',{},data=>{
      const names=data&&data['policy-groups'];
      resolve(Array.isArray(names)?names.filter(x=>typeof x==='string'&&x):[]);
    });}catch(_){resolve([]);}
  });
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
  portland:'波特兰',fremont:'弗里蒙特',santaClara:'圣克拉拉','santa clara':'圣克拉拉',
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
  const city = chineseCity(data.city);
  if (city) return city;
  let code = clean(data.countryCode || data.country_code).toUpperCase();
  if (!/^[A-Z]{2}$/.test(code) || code === 'ZZ') {
    try { code = clean($utils.geoip(ip)).toUpperCase(); } catch (_) {code = '';}
  }
  return ({HK:'香港',MO:'澳门',SG:'新加坡'})[code] || '城市未知';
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
function lookupCity(ip) {
  return new Promise(resolve=>{
    try {
      $httpClient.get({url:'https://ipwho.is/'+ip+'?lang=zh-CN&fields=success,country_code,country,city',
        timeout:2,'auto-redirect':false},(err,res,body)=>{
        if(res && +res.status===429) limited=true;
        try {
          if(!err && res && +res.status===200) {
            const d=JSON.parse(body);
            if(d.success===true && chineseCity(d.city)) cityByIP.set(ip,locationOf(ip,d));
          }
        } catch (_) {}
        resolve();
      });
    } catch (_) {resolve();}
  });
}
let limited=false;
async function completeCities(){
  if(!onlineCities || finished) return;
  const pending=new Set();
  function collect(ip,place){
    if(!publicAddress(ip))return;
    if(!place || place.endsWith('未知'))pending.add(ip);
    else cityByIP.set(ip,place);
  }
  for(const r of rows){
    collect(r.ip,r.place);
    const [ip,place]=clean(r.entry).split(' · ');
    collect(ip,place);
  }
  const ips=[...pending].filter(ip=>!cityByIP.has(ip));
  const deadline=Date.now()+3200;
  let i=0;
  async function query(){
    while(!finished && !limited && i<ips.length && Date.now()<deadline)await lookupCity(ips[i++]);
  }
  await bounded(Promise.all(Array.from({length:Math.min(4,ips.length)},query)),3500,null);
}
// AS owner is a network attribution, not necessarily a retail ISP.
function network(ip,data={}){
  const asnOf=v=>{
    const m=/^(?:AS)?([1-9]\d{0,9})$/i.exec(String(v||'').trim());
    return m&&Number(m[1])<=4294967295?'AS'+m[1]:'';
  };
  const remote=asnOf(data.asn);
  let org=clean(data.asOrganization),local='';
  if(!org||!remote){
    try{local=asnOf($utils.ipasn(ip));}catch(_){}
    if(!org&&(!remote||!local||local===remote)){
      try{org=clean($utils.ipaso(ip));}catch(_){}
    }
  }
  const asn=remote||(!org||!data.asOrganization?local:'');
  return '运营商 '+([org,asn].filter(Boolean).join(' ')||'未知');
}
const descriptions = new Map();
function describe(ip) {
  if (!descriptions.has(ip)) descriptions.set(ip, [ip, locationOf(ip), network(ip)].join(' · '));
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
  if(closed||finished||!name||seen.has(name)||seen.size>=10)return '';
  seen.add(name);
  let p=known.get(name);
  if(!p){
    if(!detailCache.has(name))detailCache.set(name,local('/v1/policies/detail?policy_name='+encodeURIComponent(name)).then(d=>{
      const a=typeof d.policy==='object'&&d.policy?d.policy:d;
      let line=clean(a.line||a.descriptor||a['policy-descriptor']);
      if(line.startsWith(name+' ')||line.startsWith(name+'='))line=line.slice(line.indexOf('=')+1).trim();
      return fromLine(line)||{host:clean(a.server||a.serverAddress||a.host||a.hostname),via:clean(a['underlying-proxy']||a.underlyingProxy)};
    }));
    p=await detailCache.get(name);
  }
  if(p.via&&p.via!=='DIRECT')return endpoint(p.via,seen);
  const host=literal(p.host)||clean(p.host).replace(/:\d+$/,'');
  if(!host||host==='masked')return '';
  return literal(host)||(/^[a-z0-9._-]+$/i.test(host)?host.toLowerCase().replace(/\.$/,''):'');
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

async function enrich() {
  const active = queue.filter(j => j.url && j.rows[0].target !== 'DIRECT');
  if (!active.length) return;
  const hosts = new Set(active.map(j => j.rows[0].host).filter(h => h && !literal(h)));
  const urls = new Set(active.map(j => j.url));
  const byURL = new Map();
  // Bound each source independently so a stalled DNS read cannot discard peers.
  const recent = bounded(local('/v1/requests/recent'), 1600, {});
  const cache = hosts.size ? bounded(local('/v1/dns'), 1600, {}) : {};
  const [history, dns] = await Promise.all([recent, cache]);
  const records = Array.isArray(history) ? history : history.requests;
  if (Array.isArray(records)) {
    for (const rec of records) {
      if (rec && urls.has(rec.url)) byURL.set(rec.url, rec);
    }
  }
  const candidates = hosts.size ? dnsIndex(dns, hosts) : new Map();
  for (const job of active) {
    const rec = byURL.get(job.url) || {};
    const peer = literal(rec.proxyServerAddress) || literal(rec.proxyAddress) || literal(rec.proxyRemoteAddress);
    const host = job.rows[0].host;
    let entry;
    if (peer) entry = describe(peer) + '（连接）';
    else if (host && !literal(host)) {
      const ips = candidates.get(host) || new Set();
      const match = literal(rec.remoteAddress);
      if (ips.has(match)) entry = describe(match) + '（连接）';
      else if (ips.size) {
        const sample = Array.from(ips).slice(0, 3).map(describe);
        entry = sample.join(' / ') + (ips.size > 3 ? ' 等' + ips.size + '个' : '') + '（DNS 候选）';
      } else entry = '域名无可用缓存';
    }
    if (entry) for (const row of job.rows) row.entry = entry;
  }
}
function parse(body){
  let d;
  try{d=JSON.parse(body);}catch(_){return {error:'非 JSON 响应'};}
  const ip=literal(d&&d.ip);
  if(!ip) return {error:'无有效 IP'};
  const n=d.fraudScore;
  const score=(typeof n==='number'||(typeof n==='string'&&/^\d+(\.\d+)?$/.test(n)))&&+n>=0&&+n<=100?+n:null;
  return {ip,score,place:locationOf(ip,d),
    kind:d.isResidential===true?'住宅':d.isResidential===false?'非住宅':'',
    origin:d.isBroadcast===true?'广播':d.isBroadcast===false?'原生':'',
    network:network(ip,d)};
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
    job.url = 'https://my.ippure.com/v1/info?gip=' + Date.now() + '-' + job.index;
    if (job.rows[0].target !== 'DIRECT') scheduleLookup(job);
    const result = await probe(job.policy, job.url);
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
    const host = await endpoint(job.rows[0].target);
    if (!host || closed || finished) return;
    const entry = literal(host) ? describe(host) + '（配置）' : '';
    for (const row of job.rows) Object.assign(row, {host, entry});
  }).catch(() => {});
}
async function main(){
  const localProfiles=bounded(readProxies(), 1000, null);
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
    const row={group,target};rows.push(row);
    if(seen.has(target)){row.error='循环引用';continue;}
    if(/^(REJECT(?:-.*)?|DROP)$/i.test(target)){row.error='拒绝策略';continue;}
    if(!includeDirect&&/^DIRECT$/i.test(target)){row.error='已跳过直连';continue;}
    // Share only known fixed selections. Identically named external nodes
    // may belong to separate subscriptions. Always probe through a group.
    const fixed=seen.size>0 && !all.has(target) && (target==="DIRECT" || !partial);
    const last=Array.from(seen).pop();
    const key=fixed?JSON.stringify(['select',target==='DIRECT'?'':last,target]):JSON.stringify(['group',group]);
    if(!jobs.has(key))jobs.set(key,{policy:group,rows:[],index:jobs.size});
    jobs.get(key).rows.push(row);
  }
  queue=Array.from(jobs.values());
  let offset=0;
  try{offset=Number($persistentStore.read(cursorKey))||0;}catch(_){}
  if(offset>0&&offset<queue.length)queue=queue.slice(offset).concat(queue.slice(0,offset));
  await Promise.all(Array.from({length:Math.min(parallel,queue.length)},worker));
  if(!finished){
    await bounded(Promise.all(available), 800, null);
    closed = true;
    await enrich().catch(()=>{});
    await completeCities().catch(()=>{});
    end();
  }
}
setTimeout(()=>end('本轮时间已到，刷新时优先检测未完成项。'),56000);
main().catch(()=>end('读取策略或处理结果失败，请重新刷新。'));
