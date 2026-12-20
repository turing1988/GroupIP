const vm=require('vm'),fs=require('fs'),assert=require('assert');
const src=fs.readFileSync('GroupIP.js','utf8');
// Panel layout and attribution when entry and exit differ.
{
 const context={};
 vm.runInNewContext(src.split('// Panel entry point')[0],context);
 context.parse('{"ip":"192.0.2.1","countryCode":"US"}');
 assert.equal(context.position('192.0.2.1','圣克拉拉'),'美国·圣克拉拉');
 assert.equal(context.position('192.0.2.1','城市未知'),'美国');
 assert.equal(context.position('192.0.2.2','深圳'),'深圳');
 context.parse('{"ip":"192.0.2.3","countryCode":"SG"}');
 assert.equal(context.position('192.0.2.3','新加坡'),'新加坡');
 assert.equal(context.cachedPanel({panel:{title:'G',content:'纯净度 🟢 2'}}).content,'统计: 🟢 𝟮');
 for(const label of ['纯净度 ','统计 ','统计: ']){
   const panel=context.cachedPanel({panel:{title:'出口 3/12',content:label+'🟢 12 ⚪ ? 1\n\n🟢 6 USA·LA'}});
   assert.equal(panel.title,'出口 𝟯/𝟭𝟮');
   assert.equal(panel.content,'统计: 🟢 𝟭𝟮 ⚪ ? 𝟭\n\n🟢 6 USA·LA');
   assert.deepEqual(context.cachedPanel({panel}),panel);
 }
 const row={group:'USA',target:'LA',score:6,ip:'192.0.2.1',kind:'住宅',origin:'原生',entryIP:'192.0.2.2'};
 const lines=context.renderRow(row).split('\n');
 assert.equal(lines[0],'🟢 6\u2007 USA·LA');
 assert.equal(lines.length,10); assert.equal(lines[5],'');
 assert.deepEqual(lines.slice(1).filter(Boolean).map(line=>line.split(': ')[0]),
   ['入口','位置','属性','网络','落地','位置','属性','网络']);
 assert.equal(lines[3],'属性: 非公网');
 assert.equal(lines[8],'属性: 住宅·原生');
 for(const [ip,entryIP] of [['192.0.2.2','192.0.2.2'],['2001:db8::1','2001:0DB8:0:0:0:0:0:1']]){
   const merged=context.renderRow({...row,ip,entryIP}).split('\n');
   assert.equal(merged.length,5);
   assert.equal(merged[1],'直连: '+ip);
   assert.equal(merged[3],'属性: 住宅·原生');
 }
 assert(context.renderRow({...row,entryIP:''}).startsWith('🟢 6\u2007 USA·LA\n落地: 192.0.2.1\n'));
 assert.equal(context.quality(null),'⚪ ?\u2007\u200a');
 assert.equal(context.quality(0),'🟢 0\u2007');
 for(let n=0;n<=100;n++)assert.equal(context.quality(n).split(' ')[1].trim(),String(Math.min(n,99)));
 assert.equal(context.quality(19.99),'🟢 19');
 assert.equal(context.quality(100),'🔴 99');
}

{
 let output;
 const ctx={$done:r=>output=r, input:[0,19,20,39,40,69,70,100,null].map(score=>({group:'G',target:'N',ip:'192.0.2.1',score}))};
 ctx.input.push({group:'Failed',target:'N',error:'超时'});
 vm.runInNewContext(src.split('// Panel entry point')[0],ctx);
 vm.runInNewContext('rows=input;end()',ctx);
 assert(output.content.startsWith('统计: 🟢 𝟮 🟡 𝟮 🟠 𝟮 🔴 𝟮 ⚪ ? 𝟭 ⚪ - 𝟭\n\n'));
 assert(output.title.includes('出口 𝟵/𝟭𝟬 · 已评 𝟴'));
}
{
 let output;
 const ctx={$done:r=>output=r};
 vm.runInNewContext(src.split('// Panel entry point')[0],ctx);
 vm.runInNewContext("rows=[{group:'G',target:'N',error:'超时'}];end()",ctx);
 assert(output.content.startsWith('统计: ⚪ - 𝟭\n\n'));
}
// Mock the entry lookup. No network or real subscription.
async function entryTests() {
 const saved=new Map(), calls=[];
 let mode='hosting';
 const ctx={setTimeout:()=>{},$persistentStore:{read:k=>saved.get(k),write:(v,k)=>saved.set(k,v)},
 $httpClient:{get:(opt,cb)=>{
   const url=opt.url;
   const ip=decodeURIComponent(url.split('/').pop());
   calls.push(url);
   assert.equal(opt['auto-redirect'],false);
   if(mode==='fail')return cb('timeout');
   if(mode==='rate')return cb(null,{status:429,headers:{'Retry-After':'60'}},'');
   cb(null,{status:200},JSON.stringify(mode==='fallback'?{ip,connection_type:'residential'}:{ip,type:'Hosting'}));
 }}};
 const base=src.split('// Panel entry point')[0];
 const scan=async (addresses,opt='entry=1')=>{
   const c={...ctx,$argument:opt};
   vm.runInNewContext(base,c);
   c.input=addresses.map(ip=>({group:'G',target:'N',ip:'192.0.2.5',kind:'住宅',entryIP:ip}));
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
 assert.equal(calls.length,2);
 mode='fail';
 assert.deepEqual(await scan(['9.9.9.9']),['属性: 未确认']);
 mode='rate';saved.clear();
 await scan(['8.8.4.4']);
 assert.deepEqual(await scan(['8.8.4.4']),['属性: 限流']);
 saved.clear();calls.length=0;mode='hosting';
 await scan(Array.from({length:12},(_,i)=>'8.8.8.'+(i+1)));
 assert.equal(calls.length,12);
 const c={};vm.runInNewContext(base,c);
 assert.equal(c.classifyEntry('1.1.1.1',{ip:'8.8.8.8',type:'Residential'}),'');
 assert.equal(c.classifyEntry('2606:4700:4700::1111',{ip:'2606:4700:4700:0:0:0:0:1111',type:'Residential Proxy'}),'住宅 · 代理');
 console.log('Entry checks passed');
}
entryTests().catch(e=>{console.error(e);process.exitCode=1});
{
 const c={};vm.runInNewContext(src.split('// Panel entry point')[0],c);
 const group='非常长的自动选择策略组香港01',target='洛杉矶美国高速解锁节点专用线路07',ip='2606:4700:4700:abcd:1234:5678:9abc:ffff';
 const row={group,target,ip,score:0,network:'运营商 Example International Telecommunication Network, Inc. AS64500'};
 const panel=c.renderRow(row);
 assert(panel.startsWith('🟢 0\u2007 '));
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
  const c={$argument:mode,$utils:{geoip:ip=>ip==='1.1.1.1'?'HK':'JP'},setTimeout:()=>{},$persistentStore:{read:k=>cache.get(k),write:(v,k)=>cache.set(k,v)},
   $httpClient:{get:(o,cb)=>{
     const ip=o.url.split('/')[3].split('?')[0];
     calls.push(ip);
     if(fail)return cb(null,{status:429},'');
     cb(null,{status:200},JSON.stringify({success:true,ip,city:'伦敦',
       connection:{isp:ip==='1.1.1.1'?'Access ISP':'Transit ISP',org:'Parent Company',asn:64501}}));
   }}};
  vm.runInNewContext(src.split('// Panel entry point')[0],c);
  vm.runInNewContext("cityByIP.set('1.1.1.1','香港')",c);
  c.row={group:'A',target:'A1',ip:'8.8.8.8',place:'东京',network:'运营商 Exit AS64512',
    entryIP:'1.1.1.1'};
  await vm.runInNewContext('rows=[row,row];completeCities()',c);
  assert.equal(c.preferredProvider('x','运营商 AS123'),'未获取');
  assert.equal(c.preferredProvider('y','运营商 Parent AS123'),'未获取');
  c.rememberProvider('z',{isp:'N/A',org:'Owner',asn:123});
  assert.equal(c.preferredProvider('z','运营商 AS123'),'未获取');
  const panel=c.renderRow(c.row);
  assert(!/ASN|AS645|Parent Company|Entry|Exit/.test(panel));
  return panel;
 }
 assert((await run('isp=0')).includes('网络: 未获取'));
 assert.equal(calls.length,0);
 const panel=await run('isp=1');
 assert(panel.includes('网络: Access ISP\n\n落地: 8.8.8.8\n位置: 日本·东京'));
 assert(panel.endsWith('网络: Transit ISP'));
 assert.equal(await run('isp=1'),panel);
 assert.equal(calls.length,2);
 cache.clear();
 assert((await run('isp=1',true)).endsWith('网络: 未获取'));
 console.log('ISP checks passed');
}
providerTests().catch(e=>{console.error(e);process.exitCode=1});

async function captureTests(){
 const urls={}, log=[], paths=[], requests=[];
 let result;
 const decisions={Live:'A',Recent:'B',DirectAuto:'C',Fake:'D',Other:'E'};
 const ctx={setTimeout:()=>{},console:{log:l=>log.push(l)},$argument:'entry=0&subscription=1&dns=1&isp=0',
  $surge:{selectGroupDetails:()=>({decisions})},
  $httpAPI:(m,path,b,cb)=>{
    paths.push(path);
    if(path.includes('/policies?'))return cb({'policy-groups':Object.keys(decisions)});
    if(path.endsWith('/active'))return cb({requests:[
      {URL:urls.Live+'0',remoteAddress:'192.0.2.99'},
      {URL:urls.Live,remoteAddress:'192.0.2.20:443 (TCP)'},
      {URL:urls.DirectAuto,finalPolicy:'DIRECT',remoteAddress:'192.0.2.99'}]});
    if(path.endsWith('/recent'))return cb({requests:[
      {URL:urls.Recent+'&x=1',remoteAddress:'[2001:db8::22]:443 (IPv6)'},
      {URL:urls.Fake,remoteAddress:'198.18.0.8'},
      {url:urls.Other,proxyAddress:'192.0.2.99',remoteAddress:'192.0.2.30'}]});
    cb({});
  },
  $httpClient:{get:(o,cb)=>{requests.push(o.url);urls[o.policy]=o.url;setImmediate(()=>cb(null,{status:200},'{"ip":"203.0.113.1","isp":"ExitNet"}'));}},
  $done:r=>{result=r.content}
 };
 vm.runInNewContext(src,ctx);
 for(let i=0;i<6&&!result;i++)await new Promise(setImmediate);
 assert(result.includes('Live·A\n入口: 192.0.2.20\n'));
 assert(result.includes('Recent·B\n入口: 2001:db8::22\n'));
 assert(result.includes('DirectAuto·DIRECT\n入口: 直连'));
 assert(result.includes('Other·E\n入口: 192.0.2.30\n'));
 assert(!/192\.0\.2\.99|198\.18\.0\.8|gip=/.test(result+log.join('')));
 assert(result.includes('Fake·D\n落地: 203.0.113.1'));
 assert(!result.includes('入口: 未取得'));
 assert(!/\[(推|配|候选)\]/.test(result));
 assert(paths.every(p=>['/v1/profiles/section?name=Proxy%20Group','/v1/policies?include_external=true','/v1/requests/active','/v1/requests/recent'].includes(p)));
 assert.equal(requests.length,5);
 assert(requests.every(u=>u.startsWith('https://my.ippure.com/v1/info?gip=')));
 assert(!/policy-path|dns\.google|subscription=|\/v1\/dns/.test(src));
 console.log('Live and recent checks passed');
}
captureTests().catch(e=>{console.error(e);process.exitCode=1});

async function orderAndIPv6(){
 const records=[],calls=[],logs=[];
 let panel;
 const ctx={$argument:'entry=0&isp=0',setTimeout:()=>{},console:{log:x=>logs.push(x)},
  $persistentStore:{read:k=>k.includes('cursor')?'1':null,write:()=>{}},
  $surge:{selectGroupDetails:()=>({decisions:{A:'fast'},groups:{Z:['slow'],A:['fast']}})},
  $httpAPI:(m,p,b,cb)=>{
   if(p.includes('/profiles/section'))return cb({content:['# A = ignored','"Z" = select, policy-path=https://sub.invalid/SECRET','B = url-test, node','A = select, fast']});
   if(p.includes('/policies?'))return cb({'policy-groups':['A','B','Z'],'external-policies':[{name:'slow',group:'Z',identifier:'POLICY::1'},{name:'node',group:'B',identifier:'POLICY::2'}]});
   if(p.endsWith('group_name=Z'))return cb({policy:'POLICY::1'});
   if(p.endsWith('/recent'))return cb({requests:records});
   cb({});
  },
  $httpClient:{get:(o,cb)=>{
   calls.push(o.url);
   records.push({URL:o.url,remoteAddress:'[2001:0DB8:0:0:0:0:0:ABCD]:443 (TCP)',finalPolicy:o.policy,policyName:'POLICY::2'});
   const reply=()=>cb(null,{status:200},JSON.stringify({ip:'2001:db8:0:1::443',fraudScore:{A:1,B:null,Z:91}[o.policy]}));
   if(o.policy==='Z')setImmediate(reply);else reply();
  }},$done:r=>{panel=r.content}};
 vm.runInNewContext(src,ctx);
 for(let i=0;i<10&&!panel;i++)await new Promise(setImmediate);
 assert(panel.startsWith('统计: 🟢 𝟭 🔴 𝟭 ⚪ ? 𝟭\n\n'));
 assert.deepEqual(panel.split('\n').filter(x=>/^[🔴⚪🟢]/u.test(x)),['🔴 91 Z·slow','⚪ ?\u2007\u200a B·node','🟢 1\u2007 A·fast']);
 assert(panel.includes('入口: 2001:db8::abcd\n')&&panel.includes('落地: 2001:db8:0:1::443\n'));
 assert(!/SECRET|sub\.invalid/.test(panel+calls.join()+logs.join()));
 assert.equal(ctx.literal('::ffff:c000:0201'),'192.0.2.1');
 assert.equal(ctx.literal('[::ffff:192.0.2.1]:8443'),'192.0.2.1');
 assert.equal(ctx.literal('2001:db8::443'),'2001:db8::443');
 assert.equal(ctx.literal('[fe80::1%en0]:443'),'fe80::1');
 for(const v of ['2001::0::1','::1:2:3:4:5:6:7:8','[2001:db8::1]:99999','1:2:3:4:5:6:7'])assert(!ctx.literal(v));
 console.log('Configuration order, node name and IPv6 checks passed');
}
orderAndIPv6().catch(e=>{console.error(e);process.exitCode=1});

// Exercise the complete Surge flow without contacting any external service.
async function ipv6EnrichmentTests(){
  const a='2606:4700:4700::1111', b='2001:4860:4860::8888';
  async function run(options,mode){
    const calls=[],records=[],logs=[],timeouts=[],saved=new Map();
    saved.set('GroupIP_provider_v2',JSON.stringify([[a,{success:true,ip:a,city:'东京',until:Date.now()+60000}]]));
    let output;
    const c={setTimeout:()=>{},$argument:options,console:{log:s=>logs.push(s)},
      $persistentStore:{read:k=>saved.get(k),write:(v,k)=>saved.set(k,v)},
      $surge:{selectGroupDetails:()=>({decisions:{Z:'one',A:'two'}})},
      $httpAPI:(m,p,body,cb)=>cb(p.includes('policies?')?{'policy-groups':['Z','A']}:p.endsWith('recent')?{requests:records}:{}),
      $httpClient:{get:(o,cb)=>{
        const url=o.url;
        calls.push(url);timeouts.push(o.timeout);
        const ok=x=>cb(null,{status:200},JSON.stringify(x));
        if(o.policy){
          records.push({URL:url,remoteAddress:'[2606:4700:4700:0000:0000:0000:0000:1111]:443'});
          return ok({ip:b,city:'Tokyo',fraudScore:mode==='zero'?null:31,isBroadcast:'false'});
        }
        if(url.includes('ipwho.is'))return mode==='partial'?ok({ip:a,success:true,connection:{isp:'Recovered ISP'}}):cb(null,{status:429},'');
        if(mode==='partial'&&url.includes('ipaddress.you'))return ok({ip:url.split('/').pop(),type:'Residential'});
        if(url.includes('api.ipquery.io')){
          if(mode==='partial')return cb('timeout');
          const ip=url.split('/')[3].split('?')[0];
          return ok({ip:mode==='mismatch'?'2001:db8::4':ip===a?'2606:4700:4700:0:0:0:0:1111':b,
            location:{country_code:ip===a?'US':'JP',city:ip===a?'San Francisco':'Tokyo'},
            isp:{isp:ip===a?'Entry ISP':'Exit ISP'},risk:{risk_score:0,is_datacenter:ip===b,is_mobile:ip===a}});
        }
        cb('timeout');
      }},$done:r=>{output=r.content}};
    vm.runInNewContext(src,c);
    for(let n=0;n<8&&!output;n++) await new Promise(setImmediate);
    assert(output);assert(timeouts.every(t=>t===8));
    assert(!logs.join('').includes(a));
    return {output,calls};
  }
  const opt='entry=1&isp=1&v6=1';
  const full=await run(opt,'offline');
  assert(full.output.includes('属性: 移动网络\n网络: Entry ISP'));
  assert(full.output.includes('属性: 机房·原生\n网络: Exit ISP'));
  assert(full.output.startsWith('统计: 🟡 𝟮\n\n🟡 31 Z·one'));
  assert.equal(full.calls.filter(x=>x.includes('ipquery.io')).length,2);
  assert.equal(full.calls.length,4);
  assert(full.output.includes('位置: 美国·旧金山')&&full.output.includes('位置: 日本·东京'));
  assert((await run(opt,'zero')).output.startsWith('统计: 🟢 𝟮\n\n🟢 0\u2007 Z·one·Q'));
  const partial=await run(opt,'partial');
  assert(partial.calls.slice(2,4).every(url=>url.includes('ipquery.io')));
  assert(partial.output.includes('属性: 住宅\n网络: Recovered ISP'));
  assert(partial.calls.some(x=>x.includes('ipwho.is/'+a)));
  const bad=await run(opt,'mismatch');
  assert(!/Entry ISP|Exit ISP|属性: 机房/.test(bad.output));
  for(const options of ['entry=0&isp=0&v6=1','entry=1&isp=1&v6=0']){
    const off=await run(options,'offline');
    assert(!off.calls.some(x=>x.includes('ipquery.io')));
  }
  console.log('IPv6 enrichment checks passed');
}
ipv6EnrichmentTests().catch(e=>{console.error(e);process.exitCode=1});

async function timeoutTests(){
  const c={setTimeout:()=>{}};
  vm.runInNewContext(src.split('// Panel entry point')[0],c);
  for(const err of ['timeout','ERR_CONNECTION_TIMED_OUT','连接超时',{code:-1001},{message:'The request timed out.'}]){
    c.$httpClient={get:(o,cb)=>cb(err)};
    const result=await c.probe('UK','test');
    assert.equal(c.renderRow({...result,group:'UK',target:'London'}),'⚪ -\u2007\u2009 UK·London\n落地: 超时');
  }
  c.$httpClient={get:(o,cb)=>cb('connection refused')};
  assert.equal((await c.probe('UK','test')).error,'连接失败');
  c.$httpClient={get:(o,cb)=>cb(null,{status:504})};
  assert.equal((await c.probe('UK','test')).error,'超时');
  c.$httpClient={get:()=>{}};
  c.setTimeout=fn=>fn();
  assert.equal((await c.probe('UK','test')).error,'超时');
}
timeoutTests().catch(e=>{console.error(e);process.exitCode=1});

async function parallelTests(){
  const names=Array.from({length:25},(_,i)=>'group'+i);
  for(const [argument,limit] of [['',8],['parallel=1',1],['isp=1&parallel=3',3],['parallel=99',16],['parallel=0',8]]){
    const pending=[],seen=new Set();
    let output,peak=0;
    const ctx={setTimeout:()=>{},$argument:argument,
      $surge:{selectGroupDetails:()=>({decisions:Object.fromEntries(names.map(n=>[n,'Node']))})},
      $httpAPI:(m,p,b,cb)=>cb(p.includes('policies?')?{'policy-groups':names}:{}),
      $httpClient:{get:(o,cb)=>{
        seen.add(o.url);
        pending.push(()=>cb(null,{status:200},JSON.stringify({ip:'192.0.2.1',fraudScore:1})));
        peak=Math.max(peak,pending.length);
      }},$done:o=>output=o.content};
    vm.runInNewContext(src,ctx);
    await new Promise(setImmediate);
    assert.equal(pending.length,limit);
    // Finish the newest request first. A slow first group must not block refills.
    while(pending.length){
      pending.pop()();
      await new Promise(setImmediate);
      if(seen.size<names.length)assert.equal(pending.length,limit);
    }
    assert.equal(peak,limit);
    assert.equal(seen.size,names.length);
    assert.deepEqual(output.match(/group\d+/g),names);
  }
  console.log('Concurrent group checks passed');
}

async function cacheTests(){
  const ip='2606:4700:4700::1111', saved=new Map();
  let now=Date.now(),calls=0,writes=0;
  class Clock extends Date {static now(){return now;}}
  async function refresh(score){
    const ctx={Date:Clock,setTimeout:()=>{},$argument:'v6=1&entry=1&isp=1',
      input:[{ip,score},{ip,score}],
      $persistentStore:{read:k=>saved.get(k),write:(v,k)=>{writes++;saved.set(k,v);}},
      $httpClient:{get:(o,cb)=>{
        calls++;
        cb(null,{status:200},JSON.stringify({ip,location:{country_code:'US',city:'San Francisco'},
          isp:{isp:'Example'},risk:{risk_score:0,is_datacenter:true}}));
      }}};
    vm.runInNewContext(src.split('// Panel entry point')[0],ctx);
    await vm.runInNewContext('rows=input;queryIPv6()',ctx);
    return ctx.input[0];
  }
  assert.equal((await refresh(13)).score,13);
  now+=16*60000;
  assert.equal((await refresh(14)).score,14);
  assert.equal(calls,1);assert.equal(writes,1);
  assert.equal((await refresh(null)).score,0);
  assert.equal(calls,2);
  assert.equal((await refresh(null)).queryScore,true);
  assert.equal(calls,2);assert.equal(writes,2);
  now+=7*3600000;
  await refresh(15);assert.equal(calls,3);
  console.log('IPv6 cache checks passed');
}
Promise.all([parallelTests(),cacheTests()]).catch(e=>{console.error(e);process.exitCode=1});

async function refreshTests(){
  let now=120000,requests=0,localCalls=0,blocked=false,empty=false,finish;
  const store=new Map();
  class Clock extends Date {static now(){return now;}}
  async function run(argument,trigger='auto-interval'){
    let output,done=0;
    const ctx={Date:Clock,$trigger:trigger,$argument:argument,setTimeout:()=>{},
      $persistentStore:{read:k=>store.get(k),write:(v,k)=>store.set(k,v)},
      $surge:{selectGroupDetails:()=>({decisions:empty?{}:{G:'DIRECT'}})},
      $httpAPI:(m,p,b,cb)=>{localCalls++;cb(!empty&&p.includes('policies?')?{'policy-groups':['G']}:{});},
      $httpClient:{get:(o,cb)=>{
        requests++;
        finish=()=>cb(null,{status:200},JSON.stringify({ip:'192.0.2.1',fraudScore:requests}));
        if(!blocked)finish();
      }},
      $done:o=>{done++;output=o}};
    if(trigger==='cron')ctx.$cronexp='*/15 * * * *';
    vm.runInNewContext(src,ctx);
    await new Promise(setImmediate);
    if(!blocked)assert.equal(done,1);
    if(trigger==='cron'||argument.includes('mode=cron'))assert.equal(output,undefined);
    else assert(output?.title);
    return output?.content;
  }
  for(const opt of ['','refresh=0','refresh=1','refresh=1.5','refresh=-2','refresh=bad']){
    await run(opt);await run(opt,'cron');
  }
  assert.equal(requests,0);assert.equal(localCalls,0);
  const first=await run('refresh=0','button');
  assert.equal(requests,1);
  now+=119999;
  await run('refresh=2','cron');assert.equal(requests,1);
  now++;
  await run('refresh=2','cron');assert.equal(requests,2);
  const cached=await run('refresh=2');
  assert.notEqual(cached,first);assert(cached.includes('🟢 2'));
  now+=86400000;
  assert.equal(await run('refresh=15'),cached);
  await run('refresh=0','cron');assert.equal(requests,2);
  blocked=true;
  await run('mode=cron&refresh=15','timer');
  assert.equal(await run('refresh=15','button'),cached);
  await run('refresh=15','cron');assert.equal(requests,3);
  blocked=false;finish();await new Promise(setImmediate);
  assert((await run('refresh=15')).includes('🟢 3'));
  await run('refresh=15','button');assert.equal(requests,4);
  now+=900000;
  await run('refresh=15','cron');assert.equal(requests,5);
  const good=await run('refresh=15');
  empty=true;now+=900000;
  await run('refresh=15','cron');
  assert.equal(await run('refresh=15'),good);
  assert.equal(requests,5);
  console.log('Cron, manual, cache and overlap checks passed');
}
refreshTests().catch(e=>{console.error(e);process.exitCode=1});

// Verify each parameter expansion has exactly one matching schedule or none.
{
 const mod=fs.readFileSync('GroupIP.sgmodule','utf8');
 const defaults=Object.fromEntries(mod.match(/^#!arguments=(.+)$/m)[1].split(',').map(p=>p.split(':')));
 assert.equal(defaults.refresh,'0');assert.equal(defaults.wake,'false');
 for(const refresh of ['0','1','bad','-2','1.5',...Array.from({length:1440},(_,i)=>String(i+2))]){
   const expanded=mod.replace(/\{\{\{(\w+)\}\}\}/g,(_,key)=>({...defaults,refresh})[key]);
   const timers=expanded.split('\n').filter(l=>l.includes('type=cron')).filter(l=>{
     const [,value,op,test]=l.match(/^#!REQUIREMENT "'([^']+)'(==| MATCHES )'([^']+)'"/);
     return op==='=='?value===test:new RegExp(test).test(value);
   });
   assert.equal(timers.length,+refresh>=2?1:0,refresh);
   for(const line of timers){
     assert(line.includes('wake-system=false')&&line.includes('mode=cron&'));
     assert(line.includes('&refresh='+refresh+'"'));
     if(refresh==='15')assert(line.includes('cronexp="*/15 * * * *"'));
   }
 }
 console.log('Module timer expansion checks passed');
}

// Run the published argument defaults with real timers and count all API access.
async function runtimeChecks(){
 const mod=fs.readFileSync('GroupIP.sgmodule','utf8');
 const params=Object.fromEntries(mod.match(/^#!arguments=(.+)$/m)[1].split(',').map(v=>v.split(':')));
 const store=new Map(),timers=new Set(),logs=[];
 let reads=0,local=0,http=0,replace=false;
 async function launch(line){
   const arg=line.match(/argument="([^"]+)"/)[1].replace(/\{\{\{(\w+)\}\}\}/g,(_,key)=>params[key]);
   const cron=line.includes('type=cron');
   return new Promise((resolve,reject)=>{
     const ctx={$argument:arg,$cronexp:cron?'*/15 * * * *':'',$trigger:cron?'timer':'button',
       setTimeout:(fn,ms)=>{const t=setTimeout(()=>{timers.delete(t);fn();},ms);timers.add(t);return t;},
       clearTimeout:t=>{timers.delete(t);clearTimeout(t);},
       console:{log:s=>logs.push(s)},$persistentStore:{read:k=>{reads++;return store.get(k)},write:(v,k)=>store.set(k,v)},
       $surge:{selectGroupDetails:()=>({decisions:{PrivateGroup:'DIRECT'}})},
       $httpAPI:(m,p,b,cb)=>{local++;cb(p.includes('policies?')?{'policy-groups':['PrivateGroup']}:{});},
       $httpClient:{get:(o,cb)=>{http++;if(replace)store.set('GroupIP_running_v1','{"owner":"new"}');
         setImmediate(()=>cb(null,{status:200},'{"ip":"192.0.2.5","fraudScore":20}'));}},
       $done:resolve};
     try{vm.runInNewContext(src,ctx);}catch(e){reject(e);}
   });
 }
 const lines=mod.split('\n').filter(l=>l.includes('type=cron'));
 for(const wake of ['false','true']){
   params.wake=wake;
   for(const line of lines)await launch(line);
 }
 assert.equal(reads+local+http+timers.size+logs.length,0);
 const cron=lines.find(l=>l.includes('GroupIPCron15 '));
 params.refresh='15';
 await launch(cron);
 assert.equal(http,1);assert.equal(timers.size,0);
 assert(logs[0].includes('已更新缓存')&&!/192\.0|PrivateGroup/.test(logs[0]));
 const old=store.get('GroupIP_lastPanel_v1');
 replace=true;
 await launch(mod.split('\n').find(l=>l.includes('type=generic')));
 assert.equal(http,2);assert.equal(timers.size,0);
 assert.equal(store.get('GroupIP_lastPanel_v1'),old);
 assert.equal(JSON.parse(store.get('GroupIP_running_v1')).owner,'new');
 console.log('Disabled Cron: '+lines.length*2+' calls, no API access. Timer cleanup, log privacy and cache ownership passed.');
}
runtimeChecks().catch(e=>{console.error(e);process.exitCode=1});

{
 const icon='checkmark.shield.fill';
 const mod=fs.readFileSync('GroupIP.sgmodule','utf8');
 assert(mod.split('\n').find(l=>l.startsWith('GroupIP = ')).includes('icon='+icon+',icon-color=#007AFF'));
 for(const [score,color] of [[null,'#92969D'],[0,'#30B86C'],[20,'#E9B600'],[40,'#F48B27'],[70,'#F34B45'],[100,'#F34B45']]){
   let output;
   const c={score,$done:r=>output=r};
   vm.runInNewContext(src.split('// Panel entry point')[0],c);
   assert.equal(c.cachedPanel(null).icon,icon);
   assert.equal(c.cachedPanel(null)['icon-color'],'#007AFF');
   vm.runInNewContext("rows=[score,null,score===null?null:0].map(score=>({group:'G',target:'N',ip:'192.0.2.1',score}));end()",c);
   assert.equal(output.icon,icon);
   assert.equal(output['icon-color'],'#007AFF');
   const old=c.cachedPanel({panel:{...output,icon:'network','icon-color':color}});
   assert.equal(old.icon,icon);
   assert.equal(old['icon-color'],'#007AFF');
 }
 console.log('Fixed shield and cached colors passed');
}

async function lookupBudgetTests(){
 let now=0,geo=0,reads=0,requests=0;
 const timers=[];
 const ctx={
   Date:class extends Date{static now(){return now;}},
   setTimeout:(fn,ms)=>timers.push([now+ms,fn]),
   $httpAPI:()=>{requests++;},
   $utils:{geoip:()=>{geo++;return 'US';}},
   $persistentStore:{read:()=>{reads++;return null;}},
   $argument:'isp=1'
 };
 vm.runInNewContext(src.split('// Panel entry point')[0],ctx);
 const ip='1.1.1.1';
 for(let i=0;i<100;i++)assert.equal(ctx.regionOf(ip),'US');
 const localGeos=geo;
 ctx.input=Array.from({length:100},()=>ctx.parse(JSON.stringify({ip,countryCode:'AU',city:'Sydney',isp:'Example'})));
 assert.equal(ctx.regionOf(ip),'AU');
 await vm.runInNewContext('rows=input;completeCities()',ctx);
 const names=new Set(Array.from({length:100},(_,i)=>'G'+i));
 const result=ctx.completeSelections(names,{},{});
 let finish;
 result.then(()=>{finish=now;});
 await new Promise(setImmediate);
 while(timers.length){
   timers.sort((a,b)=>a[0]-b[0]);
   const [at,fn]=timers.shift();
   now=at;fn();await new Promise(setImmediate);
 }
 await result;
 console.log({localGeos,reads,requests,finish});
 assert.equal(localGeos,1);
 assert.equal(reads,0);
 assert.equal(requests,12);
 assert.equal(finish,1200);
}
lookupBudgetTests().catch(e=>{console.error(e);process.exitCode=1});

// Exercise real lookup functions under simulated, independent provider limits.
async function cooldownTests(){
 let now=Date.UTC(2026,0,1);
 const store=new Map(), calls=[];
 class Clock extends Date {static now(){return now;}}
 const ip='2606:4700:4700::1111';
 const base=src.split('// Panel entry point')[0];
 function session(){
   const c={Date:Clock,$argument:'v6=1&entry=1&isp=1',setTimeout:()=>{},
     $persistentStore:{read:k=>store.get(k),write:(v,k)=>store.set(k,v)},
     $httpClient:{get:(o,cb)=>{
       const host=new URL(o.url).hostname;
       calls.push(host);
       const seconds={'ipwho.is':20,'api.ipquery.io':45,'ipaddress.you':90}[host];
       cb(null,{status:429,headers:{'retry-after':String(seconds)}},'');
     }}};
   vm.runInNewContext(base,c);
   return c;
 }
 const c=session();
 assert.equal(c.retryDelay({'Retry-After':new Date(now+45000).toUTCString()}),45000);
 assert.equal(c.retryDelay({}),60000);
 assert.equal(c.retryDelay({'retry-after':'999999'}),3600000);
 c.input=[{target:'One',entryIP:ip,ip,kind:'机房'}];
 await vm.runInNewContext('rows=input;completeEntryTypes()',c);
 assert.equal(calls.length,0);
 async function check(){
   calls.length=0;
   const ctx=session();
   ctx.input=[{target:'One',entryIP:ip,ip},{target:'Two',entryIP:ip,ip}];
   await vm.runInNewContext('rows=input;queryIPv6()',ctx);
   await vm.runInNewContext('Promise.all([completeEntryTypes(),completeCities()])',ctx);
   return calls.slice().sort();
 }
 assert.deepEqual(await check(),['api.ipquery.io','ipaddress.you','ipwho.is']);
 now+=19000;assert.deepEqual(await check(),[]);
 now+=1000;assert.deepEqual(await check(),['ipwho.is']);
 now+=25000;assert.deepEqual(await check(),['api.ipquery.io','ipwho.is']);
 now+=45000;assert.deepEqual(await check(),['api.ipquery.io','ipaddress.you','ipwho.is']);
 console.log('Independent cooldowns and same-IP checks passed');
}
cooldownTests().catch(e=>{console.error(e);process.exitCode=1});
