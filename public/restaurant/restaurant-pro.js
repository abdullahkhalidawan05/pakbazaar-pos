'use strict';
/* Progressive restaurant workspace: UI helpers, guarded requests and revision feed. */
let proPending=0,proLatency=0,proLastError='',proFeedCounts={queued:0,preparing:0,ready:0},proLastSync=0,proLastReceiptOwner='',proSound=false,proAudio=null,proUndo=null,proSearchTimer,proAppliedKey='';
const proRequests=new Map(),proFeedCache=new Map();
function proEl(id){return document.getElementById(id);}
function proRequestStatus(){const e=proEl('proRequestStatus');if(e){e.hidden=proPending===0;e.setAttribute('aria-busy',String(proPending>0));}}
api=function(url,body,method=body?'POST':'GET'){
 const owner=token,key=owner+'|'+method+'|'+url,quiet=url.startsWith('/api/restaurant/live')||url.startsWith('/api/restaurant/kitchen?');
 if(method==='GET'&&proRequests.has(key))return proRequests.get(key);
 const work=(async()=>{const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),method==='GET'?15000:30000);const start=performance.now();
 if(!quiet){proPending++;proRequestStatus();}
 try{
  let response;try{response=await fetch(url,{method,headers:{Authorization:'Bearer '+owner,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:controller.signal,cache:'no-store'});}catch(e){throw Error(e.name==='AbortError'?'Request timed out. For a payment, use Recover saved request before trying another sale.':'Connection interrupted. Your saved payment request can be recovered; do not charge again.');}
  let result;try{result=await response.json();}catch{throw Error('Unreadable server response. Check the deployment; recover any pending payment.');}
  if(owner!==token)throw Error('Account changed. Reopen this screen.');
  if(!response.ok){const error=Error(result.error||'Request failed');error.status=response.status;
   if(response.status===404&&url.startsWith('/api/restaurant/'))error.message='Restaurant API route missing. Upload the supplied routes/restaurant.js and check its server.js mount before the API 404 handler.';
   if(response.status===401){clearSession();location.replace('/');}throw error;
  }
  proLatency=Math.round(performance.now()-start);proLastError='';if(method!=='GET'){proFeedCache.clear();if(url==='/api/restaurant/checkout'){proUndo=null;proEl('proUndo').hidden=true;}}return result;
 }catch(e){if(owner===token)proLastError=e.message;throw e;}
 finally{clearTimeout(timer);if(!quiet){proPending=Math.max(0,proPending-1);proRequestStatus();}}
 })();
 if(method==='GET'){proRequests.set(key,work);work.finally(()=>{if(proRequests.get(key)===work)proRequests.delete(key);}).catch(()=>{});}return work;
};
const priorSetBusy=setBusy;
setBusy=function(value){priorSetBusy(value);const overlay=proEl('proSaveOverlay');if(overlay){overlay.hidden=!value;overlay.setAttribute('aria-busy',String(value));}if(value){proUndo=null;proEl('proUndo').hidden=true;}};
const priorClear=clearSession;
clearSession=function(){proFeedCache.clear();proAppliedKey='';proUndo=null;proLastReceiptOwner='';proFeedCounts={queued:0,preparing:0,ready:0};proLastSync=0;proSound=false;priorClear();};
const priorFinish=finishPaidOrder;
finishPaidOrder=async function(result){await priorFinish(result);proLastReceiptOwner=user?.shop_id||'';updateProChrome();};
const priorNew=newOrder;
newOrder=function(tableId=''){const before=JSON.stringify(cart);priorNew(tableId);if(JSON.stringify(cart)!==before)proUndo=null;};
function scheduleMenuSearch(input){clearTimeout(proSearchTimer);const value=input.value,caret=input.selectionStart;proSearchTimer=setTimeout(()=>{if(page!=='pos'||busy)return;search=value;render();const el=proEl('menuSearch');if(el){el.focus();el.setSelectionRange(caret,caret);}},100);}
function updateProChrome(){
 const boot=proEl('proBoot');if(boot&&user&&!loading)boot.hidden=true;
 const receipt=proEl('proLastReceipt');if(receipt)receipt.hidden=!(lastPaidOrder&&user?.shop_id===proLastReceiptOwner);
 const low=products.filter(p=>Number(p.stock)>0&&Number(p.stock)<=5).length;
 const count=proEl('proStockCount');if(count){count.textContent=String(low);count.closest('button').hidden=!user||low===0;}
 const mobileCart=proEl('proMobileCart');if(mobileCart){const lines=draftItems(),qty=lines.reduce((n,i)=>n+i.qty,0);mobileCart.hidden=!user||page!=='pos'||qty===0||dialog.open;if(qty){proEl('proMobileCartCount').textContent=qty+' items';proEl('proMobileCartTotal').textContent=(settings.currency||'PKR')+' '+quickTotals(lines,'Amount',0,settings.tax_rate).toFixed(2);}}
 const status=proEl('connection');if(status){status.dataset.state=!navigator.onLine?'offline':liveFailures?'retry':'online';}
 document.body.dataset.view=page;
 document.querySelectorAll('[data-pro-age]').forEach(el=>{const minutes=Math.max(0,Math.floor((Date.now()-Number(el.dataset.proAge))/60000));el.textContent=minutes<1?'Just now':minutes+' min';el.closest('.kitchen-ticket')?.classList.toggle('pro-overdue',minutes>=15);});
 const badge=proEl('proSyncSummary');if(badge)badge.textContent=proLastSync?'Updated '+new Date(proLastSync).toLocaleTimeString():'Connecting';
}
const priorRender=render;
render=function(){priorRender();updateProChrome();};
function proState(o){return o.status==='Paid'?o.kitchen_state:o.status==='Open'?'Queued':o.status;}
function proAudioTone(){if(!proSound||!proAudio)return;try{const osc=proAudio.createOscillator(),gain=proAudio.createGain();gain.gain.value=.06;osc.frequency.value=720;osc.connect(gain);gain.connect(proAudio.destination);osc.start();osc.stop(proAudio.currentTime+.16);}catch{}}
kitchen=function(){
 const queues=['Queued','Preparing','Ready'];const counts=[proFeedCounts.queued,proFeedCounts.preparing,proFeedCounts.ready];
 return heading('Kitchen board','Live preparation queue · tickets waiting 15+ minutes are highlighted.',button(proSound?'Sound on':'Enable sound','data-pro-sound aria-pressed="'+proSound+'"')+button('Full screen','data-pro-fullscreen'))+
 '<div class="pro-service-metrics">'+queues.map((s,i)=>'<article><span class="pro-state-dot state-'+s.toLowerCase()+'"></span><span>'+s+'</span><strong>'+Math.max(counts[i]||0,orders.filter(o=>proState(o)===s).length)+'</strong></article>').join('')+'</div><div class="fast-kitchen section">'+queues.map(s=>'<section class="column pro-column-'+s.toLowerCase()+'"><h2>'+s+' <span class="badge">'+orders.filter(o=>proState(o)===s).length+' on this page</span></h2>'+ (orders.some(o=>proState(o)===s)?orders.filter(o=>proState(o)===s).map(o=>'<article class="tile kitchen-ticket"><div class="split"><strong class="pro-ticket-no" title="'+esc(o.order_no)+'">'+esc(o.order_no)+'</strong><span class="pro-age" data-pro-age="'+new Date(o.created_at).getTime()+'"></span></div><div class="pro-ticket-meta"><span>'+esc(o.order_type)+'</span><span>'+esc(customerName(o))+'</span><span class="badge">'+(o.status==='Paid'?'Paid':'Unpaid check')+'</span></div><ul>'+o.items.map(i=>'<li><strong><span class="pro-qty">'+esc(i.qty)+'</span> '+esc(i.name)+'</strong>'+(i.note?'<p class="kitchen-note">'+esc(i.note)+'</p>':'')+'</li>').join('')+'</ul>'+(o.note?'<p class="kitchen-note">'+esc(o.note)+'</p>':'')+'<div class="print-actions">'+(o.status==='Paid'?paidKitchenActions(o):button('View / update','data-order="'+esc(o.id)+'"'))+button('Print slip','data-print-kitchen="'+esc(o.id)+'"')+'</div></article>').join(''):'<div class="pro-empty-column"><span aria-hidden="true">✓</span><p>No '+s.toLowerCase()+' tickets on this page</p></div>')+'</section>').join('')+'</div>'+pager();
};
pollRestaurant=async function(){
 if(liveRunning||!user||busy||loading||document.hidden||!navigator.onLine||(dialog.open&&page!=='kitchen')||!['overview','orders','kitchen','delivery','tables','pos'].includes(page))return;
 // Typing never blocks the kitchen refresh on another screen; the POS is not redrawn.
 if(page!=='pos'&&document.activeElement?.matches('input,select,textarea'))return;
 liveRunning=true;const owner=token,own=generation,view=page,requestedPage=pageNo;
 const feedView=view==='kitchen'?'kitchen':view==='delivery'?'delivery':view==='orders'&&filter!=='Active'?'orders':'active';
 const cacheKey=[owner,feedView,filter,pageNo].join('|'),known=proFeedCache.get(cacheKey);
 try{
  if(view==='kitchen'){
   // Use the same authoritative order list as the manual Refresh button.
   const result=await api('/api/restaurant/kitchen?page='+requestedPage);
   if(owner!==token||own!==generation||page!==view||requestedPage!==pageNo||busy||loading||!user)return;
   if(!Array.isArray(result.orders))throw Error('Kitchen response incomplete.');
   const signature=rows=>JSON.stringify(rows.map(o=>[o.id,o.version,o.status,o.kitchen_state]));
   const changed=signature(orders)!==signature(result.orders)||totalRows!==result.total;
   const previousIds=new Set(orders.map(o=>o.id));
   if(proAppliedKey===cacheKey&&result.orders.some(o=>!previousIds.has(o.id)))proAudioTone();
   orders=result.orders;totalRows=result.total;
   proFeedCounts={queued:0,preparing:0,ready:0};
   proAppliedKey=cacheKey;
   if(changed)render();
   proLastSync=Date.now();liveFailures=0;proEl('connection').textContent='Live · '+new Date(proLastSync).toLocaleTimeString();updateProChrome();
   return;
  }
  const q=new URLSearchParams({view:feedView,status:filter,page:String(pageNo),revision:known?.revision||''});const result=await api('/api/restaurant/live?'+q);
  if(owner!==token||own!==generation||view!==page||busy||loading||!user)return;
  if(!result.unchanged){proFeedCache.set(cacheKey,result);if(proFeedCache.size>32)proFeedCache.delete(proFeedCache.keys().next().value);}
  const snapshot=result.unchanged?known:result;
  if(snapshot&&(!result.unchanged||proAppliedKey!==cacheKey)){
   const result=snapshot;
   if(!Array.isArray(result.orders)||!Array.isArray(result.tables)||typeof result.revision!=='string')throw Error('Live response incomplete. Check restaurant deployment.');
   const oldIds=new Set(orders.map(o=>o.id));if(view==='kitchen'&&proAppliedKey===cacheKey&&proLastSync&&result.orders.some(o=>!oldIds.has(o.id)))proAudioTone();
   orders=result.orders;totalRows=result.total;pageNo=result.page;tables=result.tables;proFeedCounts=result.counts||proFeedCounts;
   proAppliedKey=cacheKey;
   if(view!=='pos')render();
  }
  proLastSync=Date.now();liveFailures=0;proEl('connection').textContent='Live · '+new Date(proLastSync).toLocaleTimeString();updateProChrome();
 }catch(e){if(owner===token&&user){liveFailures++;proEl('connection').textContent=e.status===404?'Backend update missing':'Reconnecting…';updateProChrome();}}
 finally{liveRunning=false;}
};
function showProHelp(){modal('Workspace shortcuts','<div class="pro-help-grid"><kbd>Ctrl + K</kbd><span>Search menu</span><kbd>F2</kbd><span>Start a new order</span><kbd>F8</kbd><span>Open payment</span><kbd>Esc</kbd><span>Close dialog</span></div><p class="form-hint">Kitchen checks run while visible and connected. Card payments require terminal approval.</p>',null);}
function showProHealth(){
 modal('Connection & deployment','<div id="proHealthResult" role="status"><span class="pro-spinner"></span> Checking restaurant backend…</div><p class="form-hint">This check does not create orders or payments. For pending payments, use Recover saved request.</p>',null);
 const target=proEl('proHealthResult');api('/api/restaurant/capabilities').then(data=>{if(!target.isConnected)return;target.replaceChildren();for(const text of ['Backend: '+data.version,'Network: '+(navigator.onLine?'Online':'Offline'),'Last request: '+proLatency+' ms','Required database updates: '+data.required_migrations.join(', '),'Last live update: '+(proLastSync?new Date(proLastSync).toLocaleTimeString():'Not received yet')]){const p=document.createElement('p');p.textContent=text;target.append(p);}if(proLastError){const p=document.createElement('p');p.textContent=proLastError;target.append(p);}}).catch(e=>{if(target.isConnected)target.textContent=e.message;});
}
function showProStock(){const rows=products.filter(p=>Number(p.stock)<=5);modal('Stock attention','<p class="form-hint">Five or fewer portions in the currently loaded catalog. Server rechecks availability when an order is saved.</p>'+rows.map(p=>'<div class="cart-line split"><strong>'+esc(p.name)+'</strong><span class="badge">'+esc(p.stock)+' portions</span></div>').join(''),null);}
document.addEventListener('click',e=>{
 const b=e.target.closest('button');if(!b||busy||!user)return;const id=b.dataset.remove;if(id&&cart[id]?.qty===1){proUndo={item:{...cart[id]},shop:user.shop_id,expires:Date.now()+6000};setTimeout(()=>{if(proUndo){proEl('proUndo').hidden=false;proEl('proUndoText').textContent=proUndo.item.name+' removed';}},0);}
},true);
document.addEventListener('click',async e=>{const b=e.target.closest('button');if(!b||busy||!user)return;const d=b.dataset;try{
 if('proCart'in d)document.querySelector('.fast-cart')?.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'});if('proHelp'in d)showProHelp();if('proHealth'in d)showProHealth();if('proStock'in d)showProStock();if('proLastReceipt'in d&&user.shop_id===proLastReceiptOwner)showPaidReceipt('customer');
 if('proUndo'in d){const saved=proUndo;if(!saved||saved.expires<Date.now()||saved.shop!==user.shop_id||pending())throw Error('Undo expired. Add the item from the menu.');const p=products.find(p=>p.id===saved.item.product_id);if(!p||!available(p)||Number(p.stock)<(cart[p.id]?.qty||0)+1)throw Error('This item is no longer available.');if(!cart[p.id])cart[p.id]=saved.item;else cart[p.id].qty++;proUndo=null;proEl('proUndo').hidden=true;render();}
 if('proSound'in d){if(proSound)proSound=false;else{const Audio=window.AudioContext||window.webkitAudioContext;if(!Audio)throw Error('Audio alerts are unavailable in this browser.');proAudio=proAudio||new Audio();await proAudio.resume();proSound=true;proAudioTone();}render();}
 if('proFullscreen'in d){if(document.fullscreenElement)await document.exitFullscreen();else if(document.documentElement.requestFullscreen)await document.documentElement.requestFullscreen();else throw Error('Use the browser full-screen option on this device.');}
 }catch(err){notify(err.message);}});
document.addEventListener('keydown',e=>{if(!user||busy||dialog.open)return;if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();if(page!=='pos'){go('pos');setTimeout(()=>proEl('menuSearch')?.focus(),100);}else proEl('menuSearch')?.focus();}if(e.key==='F2'){e.preventDefault();newOrder();}if(e.key==='F8'&&page==='pos'&&draftItems().length){e.preventDefault();quickCheckout();}});
window.addEventListener('offline',()=>{proEl('connection').textContent='Offline · reconnect to save';updateProChrome();});
setInterval(()=>{updateProChrome();if(proUndo&&proUndo.expires<Date.now()){proUndo=null;proEl('proUndo').hidden=true;}},1000);
// Boot failures should remain visible rather than leaving a spinner forever.
setTimeout(()=>{if(!user&&proEl('proBoot'))proEl('proBoot').hidden=true;},15000);
new MutationObserver(updateProChrome).observe(proEl('app'),{childList:true});
// Fast service screens check every two seconds; idle POS/table screens every five.
scheduleLive=function(){clearTimeout(liveTimer);const base=document.hidden?15000:['kitchen','orders','delivery'].includes(page)?2000:5000;liveTimer=setTimeout(async()=>{await pollRestaurant();scheduleLive();},Math.min(15000,base*Math.pow(2,Math.min(liveFailures,3))));};scheduleLive();
