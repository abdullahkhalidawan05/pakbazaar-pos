(() => {
  'use strict';

  const restaurant = location.pathname.startsWith('/restaurant');
  const endpoint = '/api/document-prefixes';

  function sessionToken() {
    return restaurant ? token : authToken;
  }

  async function request(path = '', body) {
    const owner = sessionToken();
    if (!owner) throw new Error('Sign in to your shop first.');
    const response = await fetch(endpoint + path, {
      method: body ? 'PUT' : 'GET',
      headers: { Authorization: 'Bearer ' + owner, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      cache: 'no-store',
      signal: AbortSignal.timeout(5000)
    });
    if (owner !== sessionToken()) throw new Error('The active shop changed.');
    if (response.status === 404) throw new Error('Deploy the document prefixes API route first.');
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Number settings unavailable.');
    return data;
  }

  const dialog = document.createElement('dialog');
  dialog.style.cssText = 'width:min(420px,calc(100% - 32px));border:1px solid #ccd9d3;border-radius:12px;padding:22px;background:white;color:#203430';
  dialog.innerHTML = '<form style="display:grid;gap:12px"><h2 id="documentNumberHeading">Number prefixes</h2>' +
    '<label>Order prefix <input name="order_prefix" required maxlength="12" pattern="[A-Za-z0-9]{1,12}" autocomplete="off"></label>' +
    '<label>Invoice prefix <input name="invoice_prefix" required maxlength="12" pattern="[A-Za-z0-9]{1,12}" autocomplete="off"></label>' +
    '<p data-number-example></p><p role="status" data-number-status></p>' +
    '<div><button type="button" data-number-close>Close</button> <button type="submit" disabled>Save prefixes</button></div></form>';
  dialog.setAttribute('aria-labelledby', 'documentNumberHeading');
  document.body.append(dialog);

  const form = dialog.querySelector('form');
  const save = form.querySelector('[type="submit"]');
  const status = form.querySelector('[data-number-status]');
  let editorVersion = 0;
  function preview() {
    form.querySelector('[data-number-example]').textContent =
      'Example: ' + form.elements.order_prefix.value.toUpperCase() + '-… / ' +
      form.elements.invoice_prefix.value.toUpperCase() + '-…';
  }

  function fill(values) {
    form.elements.order_prefix.value = values.order_prefix;
    form.elements.invoice_prefix.value = values.invoice_prefix;
    preview();
  }

  async function openEditor() {
    const version = ++editorVersion;
    form.reset();
    preview();
    save.disabled = true;
    status.textContent = 'Loading settings…';
    dialog.showModal();
    try {
      const values = await request();
      if (version !== editorVersion || !dialog.open) return;
      fill(values);
      status.textContent = 'Applies to new online orders and invoices.';
      save.disabled = false;
    } catch (error) {
      if (version === editorVersion && dialog.open) status.textContent = error.message;
    }
  }

  form.addEventListener('input', preview);
  form.querySelector('[data-number-close]').onclick = () => dialog.close();
  form.onsubmit = async event => {
    event.preventDefault();
    if (save.disabled) return;
    const version = editorVersion;
    const values = Object.fromEntries([...new FormData(form)].map(([key, value]) => [key, value.toUpperCase()]));
    save.disabled = true;
    status.textContent = 'Saving…';
    try {
      const saved = await request('', values);
      if (version === editorVersion && dialog.open) {
        fill(saved);
        status.textContent = 'Saved. New online transactions will use these prefixes.';
      }
    } catch (error) {
      if (version === editorVersion && dialog.open) status.textContent = error.message;
    } finally {
      if (version === editorVersion && dialog.open) save.disabled = false;
    }
  };

  const host = document.querySelector(restaurant ? '.header-actions' : '#settingsModal form');
  if (host) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = restaurant ? 'btn' : 'btn-nav';
    button.textContent = 'Number prefixes';
    button.onclick = openEditor;
    host.append(button);
  }

  async function orderReference(id) {
    if (!id || !navigator.onLine) return null;
    try { return (await request('/sale/' + encodeURIComponent(id))).order_no; }
    catch { return null; }
  }

  if (!restaurant && typeof showReceiptPreview === 'function') {
    const original = showReceiptPreview;
    let previewVersion = 0;
    showReceiptPreview = function (sale, ...args) {
      const version = ++previewVersion;
      const result = original.call(this, sale, ...args);
      const header = document.querySelector('#receiptContainer .receipt-header');
      const print = document.querySelector('#receiptModal button[onclick="window.print()"]');
      if (print) print.disabled = false;
      if (!header || args[1] || sale.device_id) return result;
      const add = orderNo => {
        if (!orderNo || version !== previewVersion || !header.isConnected) return;
        const row = document.createElement('div');
        row.textContent = 'Order #' + orderNo;
        row.style.overflowWrap = 'anywhere';
        const invoice = [...header.children].find(el => el.textContent.startsWith('Invoice #'));
        if (invoice) invoice.before(row);
        else header.append(row);
      };
      if (sale.retail_order_no) add(sale.retail_order_no);
      else if (sale.id && navigator.onLine) {
        if (print) print.disabled = true;
        void orderReference(sale.id).then(add).finally(() => {
          if (print && version === previewVersion) print.disabled = false;
        });
      }
      return result;
    };
  }

  if (restaurant && typeof businessInvoice === 'function') {
    businessInvoice = async function (id) {
      const [sale, orderNo] = await Promise.all([api('/api/sales/' + encodeURIComponent(id)), orderReference(id)]);
      printPreview({
        status: 'Paid', order_type: 'Restaurant sale', customer_name: sale.customer_name || 'Customer',
        order_no: orderNo || sale.receipt_no, created_at: sale.created_at, items: [], note: ''
      }, 'customer', sale, sale.sale_items);
    };
  }
})();
