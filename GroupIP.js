// GroupIP 2.22.6 | Surge iOS | No routing changes. Only GET requests.
// Set false to skip known direct routes. Dynamic groups may still use DIRECT.
const includeDirect = true;
const lookupParallel = 4;
const options=typeof $argument==='string'?$argument.split('&'):[];
function integerOption(name){
  const prefix=name+'=';
  const raw=options.find(x=>x.startsWith(prefix))?.slice(prefix.length);
  return /^\d+$/.test(raw)?Number(raw):0;
}
const requested=integerOption('parallel');
const groupParallel=Number.isInteger(requested)&&requested>0?Math.min(requested,16):8;
const cacheTTL = 6*60*60*1000;
const requestTimeout=8;
const scriptTimeout=60;
const refreshMinutes=integerOption('refresh');
const cronEnabled=Number.isSafeInteger(refreshMinutes*60000)&&refreshMinutes*60>scriptTimeout;
const panelIcon='checkmark.shield.fill';
const panelKey='GroupIP_lastPanel_v1',lockKey='GroupIP_running_v1';
const isCron=options.includes('mode=cron')||(typeof $cronexp==='string'&&!!$cronexp.trim());
const trigger=typeof $trigger==='string'?$trigger:'';
const isPanel=!isCron&&(trigger==='button'||trigger==='auto-interval'||
  (typeof $input!=='undefined'&&$input?.purpose==='panel'));
const started=Date.now();
const owner=started+'-'+Math.random();
function stored(key){
  try{return JSON.parse($persistentStore.read(key)||'null');}catch(_){return null;}
}
function save(key,value){
  try{return $persistentStore.write(JSON.stringify(value),key)!==false;}catch(_){return false;}
}
// Surge exposes plain text. Use sans-serif bold digits only in the two headers.
function headerDigits(text){
  return text.replace(/[0-9]/g,d=>String.fromCodePoint(0x1D7EC+Number(d)));
}
function summaryLine(value){
  return field('统计',headerDigits(value));
}
function cachedPanel(last){
  const panel=last?.panel;
  if(!panel?.title||typeof panel.content!=='string')
    return {title:'策略组入口与落地',content:'点按刷新 · 直连组也会访问 IPPure',icon:panelIcon,'icon-color':bands[4][3]};
  const content=panel.content.replace(/^(?:纯净度|统计):? +([^\n]*)/,(_,value)=>summaryLine(value));
  return {...panel,icon:panelIcon,'icon-color':panel['icon-color']||bands[4][3],title:headerDigits(panel.title),content};
}
function cronDue(last){
  const prior=last?.started??last?.time;
  if(!Number.isFinite(prior)||started<prior)return true;
  // Compare scheduled minutes to tolerate small differences in iOS wake-up time.
  return started-prior>scriptTimeout*1000 &&
    Math.floor(started/60000)-Math.floor(prior/60000)>=refreshMinutes;
}
let hasLock=false, watchdog;
function cancelTimer(timer){
  if(typeof clearTimeout==='function'&&timer!=null)clearTimeout(timer);
}
function finishPanel(panel,count){
  const owns=hasLock&&stored(lockKey)?.owner===owner;
  const usable=!isCron||rows.length>0;
  const written=usable&&(owns||!hasLock)&&save(panelKey,{started,time:Date.now(),panel});
  if(owns)save(lockKey,null);
  if(isCron){
    const status=!usable?'未读取到策略组，保留缓存':written?'已更新缓存':'未更新缓存';
    console.log('[GroupIP Cron] '+new Date().toISOString()+' '+status+' 出口 '+count+'/'+rows.length);
  }
}
function startRun(){
  if(isCron&&!cronEnabled)return $done();
  if(isPanel||isCron){
    const last=stored(panelKey);
    if(isPanel&&trigger==='auto-interval')return $done(cachedPanel(last));
    if(isCron&&!cronDue(last))return $done();
    const lock=stored(lockKey);
    if(lock?.until>started&&lock.until<=started+scriptTimeout*1000){
      if(isCron)return $done();
      return $done(cachedPanel(last));
    }
    hasLock=save(lockKey,{owner,until:started+scriptTimeout*1000});
    if(!hasLock&&isCron)return $done();
    if(hasLock&&stored(lockKey)?.owner!==owner){
      if(isCron)return $done();
      return $done(cachedPanel(last));
    }
  }
  watchdog=setTimeout(()=>end('本轮超时，刷新续测'),(scriptTimeout-4)*1000);
  main().catch(()=>end('读取策略或处理结果失败，请重新刷新。'));
}
const stopStarting = started + 27000; // reserve time for the last probes and enrichment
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
// Figure spaces follow digit width. Narrow spaces compensate for punctuation.
function quality(score, timedOut=false) {
  const level=bandOf(score);
  const mark=timedOut?'-':level===4?'?':String(Math.min(99,Math.floor(score)));
  const extra=mark==='-'?'\u2009':mark==='?'?'\u200a':'';
  return bands[level][1]+' '+mark.padEnd(2,'\u2007')+extra;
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
    lines.push(field('位置',position(address,location)),
      field('属性',shortDetail(attributes)),field('网络',organization(provider)));
  }
  return lines;
}
function isTimeout(r) {
  return !r.ip && (r.error==='超时'||(!r.error&&!r.deferred));
}
function renderRow(r) {
  const direct = r.target === 'DIRECT';
  const label = name => clean(clean(name).replace(/[\u{1F1E6}-\u{1F1FF}]+/gu,'')) || '未命名';
  const group=label(r.group), target=label(r.target);
  const route=group===target ? compact(group,30) : compact(group,12)+'·'+compact(target,17);
  const ip = direct ? '' : r.entryIP;
  const same=!!r.ip && !!ip && literal(ip)===r.ip;
  const kind=r.kind || (same && validTypes.has(entryTypes.get(ip)) && entryTypes.get(ip));
  const attributes = [kind||'类型未知',r.origin].filter(Boolean).join(' · ');
  const timedOut=isTimeout(r);
  const score=quality(r.score,timedOut);
  const lines = [score+' '+route+(r.queryScore?'·Q':'')];
  if(!same && (ip || direct)){
    if(ip) lines.push(...addressLines('入口',ip,entryCity(ip),entryLabel(ip),preferredProvider(ip)));
    else lines.push(...addressLines('入口','直连'));
    lines.push('');
  }
  if(r.ip) {
    lines.push(...addressLines(same?'直连':'落地',r.ip,cityByIP.get(r.ip)||r.place||'城市未知',attributes,preferredProvider(r.ip)));
  } else {
    lines.push(...addressLines('落地',timedOut?'超时':(r.error||'待下轮检测')));
  }
  return lines.join('\n');
}
function end(message) {
  if (finished) return;
  finished = true;
  cancelTimer(watchdog);
  let waiting=0,missing=0,pending;
  for(const row of queue){
    if(!row.url){row.deferred=true;waiting++;}
    else if(row.target!=='DIRECT'&&!row.entryIP)missing++;
    if(!row.ready&&!pending)pending=row;
  }
  const now = new Date();
  const counts = bands.map(() => 0);
  let count=0, timeouts=0;
  for (const r of rows) {
    if (r.ip) {
      count++;
      const level=bandOf(r.score);
      counts[level]++;
    }
    else if (isTimeout(r)) timeouts++;
  }
  const lines = [];
  const summary=bands.slice(0,4).map((b,i)=>counts[i] ? b[1]+' '+counts[i] : '').filter(Boolean);
  if (counts[4]) summary.push('⚪ ? '+counts[4]);
  if (timeouts) summary.push('⚪ - '+timeouts);
  if (summary.length) lines.push(summaryLine(summary.join(' ')));
  if (partial) lines.push('仅读到手选组');
  if (message) lines.push(message);
  if (waiting) lines.push('待测 '+waiting+' 条');
  if (rows.length) lines.push((lines.length?'\n':'')+rows.map(renderRow).join('\n\n'));
  if (queue.length) {
    try { $persistentStore.write(String(pending ? pending.index : 0), cursorKey); } catch (_) {}
  }
  if(missing) console.log('[GroupIP 2.22.6] 未匹配入口 '+missing);
  const highest = [3,2,1,0,4].find(i => counts[i]) ?? 4;
  const panel={
    title: headerDigits('出口 ' + count + '/' + rows.length + ' · 已评 ' + (count-counts[4]) + ' · ' + pad(now.getHours()) + ':' + pad(now.getMinutes())),
    content: lines.join('\n'), icon: panelIcon, 'icon-color': bands[highest][3]
  };
  if(isPanel||isCron)finishPanel(panel,count);
  if(isCron)$done();
  else $done(panel);
}
// External identifiers are only used to display the selected node name.
const byIdentifier=new Map(), external=new Set();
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
  'mountain view':'山景城','los angeles':'洛杉矶',la:'洛杉矶','san jose':'圣何塞','san francisco':'旧金山',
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
// Keep country and city separate until rendering, including cached lookups.
const countryNames={
  AC:'阿森松岛',AD:'安道尔',AE:'阿拉伯联合酋长国',AF:'阿富汗',AG:'安提瓜和巴布达',AI:'安圭拉',AL:'阿尔巴尼亚',AM:'亚美尼亚',
  AN:'库拉索',AO:'安哥拉',AQ:'南极洲',AR:'阿根廷',AS:'美属萨摩亚',AT:'奥地利',AU:'澳大利亚',AW:'阿鲁巴',
  AX:'奥兰群岛',AZ:'阿塞拜疆',BA:'波斯尼亚和黑塞哥维那',BB:'巴巴多斯',BD:'孟加拉国',BE:'比利时',BF:'布基纳法索',BG:'保加利亚',
  BH:'巴林',BI:'布隆迪',BJ:'贝宁',BL:'圣巴泰勒米',BM:'百慕大',BN:'文莱',BO:'玻利维亚',BQ:'荷属加勒比区',
  BR:'巴西',BS:'巴哈马',BT:'不丹',BU:'缅甸',BV:'布韦岛',BW:'博茨瓦纳',BY:'白俄罗斯',BZ:'伯利兹',
  CA:'加拿大',CC:'科科斯（基林）群岛',CD:'刚果（金）',CF:'中非共和国',CG:'刚果（布）',CH:'瑞士',CI:'科特迪瓦',CK:'库克群岛',
  CL:'智利',CM:'喀麦隆',CN:'中国',CO:'哥伦比亚',CP:'克利珀顿岛',CQ:'萨克岛',CR:'哥斯达黎加',CS:'塞尔维亚',
  CU:'古巴',CV:'佛得角',CW:'库拉索',CX:'圣诞岛',CY:'塞浦路斯',CZ:'捷克',DD:'德国',DE:'德国',
  DG:'迪戈加西亚岛',DJ:'吉布提',DK:'丹麦',DM:'多米尼克',DO:'多米尼加共和国',DY:'贝宁',DZ:'阿尔及利亚',EA:'休达及梅利利亚',
  EC:'厄瓜多尔',EE:'爱沙尼亚',EG:'埃及',EH:'西撒哈拉',ER:'厄立特里亚',ES:'西班牙',ET:'埃塞俄比亚',EU:'欧盟',
  EZ:'欧元区',FI:'芬兰',FJ:'斐济',FK:'福克兰群岛',FM:'密克罗尼西亚',FO:'法罗群岛',FR:'法国',FX:'法国',
  GA:'加蓬',GB:'英国',GD:'格林纳达',GE:'格鲁吉亚',GF:'法属圭亚那',GG:'根西岛',GH:'加纳',GI:'直布罗陀',
  GL:'格陵兰',GM:'冈比亚',GN:'几内亚',GP:'瓜德罗普',GQ:'赤道几内亚',GR:'希腊',GS:'南乔治亚和南桑威奇群岛',GT:'危地马拉',
  GU:'关岛',GW:'几内亚比绍',GY:'圭亚那',HK:'中国',HM:'赫德岛和麦克唐纳群岛',HN:'洪都拉斯',HR:'克罗地亚',HT:'海地',
  HU:'匈牙利',HV:'布基纳法索',IC:'加纳利群岛',ID:'印度尼西亚',IE:'爱尔兰',IL:'以色列',IM:'马恩岛',IN:'印度',
  IO:'英属印度洋领地',IQ:'伊拉克',IR:'伊朗',IS:'冰岛',IT:'意大利',JE:'泽西岛',JM:'牙买加',JO:'约旦',
  JP:'日本',KE:'肯尼亚',KG:'吉尔吉斯斯坦',KH:'柬埔寨',KI:'基里巴斯',KM:'科摩罗',KN:'圣基茨和尼维斯',KP:'朝鲜',
  KR:'韩国',KW:'科威特',KY:'开曼群岛',KZ:'哈萨克斯坦',LA:'老挝',LB:'黎巴嫩',LC:'圣卢西亚',LI:'列支敦士登',
  LK:'斯里兰卡',LR:'利比里亚',LS:'莱索托',LT:'立陶宛',LU:'卢森堡',LV:'拉脱维亚',LY:'利比亚',MA:'摩洛哥',
  MC:'摩纳哥',MD:'摩尔多瓦',ME:'黑山',MF:'法属圣马丁',MG:'马达加斯加',MH:'马绍尔群岛',MK:'北马其顿',ML:'马里',
  MM:'缅甸',MN:'蒙古',MO:'中国',MP:'北马里亚纳群岛',MQ:'马提尼克',MR:'毛里塔尼亚',MS:'蒙特塞拉特',MT:'马耳他',
  MU:'毛里求斯',MV:'马尔代夫',MW:'马拉维',MX:'墨西哥',MY:'马来西亚',MZ:'莫桑比克',NA:'纳米比亚',NC:'新喀里多尼亚',
  NE:'尼日尔',NF:'诺福克岛',NG:'尼日利亚',NH:'瓦努阿图',NI:'尼加拉瓜',NL:'荷兰',NO:'挪威',NP:'尼泊尔',
  NR:'瑙鲁',NU:'纽埃',NZ:'新西兰',OM:'阿曼',PA:'巴拿马',PE:'秘鲁',PF:'法属波利尼西亚',PG:'巴布亚新几内亚',
  PH:'菲律宾',PK:'巴基斯坦',PL:'波兰',PM:'圣皮埃尔和密克隆群岛',PN:'皮特凯恩群岛',PR:'波多黎各',PS:'巴勒斯坦领土',PT:'葡萄牙',
  PW:'帕劳',PY:'巴拉圭',QA:'卡塔尔',QO:'大洋洲边远群岛',RE:'留尼汪',RH:'津巴布韦',RO:'罗马尼亚',RS:'塞尔维亚',
  RU:'俄罗斯',RW:'卢旺达',SA:'沙特阿拉伯',SB:'所罗门群岛',SC:'塞舌尔',SD:'苏丹',SE:'瑞典',SG:'新加坡',
  SH:'圣赫勒拿',SI:'斯洛文尼亚',SJ:'斯瓦尔巴和扬马延',SK:'斯洛伐克',SL:'塞拉利昂',SM:'圣马力诺',SN:'塞内加尔',SO:'索马里',
  SR:'苏里南',SS:'南苏丹',ST:'圣多美和普林西比',SU:'俄罗斯',SV:'萨尔瓦多',SX:'荷属圣马丁',SY:'叙利亚',SZ:'斯威士兰',
  TA:'特里斯坦-达库尼亚群岛',TC:'特克斯和凯科斯群岛',TD:'乍得',TF:'法属南部领地',TG:'多哥',TH:'泰国',TJ:'塔吉克斯坦',TK:'托克劳',
  TL:'东帝汶',TM:'土库曼斯坦',TN:'突尼斯',TO:'汤加',TP:'东帝汶',TR:'土耳其',TT:'特立尼达和多巴哥',TV:'图瓦卢',
  TW:'中国',TZ:'坦桑尼亚',UA:'乌克兰',UG:'乌干达',UK:'英国',UM:'美国本土外小岛屿',UN:'联合国',US:'美国',
  UY:'乌拉圭',UZ:'乌兹别克斯坦',VA:'梵蒂冈',VC:'圣文森特和格林纳丁斯',VD:'越南',VE:'委内瑞拉',VG:'英属维尔京群岛',VI:'美属维尔京群岛',
  VN:'越南',VU:'瓦努阿图',WF:'瓦利斯和富图纳',WS:'萨摩亚',XA:'伪地区',XB:'伪双向语言地区',XK:'科索沃',YD:'也门',
  YE:'也门',YT:'马约特',YU:'塞尔维亚',ZA:'南非',ZM:'赞比亚',ZR:'刚果（金）',ZW:'津巴布韦'
};
const countryByIP=new Map();
function countryCode(data){
  const code=clean(data?.country_code||data?.countryCode||data?.country).toUpperCase();
  return own(countryNames,code)?code:'';
}
// Keep local fallbacks separate so later provider data can take precedence.
const geoFallback=new Map();
function regionOf(ip){
  if(countryByIP.has(ip))return countryByIP.get(ip);
  if(!geoFallback.has(ip)){
    let code='';
    try{code=countryCode({country:$utils.geoip(ip)});}catch(_){}
    geoFallback.set(ip,code);
  }
  return geoFallback.get(ip);
}
function position(ip,city){
  const country=countryNames[regionOf(ip)];
  if(!city||city.endsWith('未知'))return country||'位置未知';
  return country&&country!==city?country+'·'+city:city;
}
function locationOf(ip,data={}) {
  const region=countryCode(data);
  if(region&&!countryByIP.has(ip))countryByIP.set(ip,region);
  const city=chineseCity(data.city);
  if(city) return city;
  const code=regionOf(ip);
  return ({HK:'香港',MO:'澳门',SG:'新加坡'})[code.toUpperCase()] || '城市未知';
}
const publicChecks=new Map();
function publicAddress(ip){
  if(!ip)return false;
  if(!publicChecks.has(ip))publicChecks.set(ip,isPublicLiteral(ip));
  return publicChecks.get(ip);
}
function isPublicLiteral(ip) {
  if (literal(ip)!==ip) return false;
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
const typeCacheKey = 'GroupIP_entry_types_v2';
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
// Leave a full request window for each started lookup.
function getJSON(url,policy){
  return bounded(new Promise(resolve=>{
    const options={url,timeout:requestTimeout,'auto-redirect':false,'auto-cookie':false};
    if(policy)Object.assign(options,{policy,headers:{Accept:'application/json','Cache-Control':'no-cache'}});
    $httpClient.get(options,(err,res,body)=>{
      if(err||!res){
        const message=[err,err?.message,err?.code,err?.localizedDescription].join(' ');
        const timeout=/timed?[\s_-]*out|超时|逾時|逾时|-1001\b/i.test(message);
        return resolve({error:timeout?'超时':'连接失败'});
      }
      let data;
      try{data=JSON.parse(body);}catch(_){}
      resolve({status:+res.status,headers:res.headers||{},data});
    });
  }).catch(()=>null),requestTimeout*1000+100,{error:'超时'});
}
// Retry-After can be a delay in seconds or an HTTP date.
function retryDelay(headers={},now=Date.now()){
  const raw=headers['Retry-After']??headers['retry-after'];
  const ms=/^\d+$/.test(raw)?Number(raw)*1000:Date.parse(raw)-now;
  return Number.isFinite(ms)&&ms>=0?Math.min(3600000,Math.max(10000,ms)):60000;
}
// Accept the previous array-only provider cache. Each service has its own cooldown.
function readCache(key,now){
  const raw=stored(key);
  const saved=Array.isArray(raw)?{items:raw}:raw||{};
  const items=new Map();
  for(const pair of Array.isArray(saved.items)?saved.items:[]){
    if(!Array.isArray(pair))continue;
    const [ip,item]=pair;
    if(item?.until>now&&item.until<=now+cacheTTL&&typeof ip==='string')items.set(ip,item);
  }
  let dirty=false, pause=Math.min(now+3600000,Number(saved.pause)||0);
  return {
    saved,
    get:ip=>publicAddress(ip)?items.get(ip):undefined,
    put(ip,item){items.delete(ip);items.set(ip,item);dirty=true;},
    paused:()=>Date.now()<pause,
    defer(reply){
      const time=Date.now();
      pause=Math.max(pause,time+retryDelay(reply.headers,time));
      dirty=true;
    },
    save(meta={},force=false){
      if(dirty||force)save(key,{...meta,pause,items:[...items].slice(-256)});
    }
  };
}
async function completeEntryTypes(){
  if(!entryEnabled || finished) return;
  const unique=new Set();
  for(const row of rows){
    const entry=row.entryIP;
    if(row.target!=='DIRECT'&&publicAddress(entry)&&(entry!==row.ip||needsKind(row)))unique.add(entry);
    if(v6Supplement&&ipv6Public(row.ip)&&needsKind(row))unique.add(row.ip);
  }
  for(const ip of entryTypes.keys())unique.delete(ip);
  if(!unique.size)return;
  const now=Date.now();
  const cache=readCache(typeCacheKey,now), {saved}=cache;
  const calls=Array.isArray(saved.calls)?saved.calls.filter(t=>Number.isFinite(t)&&t>now-60000&&t<=now):[];
  const previousCalls=calls.length;
  await pool([...unique],async ip=>{
    const labelInCache=cache.get(ip)?.label;
    if(validTypes.has(labelInCache))return entryTypes.set(ip,labelInCache);
    if(Date.now()>=started+47000)return;
    if(cache.paused()||calls.length>=20)return entryTypes.set(ip,'限流，稍后重试');
    calls.push(Date.now());
    const reply=await getJSON('https://ipaddress.you/api/reputation/'+ip);
    if(finished)return;
    const d=reply?.data;
    if(reply?.status===429||d?.ip==='API Rate Limited'||d?.type==='API Rate Limited'){
      cache.defer(reply);
      return entryTypes.set(ip,'限流，稍后重试');
    }
    const label=reply?.status===200?classifyEntry(ip,d):'';
    if(label)cache.put(ip,{label,until:now+cacheTTL});
    entryTypes.set(ip,label||'查询未确认');
  });
  cache.save({calls},calls.length!==previousCalls);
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
  const city=locationOf(ip,d);
  if(!cityByIP.has(ip)&&city!=='城市未知')cityByIP.set(ip,city);
  if(lookupISP&&d.connection) rememberProvider(ip,d.connection);
}
async function completeCities(){
  if(!onlineCities || finished) return;
  const pending=new Set(), now=Date.now();
  function collect(ip,place){
    if(!publicAddress(ip))return;
    if(!cityByIP.has(ip) && place && !place.endsWith('未知'))cityByIP.set(ip,place);
    pending.add(ip);
  }
  for(const r of rows){
    collect(r.ip,r.place);
    if(r.entryIP)collect(r.entryIP,entryCity(r.entryIP));
  }
  // Avoid parsing the fallback cache when IPPure or IPQuery supplied all fields.
  const incomplete=ip=>!cityByIP.has(ip)||!countryByIP.has(ip)||(lookupISP&&!providers.has(ip));
  const candidates=[...pending].filter(incomplete);
  if(!candidates.length)return;
  const cache=readCache(providerKey,now);
  const ips=candidates.filter(ip=>{
    applyLookup(ip,cache.get(ip));
    return !cityByIP.has(ip)||!regionOf(ip)||(lookupISP&&!providers.has(ip));
  });
  if(!ips.length||cache.paused())return;
  await pool(ips,async ip=>{
    if(cache.paused()||Date.now()>=started+47000)return;
    const reply=await getJSON('https://ipwho.is/'+ip+'?lang=zh-CN&fields=ip,success,country_code,city,connection');
    if(reply?.status===429)return cache.defer(reply);
    const d=reply?.data;
    if(finished||reply?.status!==200||d?.success!==true||(d.ip&&literal(d.ip)!==ip))return;
    const record={success:true,ip,country_code:countryCode(d),city:chineseCity(d.city)||cityByIP.get(ip),until:now+cacheTTL,
      connection:{isp:lookupISP?(providerName(d.connection?.isp)||providerName(d.isp)||providers.get(ip)):undefined}};
    if(record.country_code||record.city||record.connection.isp){
      cache.put(ip,record);
      applyLookup(ip,record);
    }
  });
  cache.save();
}
// Only use explicit provider classifications. A negative hosting flag is not
// sufficient evidence for residential access.
const v6Supplement = options.includes('v6=1');
const v6Key='GroupIP_ipv6_v2';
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
async function queryIPv6(){
  if(!v6Supplement||finished||(!entryEnabled&&!lookupISP))return;
  const ips=new Set(),scores=new Map(),needScore=new Set();
  for(const r of rows){
    if(ipv6Public(r.ip)){
      ips.add(r.ip);
      if(r.score==null)needScore.add(r.ip);
    }
    if(r.target!=='DIRECT'&&ipv6Public(r.entryIP))ips.add(r.entryIP);
  }
  if(!ips.size)return;
  const now=Date.now();
  const cache=readCache(v6Key,now);
  function use(ip,item){
    if(lookupISP&&item.isp)providers.set(ip,item.isp);
    if(entryEnabled&&validTypes.has(item.kind))entryTypes.set(ip,item.kind);
    const code=countryCode(item);
    if(code)countryByIP.set(ip,code);
    if(item.city)cityByIP.set(ip,item.city);
    const score=validScore(item.score);
    if(score!=null&&item.refresh>now)scores.set(ip,score);
  }
  await pool([...ips],async ip=>{
    const prior=cache.get(ip);
    if(prior){
      use(ip,prior);
      // A fresh IPPure score needs no 15-minute IPQuery refresh.
      const complete=prior.city&&prior.country_code&&(!lookupISP||prior.isp)&&
        (!entryEnabled||validTypes.has(prior.kind));
      if(prior.refresh>now||(complete&&!needScore.has(ip)))return;
    }
    if(cache.paused()||Date.now()>=started+38000)return;
    const reply=await getJSON('https://api.ipquery.io/'+ip+'?format=json');
    if(reply?.status===429)return cache.defer(reply);
    const d=reply?.data;
    if(finished||reply?.status!==200||literal(d?.ip)!==ip)return;
    const item={
      isp:lookupISP?providerName(d.isp?.isp||d.isp):'',
      kind:entryEnabled?riskKind(d.risk||{}):'',
      country_code:countryCode(d.location),city:chineseCity(d.location?.city),
      score:validScore(d.risk?.risk_score),
      refresh:now+900000,until:now+cacheTTL
    };
    cache.put(ip,item);
    use(ip,item);
  });
  for(const r of rows){
    if(!ipv6Public(r.ip))continue;
    if(r.score==null&&scores.has(r.ip)){r.score=scores.get(r.ip);r.queryScore=true;}
    if(entryEnabled&&entryTypes.has(r.ip))r.kind=entryTypes.get(r.ip);
  }
  cache.save();
}

function entryCity(ip) {
  if(!cityByIP.has(ip)) {
    const city=locationOf(ip);
    if(city && !city.endsWith('未知'))cityByIP.set(ip,city);
    return city;
  }
  return cityByIP.get(ip);
}
// Drop pending timers as soon as a request settles, even on rejection.
async function bounded(task,ms,fallback){
  let timer;
  try{
    const limit=new Promise(resolve=>{timer=setTimeout(()=>resolve(fallback),ms);});
    return await Promise.race([task,limit]);
  }catch(_){return fallback;}
  finally{cancelTimer(timer);}
}

async function pool(items,run,deadline=Infinity) {
  let i=0;
  await Promise.all(Array.from({length:Math.min(lookupParallel,items.length)},async()=>{
    while(!finished && i<items.length && Date.now()<deadline) await run(items[i++]);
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
  await lastScan;
  if(active.some(row=>{
    const rec=byURL.get(row.url);
    return row.dynamic||!rec||(!rec.remoteAddress&&!directRecord(rec));
  }))capture(await bounded(local('/v1/requests/recent'),1200,{}),urls);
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
function validScore(n){
  return (typeof n==='number'||(typeof n==='string'&&/^\d+(\.\d+)?$/.test(n)))&&+n>=0&&+n<=100?+n:null;
}
function parse(body){
  let d=body;
  if(typeof body==='string')try{d=JSON.parse(body);}catch(_){return {error:'非 JSON 响应'};}
  const ip=literal(d&&d.ip);
  if(!ip) return {error:'无有效 IP'};
  const isp=providerName(d.isp?.isp || d.isp)||providerName(d.connection?.isp);
  if(isp) rememberProvider(ip,{isp});
  const score=validScore(d.fraudScore);
  return {ip,score,place:locationOf(ip,d),
    kind:truth(d.isResidential)===true?'住宅':truth(d.isHosting)||truth(d.isDatacenter)||truth(d.isDataCenter)?'机房':truth(d.isResidential)===false?'非住宅（机房等）':'',
    origin:truth(d.isBroadcast)===true?'广播':truth(d.isBroadcast)===false?'原生':''};
}
async function probe(policy,url){
  const reply=await getJSON(url,policy);
  if(!reply||reply.error)return {error:reply?.error||'连接失败'};
  const {status,data}=reply;
  if([408,504,522,524].includes(status))return {error:'超时'};
  if(status!==200)return {error:status===429?'IPPure 限流':'HTTP '+status};
  return data?parse(data):{error:'非 JSON 响应'};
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
  if(!missing.length)return decisions;
  const result=Object.assign(Object.create(null),decisions);
  const deadline=Date.now()+1200;
  await pool(missing,async g=>{
    const remaining=deadline-Date.now();
    if(remaining<=0)return;
    const path='/v1/policy_groups/select?group_name='+encodeURIComponent(g);
    const data=await bounded(local(path),Math.min(450,remaining),{});
    const selected=clean(data.policy);
    if(selected&&selected!==g)result[g]=selected;
  },deadline);
  return result;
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
  await Promise.all(Array.from({length:Math.min(groupParallel,queue.length)},worker));
  if(!finished){
    closed = true;
    await enrich().catch(()=>{});
    await queryIPv6().catch(()=>{});
    await Promise.all([completeCities().catch(()=>{}),completeEntryTypes().catch(()=>{})]);
    if(v6Supplement && entryEnabled)for(const r of rows){
      if(!ipv6Public(r.ip)||!needsKind(r))continue;
      const kind=entryTypes.get(r.ip);
      if(kind && validTypes.has(kind) &&
        !(r.kind && kind.startsWith('住宅')))r.kind=kind;
    }
    end();
  }
}
// Panel entry point
startRun();
