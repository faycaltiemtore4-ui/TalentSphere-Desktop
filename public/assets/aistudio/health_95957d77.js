// ---------------------------------------------------------------
// routes/health.js : routes publiques (sans clé API)
// ---------------------------------------------------------------
const express = require('express');
const { isReady } = require('../db');
const { isConnected } = require('../mqtt');

const router = express.Router();

router.get('/', (req, res) => res.send('OK'));

// Renvoie 200 si Turso ET MQTT sont connectés, sinon 503.
router.get('/health', (req, res) => {
  const dbReady = isReady();
  const mqttReady = isConnected();
  const ok = dbReady && mqttReady;
  
  res.status(ok ? 200 : 503).json({ 
    status: ok ? 'ok' : 'degraded', 
    db: dbReady, 
    mqtt: mqttReady 
  });
});

module.exports = router;