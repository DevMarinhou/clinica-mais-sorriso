'use strict';

const express = require('express');
const db = require('../db');
const { exigirLogin } = require('../auth');
const { dataValida, hojeISO, statusInfo, STATUS_CONSULTA } = require('../helpers');
const asyncHandler = require('../async-handler');

const router = express.Router();

router.use(exigirLogin);

function primeiroDiaDoMes() {
  const hoje = new Date();
  return `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}-01`;
}

function normalizarPeriodo(query) {
  let inicio = dataValida(query.inicio) ? query.inicio : primeiroDiaDoMes();
  let fim = dataValida(query.fim) ? query.fim : hojeISO();

  if (inicio > fim) {
    [inicio, fim] = [fim, inicio];
  }

  return { inicio, fim };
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

router.get('/', asyncHandler(async (req, res) => {
  const filtros = normalizarPeriodo(req.query);

  const [resumo, porProcedimento, porDentista, porStatus, receitaBruta] = await Promise.all([
    db.queryOne(`
      SELECT COUNT(*) AS total,
             COALESCE(SUM(c.status = 'concluida'), 0) AS concluidas,
             COALESCE(SUM(c.status = 'cancelada'), 0) AS canceladas,
             COALESCE(SUM(c.status IN ('agendada', 'confirmada', 'em_andamento')), 0) AS ativas,
             COALESCE(SUM(CASE WHEN c.status = 'concluida' THEN pr.preco ELSE 0 END), 0) AS faturamento
        FROM consultas c
        JOIN procedimentos pr ON pr.id = c.procedimento_id
       WHERE DATE(c.data_hora) BETWEEN ? AND ?
    `, [filtros.inicio, filtros.fim]),
    db.query(`
      SELECT pr.nome, COUNT(*) AS total, SUM(pr.preco) AS receita
        FROM consultas c
        JOIN procedimentos pr ON pr.id = c.procedimento_id
       WHERE c.status = 'concluida'
         AND DATE(c.data_hora) BETWEEN ? AND ?
       GROUP BY pr.id, pr.nome
       ORDER BY receita DESC
       LIMIT 8
    `, [filtros.inicio, filtros.fim]),
    db.query(`
      SELECT d.nome, COUNT(*) AS total, SUM(pr.preco) AS receita
        FROM consultas c
        JOIN dentistas d ON d.id = c.dentista_id
        JOIN procedimentos pr ON pr.id = c.procedimento_id
       WHERE c.status = 'concluida'
         AND DATE(c.data_hora) BETWEEN ? AND ?
       GROUP BY d.id, d.nome
       ORDER BY receita DESC
       LIMIT 8
    `, [filtros.inicio, filtros.fim]),
    db.query(`
      SELECT status, COUNT(*) AS total
        FROM consultas
       WHERE DATE(data_hora) BETWEEN ? AND ?
       GROUP BY status
    `, [filtros.inicio, filtros.fim]),
    db.query(`
      SELECT DATE_FORMAT(c.data_hora, '%Y-%m') AS mes, SUM(pr.preco) AS total
        FROM consultas c
        JOIN procedimentos pr ON pr.id = c.procedimento_id
       WHERE c.status = 'concluida'
         AND c.data_hora >= DATE_SUB(DATE_FORMAT(CURDATE(), '%Y-%m-01'), INTERVAL 5 MONTH)
       GROUP BY mes
       ORDER BY mes
    `)
  ]);

  const meses = mesesRecentes(6);
  for (const mes of meses) {
    const encontrado = receitaBruta.find((item) => item.mes === mes.chave);
    mes.total = encontrado ? Number(encontrado.total) : 0;
  }
  const maiorReceita = Math.max(...meses.map((m) => m.total), 1);
  for (const mes of meses) {
    mes.pct = Math.round((mes.total / maiorReceita) * 100);
  }

  const totalPeriodo = porStatus.reduce((soma, item) => soma + Number(item.total), 0);
  const status = STATUS_CONSULTA.map((item) => {
    const encontrado = porStatus.find((linha) => linha.status === item.valor);
    const total = encontrado ? Number(encontrado.total) : 0;
    return { ...item, total, pct: totalPeriodo ? Math.round((total / totalPeriodo) * 100) : 0 };
  });

  const faturamento = Number(resumo?.faturamento || 0);
  const concluidas = Number(resumo?.concluidas || 0);
  const maiorProcedimento = Math.max(...porProcedimento.map((p) => Number(p.receita)), 1);
  const maiorDentista = Math.max(...porDentista.map((d) => Number(d.receita)), 1);

  return res.render('relatorios/index', {
    titulo: 'Relatórios',
    subtitulo: 'Indicadores de atendimento e faturamento',
    ativo: 'relatorios',
    filtros,
    resumo: {
      total: Number(resumo?.total || 0),
      concluidas,
      canceladas: Number(resumo?.canceladas || 0),
      ativas: Number(resumo?.ativas || 0),
      faturamento,
      ticketMedio: concluidas ? faturamento / concluidas : 0
    },
    porProcedimento: porProcedimento.map((p) => ({
      ...p,
      total: Number(p.total),
      receita: Number(p.receita),
      pct: Math.round((Number(p.receita) / maiorProcedimento) * 100)
    })),
    porDentista: porDentista.map((d) => ({
      ...d,
      total: Number(d.total),
      receita: Number(d.receita),
      pct: Math.round((Number(d.receita) / maiorDentista) * 100)
    })),
    status,
    meses,
    totalPeriodo
  });
}));

function csvCampo(valor) {
  const texto = String(valor ?? '').replace(/"/g, '""');
  return `"${texto}"`;
}

router.get('/exportar.csv', asyncHandler(async (req, res) => {
  const { inicio, fim } = normalizarPeriodo(req.query);

  const linhas = await db.query(`
    SELECT c.id, c.data_hora, c.status,
           p.nome AS paciente, p.cpf,
           d.nome AS dentista,
           pr.nome AS procedimento, pr.preco,
           c.observacoes
      FROM consultas c
      JOIN pacientes p ON p.id = c.paciente_id
      JOIN dentistas d ON d.id = c.dentista_id
      JOIN procedimentos pr ON pr.id = c.procedimento_id
     WHERE DATE(c.data_hora) BETWEEN ? AND ?
     ORDER BY c.data_hora
  `, [inicio, fim]);

  const cabecalho = ['ID', 'Data e hora', 'Status', 'Paciente', 'CPF', 'Dentista', 'Procedimento', 'Valor', 'Observacoes'];
  const corpo = linhas.map((linha) => [
    linha.id,
    linha.data_hora,
    statusInfo(linha.status).label,
    linha.paciente,
    linha.cpf,
    linha.dentista,
    linha.procedimento,
    Number(linha.preco).toFixed(2).replace('.', ','),
    linha.observacoes || ''
  ].map(csvCampo).join(';'));

  const csv = [cabecalho.map(csvCampo).join(';'), ...corpo].join('\r\n');

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="relatorio-${inicio}-a-${fim}.csv"`);
  return res.send(`\uFEFF${csv}`);
}));

module.exports = router;
