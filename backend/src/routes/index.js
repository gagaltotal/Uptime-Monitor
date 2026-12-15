const express = require('express');
const { env } = require('../config/env');

const router = express.Router();

router.use('/auth', require('./auth.routes'));
router.use('/monitors', require('./monitor.routes'));
router.use('/ssl', require('./ssl.routes'));
router.use('/agents', require('./agent.routes'));
router.use('/incidents', require('./incident.routes'));
router.use('/status-pages', require('./statusPage.routes'));
router.use('/notification-channels', require('./notification.routes'));
router.use('/public', require('./public.routes'));

// Fitur backup/restore database bisa dimatikan total lewat ENABLE_BACKUP=false.
// Bila dimatikan, rutenya TIDAK DIDAFTARKAN sama sekali sehingga permintaan
// ke /api/backup/* dijawab 404 biasa — bukan 403. Ini disengaja: penyerang
// tidak mendapat sinyal bahwa endpoint berkuasa ini ada di instance tersebut.
if (env.ENABLE_BACKUP) {
  router.use('/backup', require('./backup.routes'));
}

router.get('/health', (req, res) => res.json({ status: 'ok', time: new Date().toISOString() }));

module.exports = router;
