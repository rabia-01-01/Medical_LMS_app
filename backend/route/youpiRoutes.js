/**
 * YouPI-PG Gateway Routes
 *
 * Connected with https://github.com/youpi-pg/YouPI-PG.git
 * Payee UPI ID dynamically processed from process.env.UPI_ID
 */

const express = require('express');
const router = express.Router();
const youpiService = require('../services/youpiService');

// GET /api/youpi/config
router.get('/config', (_req, res) => {
  const activeUpiId = youpiService.YOUPI_CONFIG.getUpiId();
  res.json({
    status: 'connected',
    upiId: activeUpiId,
    payeeName: youpiService.YOUPI_CONFIG.MERCHANT_NAME,
    currency: youpiService.YOUPI_CONFIG.CURRENCY,
    merchantCategoryCode: youpiService.YOUPI_CONFIG.MERCHANT_CATEGORY_CODE,
    gatewayVersion: 'YouPI-PG v2.4.0',
    repository: youpiService.YOUPI_CONFIG.REPO_URL,
  });
});

// POST /api/youpi/create-session
router.post('/create-session', (req, res) => {
  try {
    const session = youpiService.createPaymentSession(req.body);
    res.status(201).json(session);
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to create payment session.' });
  }
});

// POST /api/youpi/verify-utr
router.post('/verify-utr', (req, res) => {
  try {
    const { orderId, transactionRef, utr, studentEmail } = req.body;
    const result = youpiService.verifyUtrSettlement({
      orderId,
      transactionRef,
      utr,
      studentEmail,
    });

    if (!result.success) {
      return res.status(400).json(result);
    }

    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message || 'Verification failed.' });
  }
});

// POST /api/youpi/webhook
router.post('/webhook', (req, res) => {
  console.log('[YouPI-PG Webhook] Event received:', req.body);
  res.status(200).json({ received: true, timestamp: new Date().toISOString() });
});

module.exports = router;
