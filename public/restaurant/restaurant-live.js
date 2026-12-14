'use strict';
/* Restaurant pay-at-order POS and automatic, scoped kitchen refresh. */
let lastPaidOrder=null,liveTimer=null,liveRunning=false,liveFailures=0,lastLiveFingerprint='';
const legacyOrderFlow=orderFlow,legacyNewOrder=newOrder;
function paidKitchenActions(o){
 if(o.status!=='Paid'||!o.kitchen_state||o.kitchen_state==='Legacy')return '';
 const next={Queued:'Preparing',Preparing:'Ready',Ready:'Served'}[o.kitchen_state];
 return '<span class="badge">Paid · '+esc(o.kitchen_state)+'</span>'+(next?button(next==='Served'?'Handed over':'Mark '+next,'data-paid-kitchen="'+esc(o.id)+'" data-version="'+o.version+'" data-state="'+next+'"',true):'');
}
const oldShowOrder=showOrder;
showOrder=function(o){oldShowOrder(o);if(o.status==='Paid'&&o.kitchen_state&&o.kitchen_state!=='Legacy'){const actions=document.createElement('div');actions.className='print-actions';actions.innerHTML=paidKitchenActions(o);dialog.querySelector('form').append(actions);}};
async function advanceKitchen(id,state,version){
 await mutate('/api/restaurant/orders/'+id+'/kitchen',{version,state});lastLiveFingerprint='';if(dialog.open)dialog.close();await refresh();
}
newOrder=function(tableId=''){legacyNewOrder(tableId);if(!draft){quickSaleMode=true;if(page==='pos')render();}};
let selectedCategory='';
orderFlow=function(){
 if(draft)return legacyOrderFlow();
 const query=search.trim().toLowerCase(),categories=[...new Set(products.map(p=>p.category||'Other'))].sort();
 const list=products.filter(p=>(!selectedCategory||(selectedCategory==='@deals'?window.restaurantMenuKind?.(p)==='combo':(p.category||'Other')===selectedCategory))&&(!query||(p.name+' '+p.category+' '+(p.barcode||'')).toLowerCase().includes(query)));
 const lines=draftItems(),sub=lines.reduce((n,i)=>n+i.price*i.qty,0),rate=Number(settings.tax_rate||0),total=quickTotals(lines,'Amount',0,rate);
 return heading('Take an order','Choose food, collect payment, then send to the kitchen.', '<a class="btn" href="#kitchen">Kitchen display</a>')+
 '<div class="fast-pos"><section class="fast-menu"><div class="toolbar"><input id="menuSearch" type="search" placeholder="Search items or scan a barcode" value="'+esc(search)+'" aria-label="Search menu"><span class="badge">'+products.length+' menu items</span></div><div class="fast-categories">'+button('All items','data-fast-category=""',!selectedCategory)+button('Deals & combos','data-fast-category="@deals"',selectedCategory==='@deals')+categories.map(c=>button(esc(c),'data-fast-category="'+esc(c)+'"',selectedCategory===c)).join('')+'</div><div class="fast-products">'+list.map(p=>'<div style="display:grid;gap:5px"><button type="button" class="fast-product" data-add="'+p.id+'" '+(!available(p)?'disabled':'')+'><span class="fast-product-icon" aria-hidden="true">'+esc(p.emoji||'🍽')+'</span><small>'+esc(p.category)+'</small><strong>'+esc(p.name)+'</strong><b>'+money(p.retail_price)+'</b><span>'+(!available(p)?'Unavailable':esc(p.stock)+' portions')+'</span></button>'+(window.restaurantMenuKind?.(p)==='addon'?'':button('Customize','data-menu-pick="'+p.id+'" '+(!available(p)?'disabled':'')))+'</div>').join('')+'</div>'+(list.length?'':'<p class="empty">No matching items.</p>')+'</section><section class="panel fast-cart"><div class="split"><h2>Current order</h2>'+button('Clear','data-new '+(!lines.length?'disabled':''))+'</div><p class="form-hint">'+(chosenTable?'Table selected · ':'')+'Payment is collected before preparation.</p><div class="fast-lines">'+lines.map(i=>'<div class="cart-line"><div class="split"><strong>'+esc(i.name)+'</strong><strong>'+money(i.qty*i.price)+'</strong></div><div class="qty">'+button('−','data-remove="'+i.product_id+'" aria-label="Remove one '+esc(i.name)+'"')+'<b>'+i.qty+'</b>'+button('+','data-add="'+i.product_id+'" aria-label="Add one '+esc(i.name)+'"')+'</div><input class="line-note" data-line-note="'+i.product_id+'" maxlength="500" placeholder="Kitchen instructions" aria-label="Instructions for '+esc(i.name)+'" value="'+esc(i.note)+'"></div>').join('')+(lines.length?'':'<p class="empty">Select a menu item to start.</p>')+'</div><div class="fast-summary"><div class="split"><span>Subtotal</span><span>'+money(sub)+'</span></div><div class="split"><span>Tax '+rate+'%</span><span>'+money(total-sub)+'</span></div><div class="split fast-total"><strong>Total</strong><strong>'+money(total)+'</strong></div>'+button('Collect payment & send to kitchen','data-quick-checkout '+(!lines.length?'disabled':''),true)+'<p class="form-hint">Discounts and order details on the next screen.</p></div></section></div>';
};
quickCheckout=function(){
 if(draft)return reviewOrder();const lines=draftItems().map(i=>({...i}));if(!lines.length)throw Error('Add food first.');if(pending())throw Error('Recover the earlier saved request first.');
 const initial=quickTotals(lines,'Amount',0,settings.tax_rate),eligible=tables.filter(t=>!t.active_order_id);
 modal('Payment & kitchen order',select('Order type','order_type',['Takeaway','Dine-in','Delivery'].map(t=>[t,t]),chosenTable?'Dine-in':'Takeaway')+select('Table','table_id',[['','Choose table'],...eligible.map(t=>[t.id,t.name])],chosenTable)+field('Customer name (optional)','customer_name','','maxlength="150"')+field('Phone (optional)','customer_phone','','maxlength="50"')+note('Delivery address','delivery_address')+note('Kitchen order note','note')+select('Payment method','payment_method',[['Cash','Cash'],['Card','Card']],'Cash')+select('Discount type','discount_type',[['Amount','Amount'],['Percent','Percent']],'Amount')+field('Discount','discount_value',0,'type="number" min="0" step="0.01" required')+'<p id="quickDue" class="quick-due" role="status"></p>'+field('Cash received','tendered_amount',initial.toFixed(2),'type="number" min="0" step="0.01" inputmode="decimal" required')+button('Exact amount','data-live-exact')+'<label id="cardConfirmation" hidden><input type="checkbox" name="card_confirmed"> Card terminal has approved this payment</label><p class="form-hint">Saving records payment and a kitchen ticket together. Card approval happens on your separate payment terminal.</p>',async f=>{
   const total=quickTotals(lines,f.discount_type,Number(f.discount_value),settings.tax_rate);
   if(f.payment_method==='Cash'&&(!Number.isFinite(Number(f.tendered_amount))||f.tendered_amount===''||Number(f.tendered_amount)<total))throw Error('Received cash must cover the total.');
   if(f.payment_method==='Card'&&!f.card_confirmed)throw Error('Confirm approval on the card terminal.');
   const body={request_id:crypto.randomUUID(),order_type:f.order_type,table_id:f.order_type==='Dine-in'?f.table_id||null:null,customer_name:f.customer_name,customer_phone:f.customer_phone,note:f.note,delivery_address:f.order_type==='Delivery'?f.delivery_address:'',order_source:'Staff',items:lines.map(i=>({product_id:i.product_id,qty:i.qty,note:i.note||''})),payment_method:f.payment_method,tendered_amount:f.payment_method==='Cash'?Number(f.tendered_amount):null,discount_type:f.discount_type,discount_value:Number(f.discount_value)};
   const result=await mutate('/api/restaurant/checkout',body);await finishPaidOrder(result);
 },'Confirm payment & send order');
 const form=dialog.querySelector('form');
 function update(){const e=form.elements,dine=e.order_type.value==='Dine-in',delivery=e.order_type.value==='Delivery',cash=e.payment_method.value==='Cash';e.table_id.closest('label').hidden=!dine;e.table_id.required=dine;e.delivery_address.closest('label').hidden=!delivery;e.delivery_address.required=delivery;e.tendered_amount.closest('label').hidden=!cash;e.tendered_amount.required=cash;dialog.querySelector('[data-live-exact]').hidden=!cash;dialog.querySelector('#cardConfirmation').hidden=cash;e.card_confirmed.required=!cash;try{dialog.querySelector('#quickDue').textContent='Amount due: '+settings.currency+' '+quickTotals(lines,e.discount_type.value,Number(e.discount_value.value),settings.tax_rate).toFixed(2);}catch(err){dialog.querySelector('#quickDue').textContent=err.message;}}
 form.addEventListener('input',update);form.addEventListener('change',update);dialog.querySelector('[data-live-exact]').onclick=()=>{try{form.elements.tendered_amount.value=quickTotals(lines,form.elements.discount_type.value,Number(form.elements.discount_value.value),settings.tax_rate).toFixed(2);}catch(e){$('#formError').textContent=e.message;}};update();
};
async function finishPaidOrder(result){
 if(!result?.sale||!result?.order)throw Error('Incomplete checkout response. Check Orders before making another payment.');
 lastPaidOrder=result;cart={};draft=null;chosenTable='';quickSaleMode=true;search='';lastLiveFingerprint='';dialog.close();if(page==='pos')render();showPaidReceipt('customer');notice('Payment saved. Order '+result.order.order_no+' was sent to the kitchen.');
 // Receipt appears immediately; resource refresh runs without holding up printing.
 void refresh().then(()=>{}).catch(()=>{});
 try{new BroadcastChannel('restaurant-live').postMessage({type:'changed'});}catch{}
}
function showPaidReceipt(type){
 if(!lastPaidOrder)return;const r=lastPaidOrder;printPreview(r.order,type,type==='customer'?r.sale:null,type==='customer'?(r.items||r.sale.sale_items):null);
 const actions=document.createElement('div');actions.className='print-actions';actions.innerHTML=button('Paid customer receipt','data-paid-receipt="customer"')+button('Kitchen slip','data-paid-receipt="kitchen"');dialog.querySelector('form').append(actions);
}
kitchen=function(){
 const state=o=>o.status==='Paid'?o.kitchen_state:o.status==='Open'?'Queued':o.status;
 return heading('Kitchen display','New tickets and preparation status update automatically every 2 seconds.','<span class="badge">Auto update ON</span>')+'<div class="fast-kitchen section">'+['Queued','Preparing','Ready'].map(s=>'<section class="column"><h2>'+s+' <span class="badge">'+orders.filter(o=>state(o)===s).length+'</span></h2>'+orders.filter(o=>state(o)===s).map(o=>'<article class="tile kitchen-ticket"><div class="split"><strong>'+esc(o.order_no)+'</strong><span class="badge">'+(o.status==='Paid'?'Paid':'Legacy unpaid')+'</span></div><p>'+esc(o.order_type)+' · '+esc(customerName(o))+'</p><small>'+esc(date(o.created_at))+'</small><ul>'+o.items.map(i=>'<li><strong>'+esc(i.qty)+' × '+esc(i.name)+'</strong>'+(i.note?'<p class="kitchen-note">'+esc(i.note)+'</p>':'')+'</li>').join('')+'</ul>'+(o.note?'<p class="kitchen-note">'+esc(o.note)+'</p>':'')+'<div class="print-actions">'+(o.status==='Paid'?paidKitchenActions(o):button('View / update','data-order="'+esc(o.id)+'"'))+button('Print kitchen slip','data-print-kitchen="'+esc(o.id)+'"')+'</div></article>').join('')+'</section>').join('')+'</div>'+pager();
};
async function pollRestaurant(){
 if(liveRunning||!user||busy||loading||document.hidden||!navigator.onLine||dialog.open||!['overview','orders','kitchen','delivery','tables','pos'].includes(page))return;
 if(document.activeElement?.matches('input,select,textarea'))return;
 liveRunning=true;const owner=token,ownGeneration=generation,view=page;
 try{
   let url=view==='delivery'?'/api/restaurant/deliveries?page='+pageNo:view==='orders'&&filter!=='Active'?'/api/restaurant/orders?'+new URLSearchParams({status:filter,page:String(pageNo)}):'/api/restaurant/kitchen?page='+pageNo;
   const result=await api(url);if(owner!==token||ownGeneration!==generation||view!==page||busy||loading||!user)return;
   const fingerprint=JSON.stringify([view,filter,pageNo,result.orders.map(o=>[o.id,o.version]),result.total]);
   if(fingerprint!==lastLiveFingerprint){orders=result.orders;totalRows=result.total;pageNo=result.page;lastLiveFingerprint=fingerprint;if(view!=='pos'&&view!=='tables')render();}
   if(view==='tables'||view==='pos'){const next=await api('/api/restaurant/tables');if(owner===token&&ownGeneration===generation&&view===page&&!busy&&!loading){const changed=JSON.stringify(next)!==JSON.stringify(tables);tables=next;if(changed&&view==='tables')render();}}
   liveFailures=0;$('#connection').textContent='Live · '+new Date().toLocaleTimeString();
 }catch(e){if(owner===token&&user){liveFailures++;$('#connection').textContent='Reconnecting…';}}
 finally{liveRunning=false;}
}
function scheduleLive(){clearTimeout(liveTimer);liveTimer=setTimeout(async()=>{await pollRestaurant();scheduleLive();},Math.min(15000,2000*Math.pow(2,Math.min(liveFailures,3))));}
scheduleLive();window.addEventListener('online',()=>{liveFailures=0;void pollRestaurant();});document.addEventListener('visibilitychange',()=>{if(!document.hidden)void pollRestaurant();});
try{const channel=new BroadcastChannel('restaurant-live');channel.onmessage=()=>void pollRestaurant();}catch{}
document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b||busy||!user)return;try{if('fastCategory'in b.dataset){selectedCategory=b.dataset.fastCategory;render();}if(b.dataset.paidReceipt)showPaidReceipt(b.dataset.paidReceipt);}catch(err){notice(err.message,true);}});
