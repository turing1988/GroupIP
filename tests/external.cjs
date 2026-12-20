const vm=require('vm'),fs=require('fs'),assert=require('assert');
const src=fs.readFileSync('GroupIP.js','utf8');
async function run(opt,legacy=false) {
 const calls=[],log=[],recent=[],api=[];
 let panel;
 const decisions={A:'N',B:'N',C:'A',D:'P-1',E:'J',F:'N',G:'X',H:'H1',I:'alias',K:'J'};
 const groups=Object.keys(decisions).concat('Auto','NoDecision');
 const data={'policy-groups':groups,'external-policies':[
 ...['A','B'].map(group=>({group,name:'N',identifier:'POLICY::'+group})),
 {group:'D',name:'P-1',identifier:'POLICY::D'},
 {group:'E',name:'J',identifier:'POLICY::E'},
 {group:'G',name:'X',identifier:'POLICY::G'},
 {group:'H',name:'H1',identifier:'POLICY::H'},
 {group:'I',name:'alias',identifier:'POLICY::I'}
 ]};
 const content=['A = select, policy-path=https://sub.test/A','B = select, policy-path=https://sub.test/B','D = select, policy-path="https://sub.test/S?token=SECRET", external-policy-name-prefix="P-"','E = select, policy-path=https://sub.test/S?token=SECRET','G = select, policy-path=http://sub.test/insecure','H = select, policy-path=https://sub.test/redirect','I = select, policy-path=https://sub.test/I','K = select, include-other-group="E"','Auto = url-test, include-other-group="A,B"'];
 vm.runInNewContext(src,{$argument:opt,$surge:{selectGroupDetails:()=>({decisions})},setTimeout:()=>{},console:{log:l=>log.push(l)},
 $httpAPI:(m,p,b,cb)=>{
  api.push(p);
  if(p.includes('include_external'))return cb(legacy?{}:data);
  if(p==='/v1/policies')return cb({'policy-groups':groups});
  if(p.endsWith('Proxy%20Group'))return cb({content});
  if(p.endsWith('recent'))return cb({requests:recent});
  if(p.endsWith('POLICY%3A%3AA'))return cb({server:'192.0.2.1'});
  if(p.endsWith('POLICY%3A%3AB'))return cb({server:'192.0.2.2'});
  if(p.endsWith('POLICY%3A%3AI'))return cb({server:'dns.sample.net'});
  cb({});
 },
 $httpClient:{get:(o,cb)=>{
   calls.push(o);
   if(o.policy){
     if(o.policy==='Auto')recent.push({url:o.url,finalPolicy:'N',remoteAddress:'192.0.2.89'});
     if(o.policy==='B')recent.push({url:o.url,proxyAddress:'192.0.2.42:443'});
     return cb(null,{status:200},'{"ip":"203.0.113.1","city":"Tokyo","fraudScore":4}');
   }
   if(o.url.includes('/redirect'))return cb(null,{status:302},'H1 = ss, 192.0.2.88, 90');
   if(o.url.startsWith('https://dns.google'))return cb(null,{status:200},'{"Status":0,"Answer":[{"type":1,"data":"8.8.4.4"}]}');
   if(o.url.startsWith('https://ipwho.is'))return cb('offline');
   cb(null,{status:200},'[Proxy]\n1 = ss, 192.0.2.5, 443, password=SECRET\nJ = trojan, 192.0.2.6, 443\n[Rule]\nJ = ss, 192.0.2.88, 443');
 }},$done:r=>panel=r.content});
 await new Promise(setImmediate);
 assert(panel);
 assert(!/SECRET|sub.test|dns.sample|POLICY::|192\.0\.2\.88/.test(panel+log.join('')));
 assert(!calls.some(o=>o.url.startsWith('http:')));
 if(legacy) assert(panel.includes('192.0.2.89 [推]'));
 if(!legacy) {
   assert(!panel.includes('192.0.2.89'));
   assert(panel.includes('A→N\n入口: 192.0.2.1 [配]'));
   assert(panel.includes('B→N\n入口: 192.0.2.42\n'));
   assert(panel.includes('Auto→N\n入口: 192.0.2.1 [配]'));
   assert(panel.includes('外部节点重名'));
 }
 if(opt.includes('subscription=1')){
   assert(panel.includes('D→P-1\n入口: 192.0.2.5 [配]'));
   assert(panel.includes('K→J\n入口: 192.0.2.6 [配]'));
   assert.equal(calls.filter(o=>o.url.includes('token=')).length,1);
 }else assert(!calls.some(o=>o.url.includes('sub.test')));
 if(opt.includes('dns=1')) assert(panel.includes('8.8.4.4 [候选]'));
 else assert(!calls.some(o=>o.url.includes('dns.google')));
 assert(calls.filter(o=>o.url.includes('sub.test')).every(o=>o['auto-redirect']===false&&o['auto-cookie']===false));
 console.log(opt,legacy,log);
}
(async()=>{await run('subscription=1&dns=0');await run('subscription=1&dns=1');await run('');await run('subscription=1',true)})()

// Panel layout and attribution when entry and exit differ.
{
 const context={};
 vm.runInNewContext(src.split('setTimeout(()=>end(')[0],context);
 const row={group:'USA',target:'LA',score:6,ip:'192.0.2.1',kind:'住宅',origin:'原生',entry:'192.0.2.2 · 深圳 · 运营商 A（连接）'};
 const lines=context.renderRow(row).split('\n');
 assert.equal(lines[0],'🟢 6 USA→LA');
 assert.equal(lines.length,10); assert.equal(lines[5],'');
 assert.deepEqual(lines.slice(1).filter(Boolean).map(line=>line.split(': ')[0]),
   ['入口','位置','属性','ISP','落地','位置','属性','ISP']);
 assert.equal(lines[3],'属性: 非公网');
 assert.equal(lines[8],'属性: 住宅·原生');
 assert.equal(context.renderRow({...row,ip:'192.0.2.2'}).split('\n')[3],lines[3]);
 assert.equal(context.quality(null),'⚪ 未评分');
 assert.equal(context.quality(0),'🟢 0');
 assert.equal(context.quality(100),'🔴 100');
}

// Mock the two independent entry providers. No network or real subscription.
async function entryTests() {
 const saved=new Map(), calls=[];
 let mode='hosting';
 const ctx={setTimeout:()=>{},$persistentStore:{read:k=>saved.get(k),write:(v,k)=>saved.set(k,v)},
 $httpClient:{get:(opt,cb)=>{
   const url=opt.url,primary=url.includes('cotoax');
   const ip=decodeURIComponent(primary?url.split('ip=')[1]:url.split('/').pop());
   calls.push(url);
   assert.equal(opt['auto-redirect'],false);
   if(mode==='fail')return cb('timeout');
   if(mode==='rate')return cb(null,{status:429,headers:{'Retry-After':'60'}},'');
   if(mode==='fallback'&&primary)return cb(null,{status:200},'{"ip":"API Rate Limited"}');
   cb(null,{status:200},JSON.stringify(mode==='fallback'?{ip,connection_type:'residential'}:{ip,type:'Hosting'}));
 }}};
 const base=src.split('setTimeout(()=>end(')[0];
 const scan=async (addresses,opt='entry=1')=>{
   const c={...ctx,$argument:opt};
   vm.runInNewContext(base,c);
   c.input=addresses.map(ip=>({group:'G',target:'N',ip:'8.8.8.8',kind:'住宅',entry:ip+' · 深圳 · 运营商 A（连接）'}));
   await vm.runInNewContext('rows=input;completeEntryTypes()',c);
   return c.input.map(row=>c.renderRow(row).split('\n')[3]);
 };
 assert.deepEqual(await scan(['8.8.8.8','8.8.8.8']),['属性: 机房','属性: 机房']);
 assert.equal(calls.length,1);
 assert.deepEqual(await scan(['8.8.8.8']),['属性: 机房']);
 assert.equal(calls.length,1);
 assert.deepEqual(await scan(['1.1.1.1'],'entry=0'),['属性: 已关闭']);
 await scan(['10.0.0.1','127.0.0.1','192.168.1.1','198.18.1.2','::1','fc00::1','2001:db8::1']);
 assert.equal(calls.length,1);
 mode='fallback';
 assert.deepEqual(await scan(['1.1.1.1']),['属性: 住宅']);
 assert.equal(calls.length,3);
 mode='fail';
 assert.deepEqual(await scan(['9.9.9.9']),['属性: 未确认']);
 mode='rate';saved.clear();
 await scan(['8.8.4.4']);
 assert.deepEqual(await scan(['8.8.4.4']),['属性: 限流']);
 saved.clear();calls.length=0;mode='hosting';
 await scan(Array.from({length:12},(_,i)=>'8.8.8.'+(i+1)));
 assert.equal(calls.filter(x=>x.includes('cotoax')).length,5);
 assert.equal(calls.length,12);
 const c={};vm.runInNewContext(base,c);
 assert.equal(c.classifyEntry('1.1.1.1',{ip:'8.8.8.8',type:'Residential'}),'');
 assert.equal(c.classifyEntry('2606:4700:4700::1111',{ip:'2606:4700:4700:0:0:0:0:1111',type:'Residential Proxy'}),'住宅 · 代理');
 console.log('Entry checks passed');
}
entryTests().catch(e=>{console.error(e);process.exitCode=1});
{
 const c={};vm.runInNewContext(src.split('setTimeout(()=>end(')[0],c);
 const group='非常长的自动选择策略组香港01',target='洛杉矶美国高速解锁节点专用线路07',ip='2606:4700:4700:abcd:1234:5678:9abc:ffff';
 const row={group,target,ip,score:0,network:'运营商 Example International Telecommunication Network, Inc. AS64500'};
 const panel=c.renderRow(row);
 assert(panel.startsWith('🟢 0 '));
 assert(panel.includes('…')&&panel.includes('07')&&panel.includes(ip));
 assert(!panel.includes('AS64500')&&!panel.includes('Inc.'));
 assert.equal(c.organization('运营商 AS64500'),'AS64500');
 assert.equal(c.organization('运营商 Example, Co., Ltd. AS64500'),'Example');
 assert.equal(c.organization('运营商 中国电信股份有限公司 AS4134'),'中国电信');
 console.log(panel);
}

// A known city must not prevent an ISP lookup. Keep entry and exit separate.
async function providerTests(){
 const cache=new Map(), calls=[];
 async function run(mode,fail=false){
  const c={$argument:mode,setTimeout:()=>{},$persistentStore:{read:k=>cache.get(k),write:(v,k)=>cache.set(k,v)},
   $httpClient:{get:(o,cb)=>{
     const ip=o.url.split('/')[3].split('?')[0];
     calls.push(ip);
     if(fail)return cb(null,{status:429},'');
     cb(null,{status:200},JSON.stringify({success:true,ip,city:'伦敦',
       connection:{isp:ip==='1.1.1.1'?'Access ISP':'Transit ISP',org:'Parent Company',asn:64501}}));
   }}};
  vm.runInNewContext(src.split('setTimeout(()=>end(')[0],c);
  c.row={group:'A',target:'A1',ip:'8.8.8.8',place:'东京',network:'运营商 Exit AS64512',
    entry:'1.1.1.1 · 香港 · 运营商 Entry AS64513（连接）'};
  await vm.runInNewContext('rows=[row,row];completeCities()',c);
  assert.equal(c.preferredProvider('x','运营商 AS123'),'未获取');
  assert.equal(c.preferredProvider('y','运营商 Parent AS123'),'未获取');
  c.rememberProvider('z',{isp:'N/A',org:'Owner',asn:123});
  assert.equal(c.preferredProvider('z','运营商 AS123'),'未获取');
  const panel=c.renderRow(c.row);
  assert(!/ASN|AS645|Parent Company|Entry|Exit/.test(panel));
  return panel;
 }
 assert((await run('isp=0')).includes('ISP: 未获取'));
 assert.equal(calls.length,0);
 const panel=await run('isp=1');
 assert(panel.includes('ISP: Access ISP\n\n落地: 8.8.8.8\n位置: 东京'));
 assert(panel.endsWith('ISP: Transit ISP'));
 assert.equal(await run('isp=1'),panel);
 assert.equal(calls.length,2);
 cache.clear();
 assert((await run('isp=1',true)).endsWith('ISP: 未获取'));
 console.log('ISP checks passed');
}
providerTests().catch(e=>{console.error(e);process.exitCode=1});

async function captureTests(){
 const urls={}, log=[];
 let result;
 const decisions={Live:'A',Recent:'B',DirectAuto:'C',Fake:'D',Other:'E'};
 const ctx={setTimeout:()=>{},console:{log:l=>log.push(l)},$argument:'entry=0&subscription=0&isp=0',
  $surge:{selectGroupDetails:()=>({decisions})},
  $httpAPI:(m,path,b,cb)=>{
    if(path.includes('/policies?'))return cb({'policy-groups':Object.keys(decisions)});
    if(path.endsWith('/active'))return cb({requests:[
      {URL:urls.Live+'0',remoteAddress:'192.0.2.99'},
      {URL:urls.Live,remoteAddress:'192.0.2.20:443 (TCP)'},
      {URL:urls.DirectAuto,finalPolicy:'DIRECT',remoteAddress:'192.0.2.99'}]});
    if(path.endsWith('/recent'))return cb({requests:[
      {URL:urls.Recent+'&x=1',remoteAddress:'[2001:db8::22]:443 (IPv6)'},
      {URL:urls.Fake,remoteAddress:'198.18.0.8'},
      {url:urls.Other,proxyAddress:'192.0.2.30',remoteAddress:'192.0.2.99'}]});
    cb({});
  },
  $httpClient:{get:(o,cb)=>{urls[o.policy]=o.url;setImmediate(()=>cb(null,{status:200},'{"ip":"203.0.113.1","isp":"ExitNet"}'));}},
  $done:r=>{result=r.content}
 };
 vm.runInNewContext(src,ctx);
 for(let i=0;i<6&&!result;i++)await new Promise(setImmediate);
 assert(result.includes('Live→A\n入口: 192.0.2.20 [推]'));
 assert(result.includes('Recent→B\n入口: 2001:db8::22 [推]'));
 assert(result.includes('DirectAuto→DIRECT\n入口: 直连'));
 assert(result.includes('Other→E\n入口: 192.0.2.30\n'));
 assert(!/192\.0\.2\.99|198\.18\.0\.8|gip=/.test(result+log.join('')));
 console.log('Live and recent checks passed');
}
captureTests().catch(e=>{console.error(e);process.exitCode=1});
