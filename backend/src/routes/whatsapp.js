const express = require('express');
const pool = require('../config/db');

const router = express.Router();

router.get('/webhook', (req, res) => {
  if (req.query['hub.verify_token'] !== process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN) return res.sendStatus(403);
  res.status(200).send(req.query['hub.challenge']);
});

router.post('/webhook', async (req, res) => {
  res.sendStatus(200);
  try {
    const changes = req.body?.entry?.flatMap((entry) => entry.changes || []) || [];
    const statuses = changes.flatMap((change) => change.value?.statuses || []);
    for (const status of statuses) {
      if (!status.id) continue;
      if (status.status === 'delivered') {
        await pool.query(
          "UPDATE alert_logs SET status = 'delivered', delivered_at = COALESCE(delivered_at, NOW()) WHERE provider_message_id = ?",
          [status.id]);
      } else if (status.status === 'failed') {
        const reason = status.errors?.[0]?.title || status.errors?.[0]?.message || 'WhatsApp delivery failed';
        await pool.query(
          "UPDATE alert_logs SET status = 'failed', last_error = ? WHERE provider_message_id = ?",
          [String(reason).slice(0, 500), status.id]);
      }
    }
  } catch (err) {
    console.error('[whatsapp] webhook processing failed:', err.message);
  }
});

module.exports = router;
