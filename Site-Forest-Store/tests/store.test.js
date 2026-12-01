const path=require('path');
const fs=require('fs'),vm=require('vm'),assert=require('assert');
// ---------- store.js helpers
const st=fs.readFileSync(path.join(__dirname,'..')+'/js/store.js','utf8');
const slice=(a,b)=>st.slice(st.indexOf(a),st.indexOf(b));
const code=slice('function esc(value)','function cachedCatalog()')+slice('function productCard(p)','function renderProducts()');
const ctx={FOREST_CONFIG:{discordInvite:'https://discord.gg/x'},FALLBACK_IMG:'fallback.png',label:()=>'Add to Panel'};
vm.createContext(ctx); vm.runInContext(code.replace('const FALLBACK_IMG','var _x'),ctx);
const evil={id:'a\'),alert(1),(\'',title:'<img src=x onerror=alert(1)>',desc:'"><script>x</script>',badge:'<b>',image:'javascript:alert(1)',icon:'x"><svg onload=1>',inStock:true,price:'From $3.00',features:['<i>f</i>'],variants:[]};
let html=vm.runInContext('productCard',ctx)(evil);
assert(!/<img src=x|<script>|<svg onload|<b>|<i>f/.test(html),'raw HTML leaked');
assert(!html.includes('javascript:alert'),'unsafe url');
assert(!/\son(click|error|mouseover|load|change)=/i.test((html.match(/<[^>]+>/g)||[]).join(' ').replace(/"[^"]*"/g,'""')),'inline handler');
assert(html.includes('Contact us') && !html.includes('btn-cart-add'),'quote product should show Contact us, no cart');
const ok=vm.runInContext('productCard',ctx)({id:'bot',title:'Bot',price:'$15.00',inStock:true,icon:'bot',features:[],variants:[]});
assert(ok.includes('data-action="buy" data-id="bot"')&&ok.includes('data-action="add-cart"')&&ok.includes('$15.00'));
console.log('store.js card escaping/quote handling: OK');

// ---------- cart.js sync + toast with a Proxy DOM
const mk=()=>new Proxy(function(){},{get:(t,k)=>{if(k==='classList')return {add(){},remove(){},contains:()=>false,toggle(){}};if(k==='style')return {};if(k==='children')return [];if(k in t)return t[k];return (...a)=>mk();},set:(t,k,v)=>{t[k]=v;return true},apply:()=>mk()});
const store={forest_cart_v1:JSON.stringify([
 {key:'a|',id:'a',title:'Gone item',variant:'',price:'$5.00',amount:5,currency:'$',image:'',qty:1},
 {key:'b|1M',id:'b',title:'Netflix',variant:'1M',price:'16 TND',amount:16,currency:'TND',image:'',qty:2},
 {key:'c|',id:'c',title:'PUBG',variant:'',price:'$3.00',amount:3,currency:'$',image:'',qty:1}])};
let toasts=[];
const doc={readyState:'complete',documentElement:{lang:'en',classList:{add(){},remove(){}}},body:mk(),createElement:(tag)=>{const n=mk();n._tag=tag;return n},getElementById:()=>null,querySelector:()=>null,addEventListener(){}};
const win={addEventListener(){},FOREST_CONFIG:{apiBaseUrl:''}};
const c3={window:win,document:doc,localStorage:{getItem:k=>store[k]||null,setItem:(k,v)=>{store[k]=v},removeItem(){}},setTimeout:()=>0,clearTimeout(){},AbortController,fetch:()=>Promise.reject(),console,Date,JSON,Math,Number,String,Array,Object,isFinite,parseFloat,Promise};
c3.window=Object.assign(win,{});vm.createContext(c3);
let src=fs.readFileSync(path.join(__dirname,'..')+'/js/cart.js','utf8');vm.runInContext(src,c3);
const Cart=c3.window.Cart;
assert.equal(Cart.count(),4);
const changed=Cart.sync([{id:'b',title:'Netflix',inStock:true,price:'From 16 TND',variants:[{title:'1M',price:'20 TND'}]},{id:'c',title:'PUBG',inStock:true,price:'From $3.00',variants:[]}]);
assert.equal(changed,true);
const left=Cart.getItems();
assert.equal(left.length,1,'removed gone + quote-only items');assert.equal(left[0].amount,20,'repriced');
assert(Number(store.forest_cart_synced_at)>0,'sync timestamp stored');
console.log('cart.js sync (remove unavailable/quote-only, reprice, timestamp): OK');

// ---------- Add to Panel label (en / fr / ar)
{
  const st=fs.readFileSync(path.join(__dirname,'..')+'/js/store.js','utf8');
  const code=st.slice(st.indexOf('const STORE_LABELS'),st.indexOf('const FALLBACK_IMG'));
  const mk=lang=>{const c={localStorage:{getItem:k=>k==='forest_lang'?lang:null}};vm.createContext(c);vm.runInContext(code,c);return vm.runInContext('label',c)('addToPanel')};
  assert.equal(mk(null),'Add to Panel');assert.equal(mk('en'),'Add to Panel');assert.equal(mk('fr'),'Ajouter au panneau');assert.equal(mk('ar'),'أضف إلى اللوحة');assert.equal(mk('de'),'Add to Panel');
  const full=st.slice(st.indexOf('function esc(value)'),st.indexOf('function cachedCatalog()'))+code+st.slice(st.indexOf('function productCard(p)'),st.indexOf('function renderProducts()'));
  const c={FOREST_CONFIG:{discordInvite:'x'},FALLBACK_IMG:'f',localStorage:{getItem:()=>'fr'}};vm.createContext(c);vm.runInContext(full.replace('const FALLBACK_IMG','var _f'),c);
  const card=vm.runInContext('productCard',c)({id:'bot',title:'Bot',price:'$15.00',inStock:true,icon:'bot',features:[],variants:[]});
  assert(card.includes('Ajouter au panneau')&&!card.includes('Buy Now')&&card.includes('data-action="buy"'),'label changed, behaviour (buy action) kept');
  const sold=vm.runInContext('productCard',c)({id:'bot',title:'Bot',price:'$15.00',inStock:false,icon:'bot',features:[],variants:[]});
  assert(sold.includes('Sold Out')&&sold.includes('disabled'));
  console.log('store.js Add-to-Panel label en/fr/ar + behaviour kept: OK');
}
