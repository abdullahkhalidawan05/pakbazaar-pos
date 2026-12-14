'use strict';
(() => {
  const groups = [
    { name: 'Toppings', key: 'toppings', categories: ['topping','toppings','extra topping','extra toppings','extra','extras','add on','add ons','addon','addons','pizza toppings'], multi: true },
    { name: 'Drink', key: 'drink', categories: ['drink','drinks','beverage','beverages','soft drinks','cold drinks'] },
    { name: 'Meal upgrade', key: 'meal', categories: ['meal upgrade','meal upgrades','meal add ons','meal add on','make it a meal'] }
  ];

  function categoryOf(product) {
    return String(product.category || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  }

  window.restaurantMenuKind = product => {
    const category = categoryOf(product);
    if (groups.some(group => group.categories.includes(category))) return 'addon';
    return ['combo','combos','deal','deals','combo deal','combo deals','deals combos','meal deal','meal deals','meal','meals'].includes(category) ? 'combo' : 'main';
  };

  const baseMenu = menu;
  menu = function () {
    return baseMenu() + '<section class="panel section"><h2>Toppings, drinks and deals</h2>' +
      '<p>Add each option with its own selling price and available portions.</p>' +
      '<div class="toolbar">' + [['Toppings','Add topping'],['Drinks','Add drink'],
        ['Meal Upgrades','Add meal upgrade'],['Combos','Add combo']].map(([category,label]) =>
        button(label,'data-service-new="'+category+'"')).join('') + '</div></section>';
  };

  function openChoices(product) {
    const choices = groups.map(group => ({
      ...group,
      options: products.filter(candidate => candidate.id !== product.id &&
        group.categories.includes(categoryOf(candidate)) && available(candidate))
    })).filter(group => group.options.length);

    const isAddon = groups.some(group => group.categories.includes(categoryOf(product)));
    if (isAddon) {
      addToCart([product]);
      return;
    }
    if (!choices.length) {
      modal('No available options',
        '<p>Add a topping, drink or meal upgrade in Menu Management and give it stock, then reopen POS.</p>',
        null);
      return;
    }

    const fields = choices.map(group => {
      if (!group.multi) {
        return select(group.name, group.key, [['', 'None'], ...group.options.map(item =>
          [String(item.id), item.name + ' · ' + money(item.retail_price)])], '');
      }
      return '<fieldset style="border:1px solid #ccd9d3;border-radius:8px;padding:10px">' +
        '<legend>' + esc(group.name) + '</legend>' + group.options.map(item =>
          '<label style="display:flex;align-items:center;gap:8px">' +
          '<input style="width:auto;min-height:0" type="checkbox" data-service-extra value="' +
          esc(item.id) + '"> ' + esc(item.name + ' · ' + money(item.retail_price)) + '</label>'
        ).join('') + '</fieldset>';
    }).join('');

    modal('Customize ' + product.name,
      '<p>Base price ' + money(product.retail_price) + '</p>' + fields +
      '<p id="serviceChoiceTotal" role="status"></p>',
      () => {
        addToCart(selected());
        dialog.close();
      }, 'Add to order');

    const form = dialog.querySelector('form');
    function selected() {
      const ids = new Set([...form.querySelectorAll('[data-service-extra]:checked')].map(el => el.value));
      for (const group of choices) {
        if (!group.multi && form.elements[group.key].value) ids.add(form.elements[group.key].value);
      }
      const extras = choices.flatMap(group => group.options).filter(item => ids.has(String(item.id)));
      return [product, ...new Map(extras.map(item => [item.id, item])).values()];
    }

    function showTotal() {
      const subtotal = selected().reduce((total, item) => total + Number(item.retail_price), 0);
      document.querySelector('#serviceChoiceTotal').textContent =
        'Item and options before tax · ' + money(subtotal);
    }
    form.addEventListener('change', showTotal);
    showTotal();
  }

  function addToCart(items) {
    const changes = items.map(item => {
      const current = products.find(product => product.id === item.id);
      const prior = cart[item.id];
      const quantity = (prior?.qty || 0) + 1;
      if (!current || !available(current) || quantity > Number(current.stock)) {
        throw new Error('Not enough stock for ' + item.name + '.');
      }
      return { product_id: item.id, name: current.name, qty: quantity, price: Number(current.retail_price), note: prior?.note || '' };
    });

    // The sale RPC prices and deducts stock for each configured catalog line.
    if (changes.length > 1) {
      const main = changes[0];
      const instruction = '1 × with ' + changes.slice(1).map(item => item.name).join(', ');
      const note = [main.note, instruction].filter(Boolean).join(' | ');
      if (note.length > 500) throw new Error('Kitchen notes are full for this item. Shorten the notes before adding options.');
      main.note = note;
    }
    for (const item of changes) cart[item.product_id] = item;
    render();
  }

  document.addEventListener('click', event => {
    const setup = event.target.closest('[data-service-new]');
    if (setup && user && !busy && !setup.disabled) {
      menuForm('new');
      const category = dialog.querySelector('[name=category]');
      if (category) category.value = setup.dataset.serviceNew;
      return;
    }
    const target = event.target.closest('[data-menu-pick]');
    if (!target || target.disabled || !user || busy) return;
    const product = products.find(item => String(item.id) === target.dataset.menuPick);
    if (!product) return;
    try { openChoices(product); } catch (error) { notice(error.message, true); }
  });

  let overviewData = null;
  let overviewOwner = '';
  let loadingOverview = false;
  let retryAt = 0;
  overview = function () {
    return heading('Restaurant overview', 'Sales and kitchen activity', button('New order','data-new',true)) +
      '<div class="metrics" id="serviceMetrics">' +
      [['Today’s billed sales','sales'],['Orders in queue','queued'],['Ready','ready'],['Delivered / served today','delivered']]
        .map(([label, key]) => '<section class="metric"><strong data-service-metric="' + key +
          '">—</strong><p>' + esc(label) + '</p></section>').join('') +
      '</div><p class="sub" id="serviceMetricStatus" role="status"></p>' +
      '<section class="panel section"><h2>Active orders</h2>' + orderTable(orders) + pager() + '</section>';
  };

  function showOverview() {
    if (page !== 'overview' || !user) return;
    const status = document.querySelector('#serviceMetricStatus');
    if (!status) return;
    if (!overviewData || overviewOwner !== token) {
      status.textContent = 'Loading totals…';
      return;
    }
    const sales = Object.entries(overviewData.sales || {}).map(([currency, amount]) => money(amount,currency));
    const slot = document.querySelector('[data-service-metric="sales"]');
    if (sales.length) slot.innerHTML = sales.join(' · ');
    else slot.innerHTML = money(0,settings.currency);
    for (const key of ['queued','ready','delivered']) {
      document.querySelector('[data-service-metric="' + key + '"]').textContent = overviewData[key];
    }
    status.textContent = 'Today uses Pakistan time. Billed sales are before return adjustments.';
  }

  async function readOverview() {
    if (!user || page !== 'overview' || loadingOverview || document.hidden || Date.now() < retryAt) return;
    const owner = token;
    loadingOverview = true;
    try {
      const result = await api('/api/restaurant/dashboard-today');
      if (owner !== token || !user) return;
      overviewData = result;
      overviewOwner = owner;
      showOverview();
    } catch (error) {
      retryAt = Date.now() + 15000;
      const status = document.querySelector('#serviceMetricStatus');
      if (owner === token && status) status.textContent = 'Could not update totals. ' + error.message;
    } finally {
      loadingOverview = false;
    }
  }

  function showTimers() {
    if (page !== 'kitchen') return;
    const byId = new Map(orders.map(order => [String(order.id), order]));
    document.querySelectorAll('.kitchen-ticket').forEach(ticket => {
      const id = ticket.querySelector('[data-print-kitchen]')?.dataset.printKitchen;
      const order = byId.get(id);
      if (!order?.auto_deliver_at) return;
      let label = ticket.querySelector('[data-service-timer]');
      if (!label) {
        label = document.createElement('p');
        label.className = 'sub';
        label.dataset.serviceTimer = '';
        ticket.querySelector('.pro-ticket-meta')?.after(label);
      }
      const seconds = Math.max(0, Math.ceil((Date.parse(order.auto_deliver_at) - Date.now()) / 1000));
      label.textContent = seconds
        ? 'Auto-delivery in ' + Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')
        : 'Waiting for automatic delivery update…';
    });
  }

  const renderBase = render;
  render = function () {
    renderBase();
    showOverview();
    showTimers();
  };
  setInterval(showTimers, 1000);
  setInterval(readOverview, 5000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) void readOverview();
  });
  window.addEventListener('hashchange', () => setTimeout(readOverview, 0));
  void readOverview();
})();
