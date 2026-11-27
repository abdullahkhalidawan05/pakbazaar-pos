'use strict';
// Direct POS sales use the established atomic /api/sales route, never restaurant statuses.
let lastQuickSale=null;
function quickTotals(lines,type,value,taxRate){
 const sub=Math.round(lines.reduce((sum,i)=>sum+Number(i.price)*i.qty,0)*100);
 if(!Number.isFinite(value)||value<0||(type==='Percent'&&value>100))throw Error('Enter a valid discount.');
 const discount=type==='Percent'?Math.round(sub*value/100):Math.round(value*100);
 if(discount>sub)throw Error('Discount cannot exceed the subtotal.');
 const net=sub-discount;return (net+Math.round(net*Number(taxRate||0)/100))/100;
}
function quickCheckout(){
 if(draft||!quickSaleMode)throw Error('Finish the saved table order through its order payment screen.');
 const lines=draftItems().map(i=>({...i}));if(!lines.length)throw Error('Add a menu item first.');if(pending())throw Error('Recover the earlier action before making a new sale.');
 const due=quickTotals(lines,'Amount',0,settings.tax_rate);
 modal('Quick Sale · Checkout',select('Payment method','payment_method',['Cash','Card','Credit'].map(v=>[v,v]),'Cash')+select('Discount type','discount_type',[['Amount','Amount'],['Percent','Percent']],'Amount')+field('Discount','discount_value',0,'type="number" min="0" step="0.01" required')+'<p id="quickDue" class="quick-due" role="status"></p>'+field('Cash received','tendered_amount',due.toFixed(2),'type="number" min="0" step="0.01" inputmode="decimal" required')+button('Exact amount','data-quick-exact')+select('Credit customer','customer_id',[['','Choose customer'],...customers.map(c=>[String(c.id),c.name])],'')+'<p class="form-hint">Completing this bill saves a sale and deducts portions immediately. No pending restaurant order is created.</p>',async f=>{
 const total=quickTotals(lines,f.discount_type,Number(f.discount_value),settings.tax_rate);
 if(f.payment_method==='Cash'&&(f.tendered_amount===''||!Number.isFinite(Number(f.tendered_amount))||Number(f.tendered_amount)<total))throw Error('Cash received must cover the total.');
 if(f.payment_method==='Credit'&&!f.customer_id)throw Error('Select a customer for credit.');
 const body={request_id:crypto.randomUUID(),sale_type:'Retail',payment_method:f.payment_method,items:lines.map(i=>({product_id:i.product_id,qty:i.qty,tier:'Retail',price_override:Number(i.price)})),discount_type:f.discount_type,discount_value:Number(f.discount_value),tendered_amount:f.payment_method==='Cash'?Number(f.tendered_amount):null,customer_id:f.payment_method==='Credit'?Number(f.customer_id):null};
 const context={items:lines,currency:settings.currency};const result=await mutate('/api/sales',body,'POST',false,context);await finishQuickSale(result,context);
 },'Complete Sale & Generate Bill');
 const form=$('#dialog form');
 function update(){const m=form.elements.payment_method.value;form.elements.tendered_amount.closest('label').hidden=m!=='Cash';form.elements.tendered_amount.required=m==='Cash';$('[data-quick-exact]').hidden=m!=='Cash';form.elements.customer_id.closest('label').hidden=m!=='Credit';form.elements.customer_id.required=m==='Credit';try{$('#quickDue').textContent='Total due: '+settings.currency+' '+quickTotals(lines,form.elements.discount_type.value,Number(form.elements.discount_value.value),settings.tax_rate).toFixed(2);}catch(e){$('#quickDue').textContent=e.message;}}
 form.addEventListener('input',update);form.addEventListener('change',update);$('[data-quick-exact]').onclick=()=>{try{form.elements.tendered_amount.value=quickTotals(lines,form.elements.discount_type.value,Number(form.elements.discount_value.value),settings.tax_rate).toFixed(2);}catch(e){$('#formError').textContent=e.message;}};update();
}
async function finishQuickSale(result,context){
 // A received successful response is the commit point; refresh errors must never
 // make an already saved sale look unconfirmed or offer a fresh duplicate sale.
 if(!result?.sale)throw Error('Sale response is missing. Check Sales history before retrying.');
 const sale=result.sale,items=result.items||sale.sale_items||[];
 const snapshot=context?.items||items.map(i=>({product_id:i.product_id,name:i.product_name||i.name,qty:i.qty,price:Number(i.price),note:''}));
 lastQuickSale={sale,items,order:{order_no:sale.receipt_no,order_type:'Quick sale',status:'Paid',currency:sale.currency,customer_name:sale.customer_name||'Walk-in',created_at:sale.created_at,items:snapshot,note:''}};
 cart={};draft=null;chosenTable='';quickSaleMode=true;dialog.close();
 if(page==='pos')render();await refresh(true);showQuickReceipt('customer');notice('Sale saved. Bill is ready to print.');
}
function showQuickReceipt(type){if(!lastQuickSale)return;const {sale,items,order}=lastQuickSale;printPreview(order,type,type==='customer'?sale:null,type==='customer'?items:null);
 // Kitchen printing is optional, with notes retained in this session snapshot;
 // it does not create an active kitchen order or affect sales/stock a second time.
 const actions=document.createElement('div');actions.className='print-actions';actions.innerHTML=button('Customer receipt','data-quick-receipt="customer"')+button('Kitchen ticket (optional)','data-quick-receipt="kitchen"');$('#dialog form').append(actions);
}
document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b||b.disabled||busy||!user)return;const d=b.dataset;try{
 if(d.saleMode){if(draft&&d.saleMode==='quick')throw Error('This is a saved order. Finish or cancel it before using Quick Sale.');quickSaleMode=d.saleMode==='quick';render();}
 if('quickCheckout'in d)quickCheckout();if(d.quickReceipt)showQuickReceipt(d.quickReceipt);
 }catch(err){notice(err.message,true);}});
