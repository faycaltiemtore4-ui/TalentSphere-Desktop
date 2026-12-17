// ---------------------------------------------------------------
// mqtt.js : connexion au broker EMQX, envoi de réponses aux pointeuses
// ---------------------------------------------------------------
const mqtt = require('mqtt');
const config = require('./config');

let client = null;

function isConnected() {
  return !!client && client.connected;
}

// Envoie un message à UNE pointeuse : core/biometric/sensor/{serial}/response
// Retourne true si publié, false sinon.
function respond(serial, payload) {
  if (!client || !client.connected) return false;
  return client.publish(`core/biometric/sensor/${serial}/response`, JSON.stringify(payload), { qos: 0 });
}

// onMessage(topic, message) est fourni par index.js (le routeur de handlers.js)
function startMQTT(onMessage) {
  if (!config.MQTT_HOST || !config.MQTT_USER || !config.MQTT_PASS) {
    console.warn('⚠️ MQTT non configuré (variables MQTT_* manquantes) — mode hors ligne');
    return;
  }

  client = mqtt.connect(`mqtts://${config.MQTT_HOST}:8883`, {
    username: config.MQTT_USER,
    password: config.MQTT_PASS,
    clientId: config.MQTT_CLIENT_ID,
    reconnectPeriod: 5000,
    clean: true,
  });

  client.on('connect', () => {
    console.log('✅ Connecté au broker MQTT');
    client.subscribe('core/biometric/sensor/+/event', { qos: 0 }, (err) => {
      if (err) console.error('❌ Erreur subscribe :', err.message);
      else console.log('👂 En attente de pointages...');
    });
  });
  client.on('error', (e) => console.error('MQTT erreur :', e.message));
  client.on('reconnect', () => console.log('🔄 MQTT reconnexion...'));
  client.on('offline', () => console.log('⚠️ MQTT hors ligne'));
  client.on('message', (topic, message) => onMessage(topic, message));
}

module.exports = { startMQTT, respond, isConnected };