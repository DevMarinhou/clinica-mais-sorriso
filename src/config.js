'use strict';

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

function bool(valor, padrao = false) {
  if (valor === undefined || valor === null || valor === '') return padrao;
  return ['1', 'true', 'sim', 'yes', 'on'].includes(String(valor).toLowerCase());
}

function num(valor, padrao) {
  const n = Number(valor);
  return Number.isFinite(n) ? n : padrao;
}

const ambiente = process.env.NODE_ENV || 'development';

const config = {
  env: ambiente,
  isProduction: ambiente === 'production',
  host: process.env.HOST || '0.0.0.0',
  port: num(process.env.PORT, 3000),
  appName: process.env.APP_NAME || 'Clínica Mais Sorriso',
  appUrl: process.env.APP_URL || 'http://localhost:3000',
  showDemoCredentials: bool(process.env.SHOW_DEMO_CREDENTIALS, ambiente !== 'production'),
  sessionSecret: process.env.SESSION_SECRET || 'dev-apenas-nao-use-esta-chave-em-producao',
  cookieSecure: bool(process.env.COOKIE_SECURE, false),
  trustProxy: bool(process.env.TRUST_PROXY, true),
  timezone: process.env.TZ || 'America/Araguaina',
  clinica: {
    telefone: process.env.CLINIC_PHONE || '(11) 4002-8922',
    whatsapp: process.env.CLINIC_WHATSAPP || '5511940028922',
    email: process.env.CLINIC_EMAIL || 'contato@clinicasorriso.com',
    endereco: process.env.CLINIC_ADDRESS || 'Av. Paulista, 1000 — Bela Vista, São Paulo/SP',
    horario: process.env.CLINIC_HOURS || 'Segunda a sábado, das 8h às 18h'
  },
  db: {
    host: process.env.DB_HOST || '127.0.0.1',
    port: num(process.env.DB_PORT, 3306),
    user: process.env.DB_USER || 'clinica_app',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'clinica_odontologica',
    connectionLimit: num(process.env.DB_CONNECTION_LIMIT, 10),
    timezone: process.env.DB_TIMEZONE || '-03:00'
  }
};

if (!config.db.password) {
  console.warn('[config] DB_PASSWORD não definida. O acesso ao MySQL provavelmente vai falhar.');
}

if (config.isProduction) {
  if (!process.env.SESSION_SECRET || config.sessionSecret.length < 32) {
    throw new Error('SESSION_SECRET precisa ter pelo menos 32 caracteres em produção.');
  }
  if (config.sessionSecret.startsWith('TROQUE')) {
    throw new Error('Troque o SESSION_SECRET de exemplo por uma chave aleatória antes de publicar.');
  }
  if (config.host === '0.0.0.0') {
    console.warn('[config] HOST=0.0.0.0 em produção. Prefira o IP privado da VM para não expor a porta 3000.');
  }
  if (!config.cookieSecure) {
    console.warn('[config] COOKIE_SECURE=false em produção. Use true atrás do Nginx com HTTPS.');
  }
}

module.exports = config;
