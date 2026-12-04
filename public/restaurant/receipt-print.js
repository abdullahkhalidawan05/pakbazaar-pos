/* Restaurant thermal layout patch; load after app.js. No billing or settings writes. */
(() => {
 'use strict';
 const css=document.createElement('style');css.id='restaurant-thermal-layout';
 css.textContent=`
 .receipt-preview{box-sizing:border-box;width:var(--thermal-content,72mm);max-width:100%;margin:12px auto;padding:0;font:var(--thermal-font-size,11px)/1.4 var(--thermal-font,monospace);color:#000;background:#fff;overflow-wrap:anywhere}
 .receipt-preview table,#print-slip table{width:100%;table-layout:fixed;white-space:normal;border-collapse:collapse;font:inherit}
 .receipt-preview th,.receipt-preview td{padding:1mm .5mm;white-space:normal;vertical-align:top;overflow-wrap:anywhere}
 .receipt-preview th:first-child,.receipt-preview td:first-child{width:7mm}
 .receipt-preview th:last-child:not(:nth-child(2)),.receipt-preview td:last-child:not(:nth-child(2)){width:20mm;text-align:right}
 .receipt-preview h1{font-size:15px;line-height:1.25;letter-spacing:0;overflow-wrap:anywhere;text-align:var(--thermal-align,center)}
 .receipt-preview .slip-total{text-align:right}.receipt-preview .footer{text-align:center}
 @media print{
 @page{margin:0}
 html,body.printing-slip{margin:0!important;padding:0!important;min-width:0!important;background:#fff!important}
 body.printing-slip #print-slip{display:block!important;box-sizing:border-box!important;width:var(--thermal-content,72mm)!important;max-width:100%!important;margin:0!important;padding:0!important;font:var(--thermal-font-size,11px)/1.4 var(--thermal-font,monospace)!important;overflow-wrap:anywhere}
 #print-slip table{min-width:0!important;max-width:100%!important}
 #print-slip th,#print-slip td{padding:1mm .5mm!important;vertical-align:top;white-space:normal!important;overflow-wrap:anywhere!important;word-break:normal}
 #print-slip th:first-child,#print-slip td:first-child{width:7mm!important}
 #print-slip th:nth-child(3),#print-slip td:nth-child(3){width:20mm!important;text-align:right;white-space:normal!important}
 #print-slip h1{font-size:15px!important;line-height:1.25!important;letter-spacing:0;text-align:var(--thermal-align,center);overflow-wrap:anywhere}
 #print-slip p{max-width:100%;overflow-wrap:anywhere}#print-slip tr{break-inside:avoid}
 }`;
 document.head.append(css);
 function configure(){
   const s=typeof settings==='object'&&settings?settings:{};
   const narrow=String(s.receipt_width).replace(/\s/g,'')==='58mm';
   const size=Math.min(narrow?11:14,Math.max(9,Number(s.receipt_font_size)||11));
   const slip=document.getElementById('print-slip');
   const preview=document.querySelector('.receipt-preview');
   for(const el of [slip,preview])if(el){
     el.style.setProperty('--thermal-content',narrow?'48mm':'72mm');
     el.style.setProperty('--paper',narrow?'48mm':'72mm');
     el.style.setProperty('--thermal-font-size',size+'px');
     el.style.setProperty('--thermal-font',s.receipt_font==='Sans'?'Arial,sans-serif':'monospace');
     el.style.setProperty('--thermal-align',s.receipt_header_align==='left'?'left':'center');
   }
 }
 if(typeof printPreview==='function'){
   const original=printPreview;
   printPreview=function(...args){const result=original.apply(this,args);configure();return result;};
 }
 window.addEventListener('beforeprint',configure);
})();
