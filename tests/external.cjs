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
     if(o.policy==='Auto')recent.push({url:o.url,finalPolicy:'N',remoteAddress:'192.0.2.88'});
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
 if(!legacy) {
   assert(panel.includes('A → N\n入口ＩＰ：192.0.2.1 [配]'));
   assert(panel.includes('B → N\n入口ＩＰ：192.0.2.42\n'));
   assert(panel.includes('Auto → N\n入口ＩＰ：192.0.2.1 [配]'));
   assert(panel.includes('外部节点重名'));
 }
 if(opt.includes('subscription=1')){
   assert(panel.includes('D → P-1\n入口ＩＰ：192.0.2.5 [配]'));
   assert(panel.includes('K → J\n入口ＩＰ：192.0.2.6 [配]'));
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
 assert.equal(lines[0],'🟢 6/100  USA → LA');
 assert.equal(lines[5],'');
 assert.deepEqual(lines.slice(1).filter(Boolean).map(line=>line.split('：')[0]),
   ['入口ＩＰ','位　　置','属　　性','运营商　','落地ＩＰ','位　　置','属　　性','运营商　']);
 assert.equal(lines[3],'属　　性：未知');
 assert.equal(lines[8],'属　　性：住宅 · 原生');
 assert.equal(context.renderRow({...row,ip:'192.0.2.2'}).split('\n')[3],lines[8]);
 assert.equal(context.quality(null),'⚪ 未评分');
 assert.equal(context.quality(0),'🟢 0/100');
 assert.equal(context.quality(100),'🔴 100/100');
}
