const path=require('path');
const fs=require('fs'),vm=require('vm'),assert=require('assert');
const SRC=fs.readFileSync(path.join(__dirname,'..')+'/js/auth.js','utf8');

function jwt(exp){return 'x.'+Buffer.from(JSON.stringify({exp})).toString('base64')+'.y';}
function makeEnv({url='https://shop.test/login',referrer='',nav=null,page=null,fetchImpl}={}){
  const u=new URL(url); const ls=new Map(), ss=new Map();
  const mkStore=m=>({getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)});
  const loc={origin:u.origin,hostname:u.hostname,pathname:u.pathname,search:u.search,hash:u.hash,href:url,
    replace(x){this.replaced=x}, reload(){this.reloaded=true}};
  const nop=()=>{};
  const docEl={_attrs:page?{'data-page':page}:{},getAttribute(k){return this._attrs[k]||null},classList:{add:nop,remove:nop}};
  const doc={readyState:'complete',documentElement:docEl,referrer,head:{appendChild:nop},body:{appendChild:nop},
    createElement:()=>({style:{},setAttribute:nop,appendChild:nop}),getElementById:()=>null,querySelector:()=>null,
    querySelectorAll:()=>[],addEventListener:nop};
  if(nav) Object.assign(doc,nav);
  const hist=[];
  const ctx={window:{FOREST_CONFIG:{apiBaseUrl:'https://api.test',discordClientId:'123'},addEventListener:nop},
    document:doc,location:loc,localStorage:mkStore(ls),sessionStorage:mkStore(ss),URL,URLSearchParams,
    history:{replaceState:(a,b,c)=>{hist.push(c);loc.hash='';loc.search='';}},
    crypto:{getRandomValues:a=>{for(let i=0;i<a.length;i++)a[i]=(i*37+11)%256;return a}},
    MutationObserver:function(){this.observe=nop;this.disconnect=nop},
    fetch:fetchImpl||(()=>Promise.reject(new Error('no net'))),AbortController,setTimeout:(f)=>{},clearTimeout:nop,
    console,Date,JSON,Math,Uint8Array,Array,Object,Promise,atob:s=>Buffer.from(s,'base64').toString(),encodeURIComponent};
  ctx.window.window=ctx.window; vm.createContext(ctx); vm.runInContext(SRC,ctx);
  return {Auth:ctx.window.Auth,loc,ls,ss,hist,ctx};
}
const T=[];const test=(n,f)=>T.push([n,f]);

test('safeNext: clean routes, rejects everything else',()=>{
  const {Auth}=makeEnv();
  const ok={'store':'/store','store.html':'/store','/store':'/store','/store.html?x=1':'/store?x=1','/':'/','':'/',
    'index.html#about':'/#about','/profile':'/profile','review?p=1#top':'/review?p=1#top'};
  for(const [i,o] of Object.entries(ok)) assert.strictEqual(Auth.safeNext(i),o,'in:'+i);
  for(const bad of ['//evil.com','https://evil.com','javascript:alert(1)','/login','login.html','admin','/admin.html','../x','/a/b',null,undefined,5,'/\\evil','data:text/html,x'])
    assert.strictEqual(Auth.safeNext(bad),null,'should reject '+bad);
});
test('loginUrl uses the clean current route (pretty or .html)',()=>{
  assert.strictEqual(makeEnv({url:'https://shop.test/store'}).Auth.loginUrl(),'/login?next='+encodeURIComponent('/store'));
  assert.strictEqual(makeEnv({url:'https://shop.test/store.html?checkout=1'}).Auth.loginUrl(),'/login?next='+encodeURIComponent('/store?checkout=1'));
  assert.strictEqual(makeEnv({url:'https://shop.test/'}).Auth.loginUrl(),'/login?next='+encodeURIComponent('/'));
});
test('nextFromContext: ?next wins, then same-site referrer, else home',()=>{
  assert.strictEqual(makeEnv({url:'https://shop.test/login?next=%2Freview'}).Auth.nextFromContext(),'/review');
  assert.strictEqual(makeEnv({url:'https://shop.test/login',referrer:'https://shop.test/faq.html'}).Auth.nextFromContext(),'/faq');
  assert.strictEqual(makeEnv({url:'https://shop.test/login',referrer:'https://evil.test/faq'}).Auth.nextFromContext(),'/');
  assert.strictEqual(makeEnv({url:'https://shop.test/login?next=https://evil.test'}).Auth.nextFromContext(),'/');
});
test('redirect_uri is the same from /login and /login.html; dev uses current path; config override wins',()=>{
  assert.strictEqual(makeEnv({url:'https://shop.test/login.html'}).Auth.oauthRedirectUri(),'https://shop.test/login');
  assert.strictEqual(makeEnv({url:'https://shop.test/login/'}).Auth.oauthRedirectUri(),'https://shop.test/login');
  assert.strictEqual(makeEnv({url:'https://shop.test/store'}).Auth.oauthRedirectUri(),'https://shop.test/login');
  assert.strictEqual(makeEnv({url:'http://localhost:5500/login.html'}).Auth.oauthRedirectUri(),'http://localhost:5500/login.html');
  const e=makeEnv({url:'https://shop.test/x'});e.ctx.window.FOREST_CONFIG.oauthRedirectUri='https://shop.test/login.html';
  assert.strictEqual(e.Auth.oauthRedirectUri(),'https://shop.test/login.html');
});
test('startDiscordLogin stores state+next in localStorage and builds the authorize URL',()=>{
  const e=makeEnv({url:'https://shop.test/login?next=%2Fstore'});e.Auth.startDiscordLogin();
  const rec=JSON.parse(e.ls.get('forest_oauth'));assert.strictEqual(rec.next,'/store');assert.match(rec.state,/^[0-9a-f]{32}$/);
  const u=new URL(e.loc.href);assert.strictEqual(u.origin+u.pathname,'https://discord.com/oauth2/authorize');
  assert.strictEqual(u.searchParams.get('client_id'),'123');assert.strictEqual(u.searchParams.get('response_type'),'token');
  assert.strictEqual(u.searchParams.get('redirect_uri'),'https://shop.test/login');assert.strictEqual(u.searchParams.get('scope'),'identify email');
  assert.strictEqual(u.searchParams.get('state'),rec.state);
});
const ui=()=>{const m=[];return {m,info:x=>m.push(['info',x]),error:x=>m.push(['error',x]),success:x=>m.push(['success',x])}};
function loginThenCallback({stateOk=true,age=0,hash,fetchImpl,callbackUrl}={}){
  const e=makeEnv({url:'https://shop.test/login?next=%2Fstore',fetchImpl});e.Auth.startDiscordLogin();
  const rec=JSON.parse(e.ls.get('forest_oauth')); if(age) {rec.ts-=age;e.ls.set('forest_oauth',JSON.stringify(rec));}
  const st=stateOk?rec.state:'deadbeef';
  // a callback can open in a NEW TAB: fresh env (empty sessionStorage) sharing only localStorage
  const e2=makeEnv({url:callbackUrl||'https://shop.test/login',fetchImpl}); e2.ls.clear(); for(const [k,v] of e.ls) e2.ls.set(k,v);
  e2.loc.hash=(hash||`#access_token=tok123&token_type=Bearer&state=${st}`).replace('{st}',st);
  return e2;
}
test('callback success (even in a new tab) creates the session and returns to next',async()=>{
  let sent=null;
  const e=loginThenCallback({fetchImpl:(url,opt)=>{sent={url,opt};return Promise.resolve({ok:true,status:200,json:()=>Promise.resolve({token:jwt(9999999999),user:{discordId:'1',username:'u',name:'User'}})})}});
  assert.ok(e.Auth.hasOAuthCallback());const u=ui();const r=await e.Auth.completeDiscordLogin(u);
  assert.deepStrictEqual({ok:r.ok,next:r.next},{ok:true,next:'/store'});
  assert.strictEqual(sent.url,'https://api.test/api/auth/discord');assert.strictEqual(JSON.parse(sent.opt.body).accessToken,'tok123');
  assert.ok(e.ls.get('forest_token'));assert.strictEqual(e.ls.get('forest_oauth'),undefined,'oauth record cleared');
  assert.deepStrictEqual(e.hist,['/login'],'token removed from URL');assert.ok(e.Auth.isLoggedIn());
});
test('callback with wrong state is rejected and creates no session',async()=>{
  const e=loginThenCallback({stateOk:false,fetchImpl:()=>{throw new Error('must not call API')}});const u=ui();
  const r=await e.Auth.completeDiscordLogin(u);assert.strictEqual(r.ok,false);assert.match(u.m[0][1],/could not be verified/);assert.ok(!e.ls.get('forest_token'));
});
test('callback after 10 minutes is rejected',async()=>{
  const e=loginThenCallback({age:11*60*1000,fetchImpl:()=>{throw new Error('no')}});const u=ui();
  assert.strictEqual((await e.Auth.completeDiscordLogin(u)).ok,false);
});
test('callback with no stored record (state lost) is rejected',async()=>{
  const e=makeEnv({url:'https://shop.test/login'});e.loc.hash='#access_token=t&state=abc';const u=ui();
  assert.strictEqual((await e.Auth.completeDiscordLogin(u)).ok,false);assert.strictEqual(u.m[0][0],'error');
});
test('user cancelling at Discord shows a clear message (error arrives in the query string)',async()=>{
  const e=loginThenCallback({hash:'',fetchImpl:()=>{throw new Error('no')}});
  e.loc.hash='';e.loc.search='?error=access_denied&error_description=x&state=zzz';const u=ui();
  assert.ok(e.Auth.hasOAuthCallback());const r=await e.Auth.completeDiscordLogin(u);
  assert.strictEqual(r.ok,false);assert.match(u.m[0][1],/cancelled/);
});
test('an error param without our state is ignored (no hijack of unrelated ?error=)',()=>{
  const e=makeEnv({url:'https://shop.test/store?error=boom'});assert.strictEqual(e.Auth.hasOAuthCallback(),false);
});
test('server rejection and network failure surface an error',async()=>{
  let e=loginThenCallback({fetchImpl:()=>Promise.resolve({ok:false,status:403,json:()=>Promise.resolve({error:'Account blocked'})})});let u=ui();
  assert.strictEqual((await e.Auth.completeDiscordLogin(u)).ok,false);assert.strictEqual(u.m.pop()[1],'Account blocked');
  e=loginThenCallback({fetchImpl:()=>Promise.reject(new Error('net'))});u=ui();
  assert.strictEqual((await e.Auth.completeDiscordLogin(u)).ok,false);assert.match(u.m.pop()[1],/unreachable/);
});
test('login page never gets a Login button injected (data-page or any URL form)',()=>{
  for(const [url,page] of [['https://shop.test/login',null],['https://shop.test/login.html',null],['https://shop.test/login/',null],['https://shop.test/anything','login']]){
    let appended=0;const e=makeEnv({url,page,nav:{querySelector:s=>s==='header div.desktop-only'?{appendChild(){appended++},querySelector:()=>null,nextElementSibling:{}}:null}});
    e.Auth.render(); assert.strictEqual(appended,0,url);
  }
});

/* ---- Profile link injection / dedupe on a fake menu ---- */
function fakeMenu(hrefs){
  const links=[]; const box={links,
    querySelectorAll(sel){ if(sel==='a[href]') return links.filter(a=>a.attrs.href!=null); if(sel==='a.nav-link') return links.filter(a=>a.cls.has('nav-link')); return []; },
    querySelector(){return null}, nextElementSibling:{}, parentElement:null};
  const mk=(href,cls=['nav-link'])=>{const a={attrs:{href},cls:new Set(cls),text:'',
    getAttribute(k){return this.attrs[k]??null},setAttribute(k,v){this.attrs[k]=v},removeAttribute(k){delete this.attrs[k]},
    classList:{add:c=>a.cls.add(c),remove:c=>a.cls.delete(c)},cloneNode(){return mk(this.attrs.href,[...this.cls])},
    set textContent(v){a.text=v},get textContent(){return a.text},get hash(){const i=(this.attrs.href||'').indexOf('#');return i<0?'':this.attrs.href.slice(i)},
    remove(){links.splice(links.indexOf(a),1)}, nextSibling:null,
    parentNode:{insertBefore(n){links.push(n)}}};return a;};
  hrefs.forEach(h=>links.push(mk(h))); return box;
}
const loggedIn=()=>({ls:{forest_token:jwt(9999999999),forest_user:JSON.stringify({discordId:'1',username:'u',name:'User'})}});
function withUser(env){const e=env;return e;}
function navEnv(hrefs,url){
  const box=fakeMenu(hrefs);
  const mk=()=>makeEnvPre(url,box); return {box,mk};
}
function makeEnvPre(url,box){
  const e=makeEnv({url,nav:{querySelector:s=>s==='nav.nav-links-wrapper'?box:null}});return e;
}
function envLoggedIn(url,box){
  // pre-seed storage BEFORE auth.js runs (it reads the session at load)
  const src=SRC;const u=new URL(url);const ls=new Map([['forest_token',jwt(9999999999)],['forest_user',JSON.stringify({discordId:'1',username:'u',name:'User'})]]);
  const nop=()=>{};
  const loc={origin:u.origin,hostname:u.hostname,pathname:u.pathname,search:u.search,hash:'',replace:nop,reload:nop};
  const doc={readyState:'complete',documentElement:{getAttribute:()=>null,classList:{add:nop,remove:nop}},referrer:'',head:{appendChild:nop},body:{appendChild:nop},
    createElement:()=>({style:{},setAttribute:nop,appendChild:nop}),getElementById:()=>null,
    querySelector:s=>s==='nav.nav-links-wrapper'?box:null,querySelectorAll:()=>[],addEventListener:nop};
  const ctx={window:{FOREST_CONFIG:{},addEventListener:nop},document:doc,location:loc,localStorage:{getItem:k=>ls.has(k)?ls.get(k):null,setItem:nop,removeItem:nop},sessionStorage:{getItem:()=>null,setItem:nop,removeItem:nop},
    URL,URLSearchParams,history:{},crypto:{},MutationObserver:function(){this.observe=nop;this.disconnect=nop},fetch:nop,AbortController,setTimeout:nop,clearTimeout:nop,console,Date,JSON,Math,Uint8Array,Array,Object,Promise,atob:s=>Buffer.from(s,'base64').toString(),encodeURIComponent};
  ctx.window.window=ctx.window;vm.createContext(ctx);vm.runInContext(src,ctx);return ctx;
}
const std=['/','/terms','/store','/review','/faq'];
test('logged in: exactly one Profile link is added to a menu that has none',()=>{
  const box=fakeMenu(std);envLoggedIn('https://shop.test/store',box);
  const p=box.links.filter(a=>a.attrs.href==='/profile');assert.strictEqual(p.length,1);assert.strictEqual(p[0].text,'Profile');
});
test('logged in on /profile: one Profile link, marked active, no duplicate despite legacy hrefs',()=>{
  for(const legacy of ['profile.html','/profile.html','/profile','profile']){
    const box=fakeMenu([...std,legacy]);envLoggedIn('https://shop.test/profile',box);
    const p=box.links.filter(a=>/profile/.test(a.attrs.href));assert.strictEqual(p.length,1,'legacy '+legacy);
  }
  const box=fakeMenu(std);envLoggedIn('https://shop.test/profile.html',box);
  const p=box.links.find(a=>a.attrs.href==='/profile');assert.ok(p.cls.has('active'));assert.strictEqual(p.attrs['aria-current'],'page');
});
test('dedupe removes repeated links to the same page but keeps different anchors',()=>{
  const box=fakeMenu(['/','/store','store.html','/store','/#about','/#hero','/#about']);envLoggedIn('https://shop.test/faq',box);
  const hs=box.links.map(a=>a.attrs.href).filter(h=>h!=='/profile');
  assert.deepStrictEqual(hs,['/','/store','/#about','/#hero']);
});

(async()=>{let f=0;for(const [n,fn] of T){try{await fn();console.log('  ok  ',n)}catch(e){f++;console.log('  FAIL',n,'\n       ',e.message.split('\n')[0])}}
console.log(f?`\n${f} FAILED`:`\nall ${T.length} auth tests passed`);process.exit(f?1:0)})();
