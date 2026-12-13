const express = require('express');
const router = express.Router();

// Quick check that the server is running:  GET /api/health
router.get('/health', (req, res) => res.json({ status: 'ok' }));

// ---- Person A -------------------------------------------------------------
router.use('/auth', require('./auth'));
router.use('/doses', require('./doses'));
router.use('/doses', require('./doseHistory'));
router.use('/dashboard', require('./dashboard'));
router.use('/alerts', require('./alerts'));
router.use('/settings', require('./settings'));
router.use('/whatsapp', require('./whatsapp'));
router.use('/shift-notes', require('./shiftNotes'));

// ---- Person B -------------------------------------------------------------
router.use('/users', require('./users'));
router.use('/residents', require('./residents'));
router.use('/health-reports', require('./healthReports'));
router.use('/vitals', require('./vitals'));
router.use('/incidents', require('./incidents'));
router.use('/family', require('./family'));

// ---- Person C -------------------------------------------------------------
router.use('/medicines', require('./medicines'));
router.use('/prescriptions', require('./prescriptions'));

// To add your module: create the file in src/routes/, then uncomment your line.
// Tip: each person only edits their own lines here to avoid merge conflicts.

module.exports = router;
