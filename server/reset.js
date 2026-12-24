'use strict';

const crypto = require('node:crypto');
const { postToWebhook, isValidWebhookUrl, createRateLimiter } = require('./webhook');

const digest = value => crypto.createHash('sha256').update(String(value)).digest();

function register(app, { Order, Ticket, requireAdminAuth, wrap, audit, code, webhookUrl }) {
  const limiter = createRateLimiter({ windowMs: 15 * 60 * 1000, max: 5 });

  app.post('/api/admin/reset', limiter, requireAdminAuth, wrap(async (req, res) => {
    if (!code) return res.status(503).json({ error: 'RESET_CODE is not set on the server' });
    const sent = req.body && req.body.code;
    if (typeof sent !== 'string' || !crypto.timingSafeEqual(digest(sent), digest(code))) {
      audit(req, 'data_reset_denied', 'orders+tickets', '');
      return res.status(403).json({ error: 'Wrong code' });
    }
    if (!isValidWebhookUrl(webhookUrl)) return res.status(503).json({ error: 'Discord webhook is not configured, nothing was deleted' });

    const [orders, tickets] = await Promise.all([Order.countDocuments(), Ticket.countDocuments()]);
    try {
      await postToWebhook({
        allowed_mentions: { parse: [] },
        embeds: [{
          title: '⚠️ Data reset',
          description: 'The data is about to be deleted.\n**Orders:** ' + orders + '\n**Support Tickets:** ' + tickets,
          color: 0xff5a5f,
          timestamp: new Date().toISOString()
        }]
      }, webhookUrl);
    } catch (err) {
      return res.status(502).json({ error: 'Discord did not receive the alert, nothing was deleted' });
    }

    await Promise.all([Order.deleteMany({}), Ticket.deleteMany({})]);
    audit(req, 'data_reset', 'orders+tickets', orders + ' order(s), ' + tickets + ' ticket(s)');
    res.json({ orders, tickets });
  }));
}

module.exports = { register };
