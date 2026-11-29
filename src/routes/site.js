'use strict';

const express = require('express');
const db = require('../db');
const { rateLimit } = require('../security');
const {
  validarPaciente,
  validarAgendamento,
  horarioComercial,
  proximoDiaUtilISO,
  formatarDataHoraCurta
} = require('../helpers');
const { verificarConflitos } = require('../agenda');
const asyncHandler = require('../async-handler');

const router = express.Router();

async function carregarListas() {
  const [procedimentos, dentistas] = await Promise.all([
    db.query('SELECT id, nome, descricao, preco, duracao_minutos FROM procedimentos ORDER BY nome ASC'),
    db.query('SELECT id, nome, especialidade, cro FROM dentistas WHERE ativo = 1 ORDER BY nome ASC')
  ]);
  return { procedimentos, dentistas };
}

function renderAgendar(res, { status = 200, valores, erros = {}, listas }) {
  return res.status(status).render('site/agendar', {
    titulo: 'Agendar consulta',
    pagina: 'agendar',
    valores,
    erros,
    listas,
    procedimentos: listas.procedimentos,
    dentistas: listas.dentistas
  });
}

const limitarAgendamento = rateLimit({
  janelaMs: 60 * 60 * 1000,
  max: 6,
  chave: (req) => `site:${req.ip}`,
  aoLimitar: (req, res) => res.status(429).render('site/limite', {
    titulo: 'Muitas solicitações',
    pagina: 'agendar'
  })
});

router.get('/', asyncHandler(async (req, res) => {
  const [procedimentos, dentistas, resumo] = await Promise.all([
    db.query(`
      SELECT id, nome, descricao, preco, duracao_minutos
        FROM procedimentos
       ORDER BY nome ASC
       LIMIT 6
    `),
    db.query(`
      SELECT id, nome, especialidade, cro
        FROM dentistas
       WHERE ativo = 1
       ORDER BY nome ASC
       LIMIT 4
    `),
    db.queryOne(`
      SELECT (SELECT COUNT(*) FROM procedimentos) AS procedimentos,
             (SELECT COUNT(*) FROM dentistas WHERE ativo = 1) AS dentistas
    `)
  ]);

  return res.render('site/index', {
    titulo: 'Início',
    pagina: 'inicio',
    procedimentos,
    dentistas,
    resumo
  });
}));

router.get('/servicos', asyncHandler(async (req, res) => {
  const procedimentos = await db.query(`
    SELECT id, nome, descricao, preco, duracao_minutos
      FROM procedimentos
     ORDER BY nome ASC
  `);

  return res.render('site/servicos', {
    titulo: 'Serviços e valores',
    pagina: 'servicos',
    procedimentos
  });
}));

router.get('/equipe', asyncHandler(async (req, res) => {
  const dentistas = await db.query(`
    SELECT id, nome, especialidade, cro
      FROM dentistas
     WHERE ativo = 1
     ORDER BY nome ASC
  `);

  return res.render('site/equipe', {
    titulo: 'Nossa equipe',
    pagina: 'equipe',
    dentistas
  });
}));

router.get('/agendar', asyncHandler(async (req, res) => {
  const listas = await carregarListas();
  const procedimento = listas.procedimentos.find((p) => String(p.id) === String(req.query.procedimento));
  const dentista = listas.dentistas.find((d) => String(d.id) === String(req.query.dentista));

  return renderAgendar(res, {
    listas,
    valores: {
      nome: '',
      cpf: '',
      data_nascimento: '',
      telefone: '',
      email: '',
      procedimento_id: procedimento ? procedimento.id : '',
      dentista_id: dentista ? dentista.id : '',
      data_hora: `${proximoDiaUtilISO()}T09:00`,
      observacoes: ''
    }
  });
}));

router.post('/agendar', limitarAgendamento, asyncHandler(async (req, res) => {
  const pacienteDados = validarPaciente(req.body);
  const agendamento = validarAgendamento(req.body);
  const valores = { ...pacienteDados.valores, ...agendamento.valores };
  const erros = { ...pacienteDados.erros, ...agendamento.erros };

  if (!valores.telefone && !valores.email) {
    erros.telefone = 'Informe um telefone ou um e-mail para a recepção confirmar.';
  }

  const listas = await carregarListas();
  const procedimento = listas.procedimentos.find((p) => Number(p.id) === Number(valores.procedimento_id));
  const dentista = listas.dentistas.find((d) => Number(d.id) === Number(valores.dentista_id));

  if (valores.procedimento_id && !procedimento) {
    erros.procedimento_id = 'Procedimento não encontrado.';
  }
  if (valores.dentista_id && !dentista) {
    erros.dentista_id = 'Dentista não encontrado ou inativo.';
  }

  if (!erros.data_hora && procedimento) {
    const erroHorario = horarioComercial(valores.data_hora, procedimento.duracao_minutos);
    if (erroHorario) erros.data_hora = erroHorario;
  }

  if (Object.keys(erros).length) {
    return renderAgendar(res, { status: 422, valores, erros, listas });
  }

  let paciente = await db.queryOne('SELECT id FROM pacientes WHERE cpf = ? LIMIT 1', [valores.cpf]);

  if (!paciente) {
    try {
      const resultado = await db.run(`
        INSERT INTO pacientes (nome, cpf, data_nascimento, telefone, email, endereco)
        VALUES (?, ?, ?, ?, ?, ?)
      `, [
        valores.nome,
        valores.cpf,
        valores.data_nascimento,
        valores.telefone || null,
        valores.email || null,
        valores.endereco || null
      ]);
      paciente = { id: resultado.insertId };
    } catch (erro) {
      if (erro.code !== 'ER_DUP_ENTRY') throw erro;
      paciente = await db.queryOne('SELECT id FROM pacientes WHERE cpf = ? LIMIT 1', [valores.cpf]);
    }
  }

  if (!paciente) {
    erros.cpf = 'Não foi possível localizar ou cadastrar este CPF. Fale com a recepção.';
    return renderAgendar(res, { status: 422, valores, erros, listas });
  }

  const conflitos = await verificarConflitos({
    dentistaId: valores.dentista_id,
    pacienteId: paciente.id,
    dataHora: valores.data_hora_mysql,
    procedimentoId: valores.procedimento_id
  });

  if (conflitos.dentista.length) {
    const conflito = conflitos.dentista[0];
    erros.dentista_id = `Horário ocupado para ${conflito.dentista}: ${formatarDataHoraCurta(conflito.data_hora)}.`;
  }
  if (conflitos.paciente.length) {
    erros.data_hora = 'Este CPF já tem um atendimento nesse horário. Escolha outro horário.';
  }

  if (Object.keys(erros).length) {
    return renderAgendar(res, { status: 422, valores, erros, listas });
  }

  const observacoes = `Solicitação pelo site.${valores.observacoes ? ` ${valores.observacoes}` : ''}`.slice(0, 255);

  const resultado = await db.run(`
    INSERT INTO consultas (paciente_id, dentista_id, procedimento_id, data_hora, status, observacoes)
    VALUES (?, ?, ?, ?, 'agendada', ?)
  `, [
    paciente.id,
    valores.dentista_id,
    valores.procedimento_id,
    valores.data_hora_mysql,
    observacoes
  ]);

  req.session.flash = {
    tipo: 'sucesso',
    mensagem: `Solicitação enviada para ${formatarDataHoraCurta(valores.data_hora_mysql)}. Protocolo #${resultado.insertId}. A recepção confirmará por telefone ou e-mail.`
  };

  return res.redirect('/agendar/confirmado');
}));

router.get('/agendar/confirmado', (req, res) => {
  return res.render('site/confirmado', {
    titulo: 'Solicitação enviada',
    pagina: 'agendar'
  });
});

module.exports = router;
