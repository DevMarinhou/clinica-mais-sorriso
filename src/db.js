'use strict';

const mysql = require('mysql2/promise');
const config = require('./config');

if (!/^[+-]\d{2}:\d{2}$/.test(config.db.timezone)) {
  throw new Error('DB_TIMEZONE inválido. Use o formato -03:00.');
}

const pool = mysql.createPool({
  host: config.db.host,
  port: config.db.port,
  user: config.db.user,
  password: config.db.password,
  database: config.db.database,
  waitForConnections: true,
  connectionLimit: config.db.connectionLimit,
  queueLimit: 0,
  charset: 'utf8mb4',
  dateStrings: true,
  timezone: config.db.timezone,
  enableKeepAlive: true,
  keepAliveInitialDelay: 10000
});

pool.on('connection', (conexao) => {
  conexao.query(`SET time_zone = '${config.db.timezone}'`, () => {});
});

async function query(sql, params = []) {
  const [linhas] = await pool.query(sql, params);
  return linhas;
}

async function queryOne(sql, params = []) {
  const linhas = await query(sql, params);
  return linhas[0] || null;
}

async function run(sql, params = []) {
  const [resultado] = await pool.query(sql, params);
  return resultado;
}

async function transaction(fn) {
  const conexao = await pool.getConnection();
  try {
    await conexao.beginTransaction();
    const resultado = await fn(conexao);
    await conexao.commit();
    return resultado;
  } catch (erro) {
    await conexao.rollback();
    throw erro;
  } finally {
    conexao.release();
  }
}

async function health() {
  const inicio = process.hrtime.bigint();
  const linha = await queryOne(
    'SELECT VERSION() AS versao, DATABASE() AS banco, NOW() AS agora, @@hostname AS host_mysql'
  );
  const latenciaMs = Number(process.hrtime.bigint() - inicio) / 1e6;
  return {
    ok: true,
    ...linha,
    latenciaMs: Number(latenciaMs.toFixed(2))
  };
}

async function close() {
  await pool.end();
}

module.exports = { pool, query, queryOne, run, transaction, health, close };
