'use strict';

const express = require('express');
const db = require('../db');
const { exigirLogin } = require('../auth');
const { STATUS_CONSULTA } = require('../helpers');
const asyncHandler = require('../async-handler');

const router = express.Router();

function primeiroDiaDoMes() {
  const hoje = new Date();
  return `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}-01`;
}

function mesesRecentes(quantidade = 6) {
  const hoje = new Date();
  const meses = [];
  for (let i = quantidade - 1; i >= 0; i -= 1) {
    const data = new Date(hoje.getFullYear(), hoje.getMonth() - i, 1);
    meses.push({
      chave: `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, '0')}`,
      label: new Intl.DateTimeFormat('pt-BR', { month: 'short' })
        .format(data)
        .replace('.', '')
        .replace(/^./, (letra) => letra.toUpperCase()),
      total: 0,
      pct: 0
    });
  }
  return meses;
}

router.get('/painel', exigirLogin, asyncHandler(async (req, res) => {
  const [
    totalPacientes,
    totalDentistas,
    consultasHoje,
    aguardandoConfirmacao,
    faturamentoMes,
    novosPacientes,
    agendaHoje,
    proximas,
    distribuicaoBruta,
    receitaBruta,
    pacientesRecentes
  ] = await Promise.all([
    db.queryOne('SELECT COUNT(*) AS total FROM pacientes'),
    db.queryOne('SELECT COUNT(*) AS total FROM dentistas WHERE ativo = 1'),
    db.queryOne("SELECT COUNT(*) AS total FROM consultas WHERE DATE(data_hora) = CURDATE() AND status <> 'cancelada'"),
    db.queryOne("SELECT COUNT(*) AS total FROM consultas WHERE status = 'agendada' AND data_hora >= NOW()"),
    db.queryOne(`
      SELECT COALESCE(SUM(pr.preco), 0) AS total
        FROM consultas c
        JOIN procedimentos pr ON pr.id = c.procedimento_id
       WHERE c.status = 'concluida'
         AND DATE_FORMAT(c.data_hora, '%Y-%m') = DATE_FORMAT(CURDATE(), '%Y-%m')
    `),
    db.queryOne(`
      SELECT COUNT(*) AS total
        FROM pacientes
       WHERE DATE_FORMAT(criado_em, '%Y-%m') = DATE_FORMAT(CURDATE(), '%Y-%m')
    `),
    db.query(`
      SELECT c.id, c.data_hora, c.status, c.observacoes,
             p.id AS paciente_id, p.nome AS paciente,
             d.id AS dentista_id, d.nome AS dentista,
             pr.id AS procedimento_id, pr.nome AS procedimento,
             pr.preco, pr.duracao_minutos
        FROM consultas c
        JOIN pacientes p ON p.id = c.paciente_id
        JOIN dentistas d ON d.id = c.dentista_id
        JOIN procedimentos pr ON pr.id = c.procedimento_id
       WHERE DATE(c.data_hora) = CURDATE()
       ORDER BY c.data_hora
    `),
    db.query(`
      SELECT c.id, c.data_hora, c.status,
             p.nome AS paciente,
             d.nome AS dentista,
             pr.nome AS procedimento
        FROM consultas c
        JOIN pacientes p ON p.id = c.paciente_id
        JOIN dentistas d ON d.id = c.dentista_id
        JOIN procedimentos pr ON pr.id = c.procedimento_id
       WHERE c.data_hora > NOW()
         AND c.status IN ('agendada', 'confirmada')
       ORDER BY c.data_hora
       LIMIT 5
    `),
    db.query(`
      SELECT status, COUNT(*) AS total
        FROM consultas
       WHERE DATE_FORMAT(data_hora, '%Y-%m') = DATE_FORMAT(CURDATE(), '%Y-%m')
       GROUP BY status
    `),
    db.query(`
      SELECT DATE_FORMAT(c.data_hora, '%Y-%m') AS mes, SUM(pr.preco) AS total
        FROM consultas c
        JOIN procedimentos pr ON pr.id = c.procedimento_id
       WHERE c.status = 'concluida'
         AND c.data_hora >= DATE_SUB(DATE_FORMAT(CURDATE(), '%Y-%m-01'), INTERVAL 5 MONTH)
       GROUP BY mes
       ORDER BY mes
    `),
    db.query(`
      SELECT id, nome, cpf, criado_em
        FROM pacientes
       ORDER BY criado_em DESC, id DESC
       LIMIT 5
    `)
  ]);

  const totalMes = distribuicaoBruta.reduce((soma, item) => soma + Number(item.total), 0);
  const distribuicao = STATUS_CONSULTA.map((status) => {
    const encontrado = distribuicaoBruta.find((item) => item.status === status.valor);
    const total = encontrado ? Number(encontrado.total) : 0;
    return {
      ...status,
      total,
      pct: totalMes ? Number(((total / totalMes) * 100).toFixed(1)) : 0
    };
  });

  const meses = mesesRecentes(6);
  for (const mes of meses) {
    const encontrado = receitaBruta.find((item) => item.mes === mes.chave);
    mes.total = encontrado ? Number(encontrado.total) : 0;
  }
  const maiorReceita = Math.max(...meses.map((m) => m.total), 1);
  for (const mes of meses) {
    mes.pct = Math.round((mes.total / maiorReceita) * 100);
  }

  const faturamento = Number(faturamentoMes?.total || 0);

  return res.render('painel/index', {
    titulo: 'Painel',
    subtitulo: 'Visão geral da clínica',
    ativo: 'painel',
    resumo: {
      pacientes: Number(totalPacientes?.total || 0),
      dentistas: Number(totalDentistas?.total || 0),
      consultasHoje: Number(consultasHoje?.total || 0),
      aguardando: Number(aguardandoConfirmacao?.total || 0),
      faturamento,
      novosPacientes: Number(novosPacientes?.total || 0)
    },
    agendaHoje,
    proximas,
    distribuicao,
    totalMes,
    meses,
    pacientesRecentes
  });
}));

module.exports = router;
