// ---------------------------------------------------------------
// config.js : variables d'environnement + constantes du projet
// ---------------------------------------------------------------
require('dotenv').config();

const OPTIONAL_EXTERNAL = ['MQTT_HOST', 'MQTT_USER', 'MQTT_PASS', 'TURSO_DATABASE_URL', 'TURSO_AUTH_TOKEN', 'API_KEY'];
const missing = OPTIONAL_EXTERNAL.filter((k) => !process.env[k]);
if (missing.length) {
  console.warn('⚠️ Variables externes manquantes (mode local/dégradé actif) :', missing.join(', '));
}

module.exports = {
  PORT: process.env.PORT || 3000,
  API_KEY: process.env.API_KEY || '',

  // Configuration Email (Gmail)
  EMAIL_USER: process.env.EMAIL_USER || 'ton.email@gmail.com',
  EMAIL_PASS: process.env.EMAIL_PASS || 'ton_mot_de_passe_application',

  // Base de données Turso
  TURSO_DATABASE_URL: process.env.TURSO_DATABASE_URL,
  TURSO_AUTH_TOKEN: process.env.TURSO_AUTH_TOKEN,

  // Sécurité JWT (nouveau)
  JWT_SECRET: process.env.JWT_SECRET || 'change-moi-en-production-123456',
  JWT_EXPIRES_IN: '7d',

  // MQTT (EMQX)
  MQTT_HOST: process.env.MQTT_HOST,
  MQTT_USER: process.env.MQTT_USER,
  MQTT_PASS: process.env.MQTT_PASS,
  MQTT_CLIENT_ID: process.env.MQTT_CLIENT_ID || 'backend_pointeuse_prod',

  FP_CAPACITY: parseInt(process.env.FP_CAPACITY) || 64,
  ENROLL_TTL_MS: 2 * 60 * 1000,
  MAX_FINGERS: 5,

  CMD: {
    ACCEPTED: '0x001020',
    REFUSED: '0x003020',
    ENROLL: '0x100200',
  },
};