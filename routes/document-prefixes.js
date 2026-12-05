'use strict';
const router = require('express').Router();
const { requireAuth, requireRole } = require('../middleware/auth');

router.use(requireAuth, requireRole('Admin'));

router.get('/', async (req, res) => {
  const { data, error } = await req.db.from('document_prefixes')
    .select('order_prefix,invoice_prefix').eq('shop_id', req.user.shop_id).maybeSingle();
  if (error) return res.status(503).json({ error: 'Number settings unavailable. Check SQL 14.' });
  return res.json(data || { order_prefix: 'ORD', invoice_prefix: 'PB' });
});

router.put('/', async (req, res) => {
  const fields = ['order_prefix', 'invoice_prefix'];
  if (!req.body || Object.keys(req.body).length !== fields.length ||
      !fields.every(field => typeof req.body[field] === 'string' &&
        /^[A-Z0-9]{1,12}$/.test(req.body[field]))) {
    return res.status(400).json({ error: 'Use 1–12 letters or digits for each prefix.' });
  }
  const { order_prefix, invoice_prefix } = req.body;
  const { error } = await req.db.from('document_prefixes')
    .upsert({ shop_id: req.user.shop_id, order_prefix, invoice_prefix });
  if (error) return res.status(503).json({ error: 'Could not save number settings.' });
  return res.json({ order_prefix, invoice_prefix });
});

router.get('/sale/:id', async (req, res) => {
  const id = req.params.id;
  if (!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id)) return res.sendStatus(400);
  const restaurant = req.user.business_type === 'Restaurant';
  const { data, error } = restaurant
    ? await req.db.from('restaurant_orders').select('order_no').eq('shop_id', req.user.shop_id)
      .eq('paid_sale_id', id).maybeSingle()
    : await req.db.from('sales').select('retail_order_no').eq('shop_id', req.user.shop_id)
      .eq('id', id).maybeSingle();
  if (error) return res.status(503).json({ error: 'Order reference unavailable.' });
  return res.json({ order_no: (restaurant ? data?.order_no : data?.retail_order_no) || null });
});

module.exports = router;
