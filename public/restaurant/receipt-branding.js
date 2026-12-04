/* Load after app.js and receipt-print.js. Reference branding only; no fiscal submission. */
(() => {
 'use strict';
 const defaultQR='/restaurant/reference-qr.svg';
 const safeImage=v=>typeof v==='string'&&/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(v)?v:'';
 const storageKey=()=>user?.shop_id?'restaurant-receipt-branding-v1:'+user.shop_id:null;
 function config(){try{return JSON.parse(localStorage.getItem(storageKey())||'{}')||{};}catch{return {};}}
 const image=(src,cls,alt)=>'<img class="'+cls+'" src="'+esc(src)+'" alt="'+alt+'">';
 const line=(label,value,cls='')=>'<div class="rr-row '+cls+'"><span>'+esc(label)+'</span><span>'+value+'</span></div>';
 const style=document.createElement('style');style.textContent=`
 .rr-head,.rr-footer,.rr-qr{text-align:center}.rr-logo{display:block;max-width:22mm;max-height:22mm;margin:2mm auto;object-fit:contain}.rr-head h1{margin:1mm 0!important}.rr-order{font-size:16px;font-weight:800;text-align:center;margin:4mm 0!important}.rr-rule{border:0;border-top:1px dashed #000;margin:2mm 0}.rr-row{display:flex;justify-content:space-between;gap:2mm;margin:.6mm 0}.rr-row>span{min-width:0;overflow-wrap:anywhere}.rr-row>span:last-child{text-align:right}.rr-total{font-size:14px;font-weight:bold}.rr-items{table-layout:fixed!important}.rr-items th:first-child,.rr-items td:first-child{width:auto!important}.rr-items th:nth-child(2),.rr-items td:nth-child(2){width:7mm!important;text-align:center}.rr-items th:nth-child(3),.rr-items td:nth-child(3){width:12mm!important;text-align:right}.rr-items th:nth-child(4),.rr-items td:nth-child(4){width:14mm!important;text-align:right}.rr-qr img{display:block;width:27mm;height:27mm;object-fit:contain;margin:3mm auto 1mm;image-rendering:pixelated}.rr-qr p{font-size:9px;line-height:1.3}.rr-preview{border:1px solid #ddd;padding:3mm!important}.rr-preview p,#print-slip p{margin:1mm 0}.rr-footnote{margin-top:3mm!important}.rr-file{font-size:12px}.rr-photo{max-width:100px;max-height:100px}
 @media print{.rr-preview{border:0!important;padding:0!important}#print-slip .rr-items th:first-child,#print-slip .rr-items td:first-child{width:auto!important}#print-slip .rr-items th:nth-child(3),#print-slip .rr-items td:nth-child(3){width:12mm!important}#print-slip .rr-items th:nth-child(4),#print-slip .rr-items td:nth-child(4){width:14mm!important}}
 `;document.head.append(style);
 function amounts(v,c){return money(v,c);}
 const previous=printPreview;
 printPreview=function(o,type,sale=null,items=null){
   previous(o,type,sale,items);
   const kitchen=type==='kitchen',paid=!!sale,s=paid?sale:o,c=s.currency||settings.currency||'PKR',cfg=config();
   const rows=(paid?(items||sale.sale_items||[]):o.items)||[];
   const table=tables.find(t=>t.id===o.table_id)?.name||o.table_name||'';
   const name=settings.store_name||user?.shop_name||'Restaurant';
   const cash=v=>Number(v||0).toLocaleString('en-PK',{minimumFractionDigits:2,maximumFractionDigits:2});
   let html='<div class="rr-head">'+(!kitchen&&safeImage(cfg.logo)?image(cfg.logo,'rr-logo','Restaurant logo'):'')+'<h1>'+esc(name)+'</h1>';
   if(!kitchen){if(settings.tagline)html+='<p>'+esc(settings.tagline)+'</p>';if(settings.receipt_show_address!==false&&settings.address)html+='<p>'+esc(settings.address)+'</p>';if(settings.receipt_show_phone!==false&&settings.phone)html+='<p>'+esc(settings.phone)+'</p>';if(settings.tax_id)html+='<p>NTN / Registration: '+esc(settings.tax_id)+'</p>';}
   html+='</div><p class="rr-order">ORDER NO: '+esc(o.order_no||s.receipt_no||'—')+'</p>';
   html+='<p><strong>'+(kitchen?'KITCHEN TICKET':paid?'CUSTOMER RECEIPT':'UNPAID CUSTOMER BILL')+'</strong></p>';
   if(paid&&!kitchen)html+='<p>Invoice: '+esc(s.receipt_no)+'</p>';
   html+='<p>'+esc(date(s.created_at))+'</p>'+(table?'<p><strong>Table: '+esc(table)+'</strong></p>':'')+'<p>'+esc(o.order_type||'Restaurant sale')+' · '+esc(customerName(o))+'</p>';
   if(o.note)html+='<p><strong>'+esc(o.note)+'</strong></p>';
   if(o.order_type==='Delivery')html+='<p>'+esc(o.delivery_address||'')+' '+esc(o.customer_phone||'')+'</p>';
   html+='<hr class="rr-rule"><table class="rr-items"><thead><tr><th>Item</th><th>Qty</th>'+(!kitchen?'<th>Unit</th><th>Total</th>':'')+'</tr></thead><tbody>';
   for(const i of rows){const price=i.price??i.unit_price,total=i.line_total??(price!=null?Number(price)*Number(i.qty):null);html+='<tr><td>'+esc(i.name||i.product_name||'Item')+(i.note?'<br>'+esc(i.note):'')+'</td><td>'+esc(i.qty)+'</td>'+(!kitchen?'<td>'+(price==null?'—':esc(cash(price)))+'</td><td>'+(total==null?'—':esc(cash(total)))+'</td>':'')+'</tr>';}
   html+='</tbody></table><hr class="rr-rule">';
   if(!kitchen){html+=line(Number(s.discount_amount)>0?'Subtotal after discount':'Subtotal',amounts(s.subtotal,c));if(Number(s.discount_amount)>0)html+=line('Discount applied',amounts(s.discount_amount,c));html+=line('Tax',amounts(s.tax,c))+line('TOTAL',amounts(s.total,c),'rr-total');if(paid){html+=line('Payment',esc(s.payment_method));if(s.tendered_amount!=null)html+=line('Received',amounts(s.tendered_amount,c))+line('Change',amounts(s.change_amount,c));}else html+='<p><strong>Not a payment receipt</strong></p>';
     if(paid&&cfg.showQR!==false)html+='<div class="rr-qr">'+image(safeImage(cfg.qr)||defaultQR,'','Reference QR code')+'<p><strong>REFERENCE QR</strong><br>FBR integration pending<br>Not an FBR verification QR</p></div>';
     if(settings.footer)html+='<p class="rr-footer rr-footnote">'+esc(settings.footer)+'</p>';
   }
   if(o.status==='Cancelled')html+='<p><strong>CANCELLED ORDER</strong></p>';
   document.querySelector('.receipt-preview').innerHTML=html;document.querySelector('.receipt-preview').classList.add('rr-preview');document.getElementById('print-slip').innerHTML=html;
   const printButton=document.querySelector('[data-print-ready]');if(printButton){printButton.disabled=true;const imgs=[...document.querySelector('.receipt-preview').querySelectorAll('img'),...document.getElementById('print-slip').querySelectorAll('img')];Promise.all(imgs.map(im=>im.decode().catch(()=>{}))).then(()=>{printButton.disabled=false;});}
 };
 async function readImage(file){
   if(!file||!file.size)return null;
   if(file.size>2*1024*1024)throw Error('Choose an image under 2 MB.');
   if(!['image/png','image/jpeg','image/webp'].includes(file.type))throw Error('Use PNG, JPG or WebP.');
   const url=await new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(r.result);r.onerror=no;r.readAsDataURL(file);});
   const im=new Image();im.src=url;await im.decode();if(im.width>4096||im.height>4096)throw Error('Use an image no larger than 4096 × 4096.');
   const canvas=document.createElement('canvas'),scale=Math.min(1,600/Math.max(im.width,im.height));canvas.width=Math.max(1,Math.round(im.width*scale));canvas.height=Math.max(1,Math.round(im.height*scale));const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.imageSmoothingEnabled=false;ctx.drawImage(im,0,0,canvas.width,canvas.height);return canvas.toDataURL('image/png');
 }
 function openEditor(){
   if(!user?.shop_id)throw Error('Sign in to your restaurant first.');const cfg=config(),shop=user.shop_id;
   modal('Receipt name, logo & reference QR',field('Restaurant name','store_name',settings.store_name||user.shop_name,'required maxlength="100"')+'<label>Logo image<input name="rr_logo" type="file" accept="image/png,image/jpeg,image/webp"></label>'+select('Existing logo','rr_remove_logo',[['keep','Keep'],['remove','Remove']],'keep')+'<label>Replace reference QR image<input name="rr_qr" type="file" accept="image/png,image/jpeg,image/webp"></label>'+select('QR image','rr_reset_qr',[['keep','Keep current'],['reset','Reset to sample reference QR']],'keep')+select('Show reference QR on paid receipts','rr_show_qr',[['yes','Yes'],['no','No']],cfg.showQR===false?'no':'yes')+'<p class="form-hint">Name is saved to your restaurant account. Logo and reference QR are saved for this shop in this browser only; configure them separately on each device. This is a reference layout, not live FBR integration. Upload a clear QR image with its white border.</p>',async f=>{
     if(user?.shop_id!==shop)throw Error('Restaurant changed. Reopen settings.');const form=document.querySelector('#dialog form'),next={...cfg};
     if(f.rr_remove_logo==='remove')delete next.logo;if(f.rr_reset_qr==='reset')delete next.qr;
     const logo=await readImage(form.elements.rr_logo.files[0]),qr=await readImage(form.elements.rr_qr.files[0]);if(logo)next.logo=logo;if(qr)next.qr=qr;next.showQR=f.rr_show_qr==='yes';
     const name=f.store_name.trim();if(!name)throw Error('Enter the restaurant name.');
     // Check local capacity before changing the account name.
     const key=storageKey(),old=localStorage.getItem(key);localStorage.setItem(key,JSON.stringify(next));
     try{if(name!==(settings.store_name||user.shop_name)){if(typeof patchRestaurantSettings==='function')await patchRestaurantSettings({store_name:name});else await api('/api/settings',{method:'PATCH',body:JSON.stringify({store_name:name})});settings={...settings,store_name:name};if(typeof applyRestaurantName==='function')applyRestaurantName();}}catch(e){if(old===null)localStorage.removeItem(key);else localStorage.setItem(key,old);throw e;}
     dialog.close();notice('Receipt branding saved. Reopen a receipt to see changes.');
   },'Save receipt design');
 }
 const mount=()=>{if(!user?.shop_id||document.getElementById('rrBrandingButton'))return;const host=document.querySelector('.header-actions');if(!host)return;const b=document.createElement('button');b.id='rrBrandingButton';b.className='btn';b.type='button';b.textContent='Receipt design';b.onclick=()=>{try{openEditor();}catch(e){notice(e.message,true);}};host.append(b);};
 new MutationObserver(mount).observe(document.getElementById('app'),{childList:true,subtree:true});mount();
})();
