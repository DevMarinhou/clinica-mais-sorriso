'use strict';

const os = require('os');
const express = require('express');
const db = require('../db');
const config = require('../config');
const pkg = require('../../package.json');

const router = express.Router();

router.get('/health', async (req, res) => {
  const inicio = process.hrtime.bigint();

  try {
    const banco = await db.health();
    const latenciaApi = Number(process.hrtime.bigint() - inicio) / 1e6;

    const resposta = {
      status: 'ok',
      aplicacao: config.appName,
      versao: pkg.version,
      horario: new Date().toISOString(),
      // Em produção o endpoint é público: expõe apenas o essencial.
      banco: config.isProduction
        ? { ok: banco.ok, latenciaMs: banco.latenciaMs }
        : banco
    };

    if (!config.isProduction) {
      resposta.ambiente = config.env;
      resposta.host = os.hostname();
      resposta.uptimeSegundos = Math.round(process.uptime());
      resposta.latenciaApiMs = Number(latenciaApi.toFixed(2));
    }

    return res.json(resposta);
  } catch (erro) {
    return res.status(503).json({
      status: 'erro',
      aplicacao: config.appName,
      mensagem: 'Banco de dados indisponível.',
      detalhe: config.isProduction ? undefined : erro.message,
      horario: new Date().toISOString()
    });
  }
});

module.exports = router;
