'use strict';

const express = require('express');
const db = require('../db');
const {
  autenticarPaciente,
  carregarPaciente,
  exigirLoginPaciente,
  regenerarSessao,
  salvarSessao,
  hashSenha,
  verificarSenha
} = require('../auth');
const { rateLimit } = require('../security');
const {
  validarLoginPaciente,
  validarAgendamento,
  validarContatoPaciente,
  validarTrocaSenhaPaciente,
  horarioComercial,
  proximoDiaUtilISO,
  consultaCancelavel,
  formatarDataHoraCurta
} = require('../helpers');
const { verificarConflitos } = require('../agenda');
const asyncHandler = require('../async-handler');

const router = express.Router();

function obterId(req) {
  const id = Number(req.params.id);
  return Number.isInteger(id) && id > 0 ? id : null;
}

function naoEncontrado(res) {
  return res.status(404).render('portal/erro', {
    titulo: 'Consulta não encontrada',
    ativo: 'consultas',
    mensagem: 'Esta consulta não existe ou não pertence ao seu cadastro.'
  });
}

function renderLogin(req, res, { status = 200, cpf = '', erro = null, aviso = null } = {}) {
  return res.status(status).render('portal/login', {
    titulo: 'Entrar no portal',
    cpf,
    erro,
    aviso
  });
}

const limitarLogin = rateLimit({
  janelaMs: 15 * 60 * 1000,
  max: 8,
  chave: (req) => `portal:${req.ip}`,
  aoLimitar: (req, res) => renderLogin(req, res, {
    status: 429,
    cpf: req.body?.cpf || '',
    erro: 'Muitas tentativas de login. Aguarde alguns minutos e tente novamente.'
  })
});

router.get('/login', (req, res) => {
  if (req.paciente) return res.redirect('/portal');
  return renderLogin(req, res, {
    aviso: req.query.saiu ? 'Sessão encerrada com segurança.' : null
  });
});

router.post('/login', limitarLogin, asyncHandler(async (req, res) => {
  if (req.paciente) return res.redirect('/portal');

  const { valores, erros } = validarLoginPaciente(req.body);
  if (Object.keys(erros).length) {
    return renderLogin(req, res, {
      status: 422,
      cpf: valores.cpf,
      erro: Object.values(erros)[0]
    });
  }

  const paciente = await autenticarPaciente(valores.cpf, valores.senha);
  if (!paciente) {
    return renderLogin(req, res, {
      status: 401,
      cpf: valores.cpf,
      erro: 'CPF ou senha inválidos.'
    });
  }

  const destino = req.session.returnToPortal;
  await regenerarSessao(req);
  req.session.pacienteId = paciente.id;
  req.session.flash = {
    tipo: 'sucesso',
    mensagem: `Bem-vindo(a), ${paciente.nome.split(' ')[0]}!`
  };
  await salvarSessao(req);

  const seguro = typeof destino === 'string' && destino.startsWith('/portal') && !destino.startsWith('//');
  return res.redirect(seguro ? destino : '/portal');
}));

router.post('/logout', (req, res) => {
  req.session.destroy(() => res.redirect('/portal/login?saiu=1'));
});

router.use(exigirLoginPaciente);

function carregarConsultasDoPaciente(pacienteId, whereExtra = '', paramsExtra = []) {
  return db.query(`
    SELECT c.id, c.data_hora, c.status, c.observacoes, c.criado_em,
           d.nome AS dentista, d.especialidade,
           pr.nome AS procedimento, pr.descricao, pr.preco, pr.duracao_minutos
      FROM consultas c
      JOIN dentistas d ON d.id = c.dentista_id
      JOIN procedimentos pr ON pr.id = c.procedimento_id
     WHERE c.paciente_id = ? ${whereExtra}
     ORDER BY c.data_hora ASC
  `, [pacienteId, ...paramsExtra]);
}

function comAcoes(consultas) {
  return consultas.map((consulta) => ({
    ...consulta,
    pode_cancelar: consultaCancelavel(consulta)
  }));
}

router.get('/', asyncHandler(async (req, res) => {
  const consultas = comAcoes(await carregarConsultasDoPaciente(req.paciente.id));
  const agora = Date.now();

  const proximas = consultas
    .filter((c) => ['agendada', 'confirmada'].includes(c.status)
      && new Date(String(c.data_hora).replace(' ', 'T')).getTime() >= agora)
    .sort((a, b) => String(a.data_hora).localeCompare(String(b.data_hora)));

  const historico = consultas
    .filter((c) => c.status === 'concluida'
      || c.status === 'cancelada'
      || new Date(String(c.data_hora).replace(' ', 'T')).getTime() < agora)
    .sort((a, b) => String(b.data_hora).localeCompare(String(a.data_hora)))
    .slice(0, 5);

  const resumo = {
    total: consultas.length,
    proximas: proximas.length,
    concluidas: consultas.filter((c) => c.status === 'concluida').length,
    canceladas: consultas.filter((c) => c.status === 'cancelada').length
  };

  return res.render('portal/painel', {
    titulo: 'Meu painel',
    ativo: 'painel',
    proxima: proximas[0] || null,
    historico,
    resumo
  });
}));

router.get('/consultas', asyncHandler(async (req, res) => {
  const visao = ['proximas', 'historico', 'todas'].includes(req.query.visao)
    ? req.query.visao
    : 'proximas';

  let whereExtra = '';
  if (visao === 'proximas') {
    whereExtra = " AND c.data_hora >= NOW() AND c.status IN ('agendada', 'confirmada')";
  } else if (visao === 'historico') {
    whereExtra = " AND (c.data_hora < NOW() OR c.status IN ('concluida', 'cancelada'))";
  }

  const consultas = comAcoes(await carregarConsultasDoPaciente(req.paciente.id, whereExtra));
  if (visao !== 'proximas') {
    consultas.sort((a, b) => String(b.data_hora).localeCompare(String(a.data_hora)));
  }

  const contadoresBrutos = await db.queryOne(`
    SELECT COUNT(*) AS total,
           COALESCE(SUM(data_hora >= NOW() AND status IN ('agendada', 'confirmada')), 0) AS proximas,
           COALESCE(SUM(data_hora < NOW() OR status IN ('concluida', 'cancelada')), 0) AS historico
      FROM consultas
     WHERE paciente_id = ?
  `, [req.paciente.id]);

  const contadores = {
    todas: Number(contadoresBrutos?.total || 0),
    proximas: Number(contadoresBrutos?.proximas || 0),
    historico: Number(contadoresBrutos?.historico || 0)
  };

  return res.render('portal/consultas', {
    titulo: 'Minhas consultas',
    ativo: 'consultas',
    visao,
    consultas,
    contadores
  });
}));

router.get('/consultas/:id', asyncHandler(async (req, res) => {
  const id = obterId(req);
  if (!id) return naoEncontrado(res);

  const consulta = await db.queryOne(`
    SELECT c.id, c.data_hora, c.status, c.observacoes, c.criado_em,
           d.nome AS dentista, d.especialidade, d.cro,
           pr.nome AS procedimento, pr.descricao, pr.preco, pr.duracao_minutos
      FROM consultas c
      JOIN dentistas d ON d.id = c.dentista_id
      JOIN procedimentos pr ON pr.id = c.procedimento_id
     WHERE c.id = ? AND c.paciente_id = ?
     LIMIT 1
  `, [id, req.paciente.id]);

  if (!consulta) return naoEncontrado(res);

  return res.render('portal/consulta', {
    titulo: 'Detalhes da consulta',
    ativo: 'consultas',
    consulta,
    podeCancelar: consultaCancelavel(consulta)
  });
}));

router.post('/consultas/:id/cancelar', asyncHandler(async (req, res) => {
  const id = obterId(req);
  if (!id) return naoEncontrado(res);

  const consulta = await db.queryOne(`
    SELECT id, data_hora, status
      FROM consultas
     WHERE id = ? AND paciente_id = ?
     LIMIT 1
  `, [id, req.paciente.id]);

  if (!consulta) return naoEncontrado(res);

  if (!consultaCancelavel(consulta)) {
    req.session.flash = {
      tipo: 'erro',
      mensagem: 'Esta consulta não pode mais ser cancelada pelo portal. Fale com a recepção.'
    };
    return res.redirect(`/portal/consultas/${id}`);
  }

  await db.run(`
    UPDATE consultas
       SET status = 'cancelada'
     WHERE id = ? AND paciente_id = ?
  `, [id, req.paciente.id]);

  req.session.flash = {
    tipo: 'sucesso',
    mensagem: 'Consulta cancelada. Se precisar, agende um novo horário.'
  };
  return res.redirect(`/portal/consultas/${id}`);
}));

router.get('/agendar', asyncHandler(async (req, res) => {
  const [procedimentos, dentistas] = await Promise.all([
    db.query('SELECT id, nome, descricao, preco, duracao_minutos FROM procedimentos ORDER BY nome ASC'),
    db.query('SELECT id, nome, especialidade FROM dentistas WHERE ativo = 1 ORDER BY nome ASC')
  ]);

  const procedimento = procedimentos.find((p) => String(p.id) === String(req.query.procedimento));
  const dentista = dentistas.find((d) => String(d.id) === String(req.query.dentista));

  return res.render('portal/agendar', {
    titulo: 'Agendar consulta',
    ativo: 'agendar',
    listas: { procedimentos, dentistas },
    valores: {
      procedimento_id: procedimento ? procedimento.id : '',
      dentista_id: dentista ? dentista.id : '',
      data_hora: `${proximoDiaUtilISO()}T09:00`,
      observacoes: ''
    },
    erros: {}
  });
}));

router.post('/agendar', asyncHandler(async (req, res) => {
  const { valores, erros } = validarAgendamento(req.body);

  const [procedimentos, dentistas] = await Promise.all([
    db.query('SELECT id, nome, descricao, preco, duracao_minutos FROM procedimentos ORDER BY nome ASC'),
    db.query('SELECT id, nome, especialidade FROM dentistas WHERE ativo = 1 ORDER BY nome ASC')
  ]);

  const procedimento = procedimentos.find((p) => Number(p.id) === Number(valores.procedimento_id));
  const dentista = dentistas.find((d) => Number(d.id) === Number(valores.dentista_id));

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
    return res.status(422).render('portal/agendar', {
      titulo: 'Agendar consulta',
      ativo: 'agendar',
      listas: { procedimentos, dentistas },
      valores,
      erros
    });
  }

  const conflitos = await verificarConflitos({
    dentistaId: valores.dentista_id,
    pacienteId: req.paciente.id,
    dataHora: valores.data_hora_mysql,
    procedimentoId: valores.procedimento_id
  });

  if (conflitos.dentista.length) {
    const conflito = conflitos.dentista[0];
    erros.dentista_id = `Horário ocupado para ${conflito.dentista}: ${formatarDataHoraCurta(conflito.data_hora)}.`;
  }
  if (conflitos.paciente.length) {
    erros.data_hora = 'Você já tem um atendimento nesse horário. Escolha outro.';
  }

  if (Object.keys(erros).length) {
    return res.status(422).render('portal/agendar', {
      titulo: 'Agendar consulta',
      ativo: 'agendar',
      listas: { procedimentos, dentistas },
      valores,
      erros
    });
  }

  const observacoes = `Solicitação pelo portal.${valores.observacoes ? ` ${valores.observacoes}` : ''}`.slice(0, 255);

  const resultado = await db.run(`
    INSERT INTO consultas (paciente_id, dentista_id, procedimento_id, data_hora, status, observacoes)
    VALUES (?, ?, ?, ?, 'agendada', ?)
  `, [
    req.paciente.id,
    valores.dentista_id,
    valores.procedimento_id,
    valores.data_hora_mysql,
    observacoes
  ]);

  req.session.flash = {
    tipo: 'sucesso',
    mensagem: `Solicitação enviada para ${formatarDataHoraCurta(valores.data_hora_mysql)}. A recepção confirmará o horário.`
  };
  return res.redirect(`/portal/consultas/${resultado.insertId}`);
}));

router.get('/perfil', asyncHandler(async (req, res) => {
  const paciente = await db.queryOne(`
    SELECT id, nome, cpf, data_nascimento, telefone, email, endereco,
           senha IS NOT NULL AS portal_ativo
      FROM pacientes
     WHERE id = ?
     LIMIT 1
  `, [req.paciente.id]);

  if (!paciente) return naoEncontrado(res);

  return res.render('portal/perfil', {
    titulo: 'Meus dados',
    ativo: 'perfil',
    paciente,
    valores: {
      telefone: paciente.telefone || '',
      email: paciente.email || ''
    },
    erros: {}
  });
}));

router.post('/perfil', asyncHandler(async (req, res) => {
  const paciente = await db.queryOne(`
    SELECT id, nome, cpf, data_nascimento, telefone, email, endereco, senha,
           senha IS NOT NULL AS portal_ativo
      FROM pacientes
     WHERE id = ?
     LIMIT 1
  `, [req.paciente.id]);

  if (!paciente) return naoEncontrado(res);

  const contato = validarContatoPaciente(req.body);
  const troca = validarTrocaSenhaPaciente(req.body);
  const erros = { ...contato.erros, ...troca.erros };

  if (!Object.keys(erros).length && troca.valores.nova_senha) {
    if (!verificarSenha(troca.valores.senha_atual, paciente.senha)) {
      erros.senha_atual = 'Senha atual incorreta.';
    }
  }

  if (Object.keys(erros).length) {
    return res.status(422).render('portal/perfil', {
      titulo: 'Meus dados',
      ativo: 'perfil',
      paciente,
      valores: contato.valores,
      erros
    });
  }

  const novoHash = troca.valores.nova_senha ? hashSenha(troca.valores.nova_senha) : null;

  await db.run(`
    UPDATE pacientes
       SET telefone = ?, email = ?, senha = COALESCE(?, senha)
     WHERE id = ?
  `, [contato.valores.telefone || null, contato.valores.email || null, novoHash, req.paciente.id]);

  req.session.flash = {
    tipo: 'sucesso',
    mensagem: troca.valores.nova_senha
      ? 'Dados de contato e senha atualizados.'
      : 'Dados de contato atualizados.'
  };
  return res.redirect('/portal/perfil');
}));

module.exports = router;
