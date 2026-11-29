'use strict';

const express = require('express');
const db = require('../db');
const { exigirLogin, exigirPerfil } = require('../auth');
const {
  normalizarTexto,
  validarConsulta,
  STATUS_CONSULTA,
  STATUS_VALORES,
  dataValida,
  dataHoraValida,
  hojeISO,
  paginacao,
  formatarDataHoraCurta,
  paraInputDataHora
} = require('../helpers');
const { verificarConflitos } = require('../agenda');
const asyncHandler = require('../async-handler');

const router = express.Router();

router.use(exigirLogin);

router.use((req, res, next) => {
  res.locals.podeGerenciarConsultas = ['admin', 'recepcao'].includes(req.usuario.perfil);
  next();
});

const podeGerenciar = exigirPerfil('admin', 'recepcao');

function obterId(req) {
  const id = Number(req.params.id);
  return Number.isInteger(id) && id > 0 ? id : null;
}

function naoEncontrado(res) {
  return res.status(404).render('erros/404', {
    titulo: 'Consulta não encontrada',
    ativo: 'consultas',
    mensagem: 'O agendamento solicitado não existe ou foi removido.'
  });
}

async function carregarListas() {
  const [pacientes, dentistas, procedimentos] = await Promise.all([
    db.query('SELECT id, nome, cpf FROM pacientes ORDER BY nome ASC'),
    db.query('SELECT id, nome, especialidade, ativo FROM dentistas ORDER BY ativo DESC, nome ASC'),
    db.query('SELECT id, nome, preco, duracao_minutos FROM procedimentos ORDER BY nome ASC')
  ]);
  return { pacientes, dentistas, procedimentos };
}

function renderForm(res, dados) {
  return res.status(dados.status || 200).render('consultas/form', {
    titulo: dados.titulo,
    subtitulo: dados.subtitulo,
    ativo: 'consultas',
    modo: dados.modo,
    valores: dados.valores,
    erros: dados.erros,
    listas: dados.listas,
    consulta: dados.consulta || null
  });
}

router.get('/', asyncHandler(async (req, res) => {
  const visao = ['hoje', 'proximas', 'todas', 'concluidas', 'canceladas'].includes(req.query.visao)
    ? req.query.visao
    : 'hoje';
  const q = normalizarTexto(req.query.q);
  const dentistaId = Number(req.query.dentista_id) || 0;
  const dataFiltro = dataValida(req.query.data) ? req.query.data : '';
  const pagina = Number(req.query.page) || 1;

  const params = [];
  let where = '1 = 1';

  if (visao === 'hoje') {
    where += ' AND DATE(c.data_hora) = ?';
    params.push(dataFiltro || hojeISO());
  } else if (visao === 'proximas') {
    where += " AND c.data_hora >= NOW() AND c.status IN ('agendada', 'confirmada')";
    if (dataFiltro) {
      where += ' AND DATE(c.data_hora) = ?';
      params.push(dataFiltro);
    }
  } else if (visao === 'concluidas') {
    where += " AND c.status = 'concluida'";
    if (dataFiltro) {
      where += ' AND DATE(c.data_hora) = ?';
      params.push(dataFiltro);
    }
  } else if (visao === 'canceladas') {
    where += " AND c.status = 'cancelada'";
    if (dataFiltro) {
      where += ' AND DATE(c.data_hora) = ?';
      params.push(dataFiltro);
    }
  } else if (dataFiltro) {
    where += ' AND DATE(c.data_hora) = ?';
    params.push(dataFiltro);
  }

  if (dentistaId) {
    where += ' AND c.dentista_id = ?';
    params.push(dentistaId);
  }

  if (q) {
    where += ' AND (p.nome LIKE ? OR pr.nome LIKE ? OR d.nome LIKE ?)';
    params.push(`%${q}%`, `%${q}%`, `%${q}%`);
  }

  const total = await db.queryOne(`
    SELECT COUNT(*) AS total
      FROM consultas c
      JOIN pacientes p ON p.id = c.paciente_id
      JOIN dentistas d ON d.id = c.dentista_id
      JOIN procedimentos pr ON pr.id = c.procedimento_id
     WHERE ${where}
  `, params);

  const pag = paginacao(total?.total, pagina, 10);
  const ordem = ['todas', 'concluidas', 'canceladas'].includes(visao) ? 'DESC' : 'ASC';

  const [consultas, contadoresBrutos, dentistas] = await Promise.all([
    db.query(`
      SELECT c.*,
             p.nome AS paciente, p.cpf AS paciente_cpf,
             d.nome AS dentista,
             pr.nome AS procedimento, pr.preco, pr.duracao_minutos
        FROM consultas c
        JOIN pacientes p ON p.id = c.paciente_id
        JOIN dentistas d ON d.id = c.dentista_id
        JOIN procedimentos pr ON pr.id = c.procedimento_id
       WHERE ${where}
       ORDER BY c.data_hora ${ordem}
       LIMIT ? OFFSET ?
    `, [...params, pag.porPagina, pag.offset]),
    db.queryOne(`
      SELECT COALESCE(SUM(DATE(data_hora) = CURDATE() AND status <> 'cancelada'), 0) AS hoje,
             COALESCE(SUM(data_hora >= NOW() AND status IN ('agendada', 'confirmada')), 0) AS proximas,
             COUNT(*) AS todas,
             COALESCE(SUM(status = 'concluida'), 0) AS concluidas,
             COALESCE(SUM(status = 'cancelada'), 0) AS canceladas
        FROM consultas
    `),
    db.query('SELECT id, nome FROM dentistas ORDER BY ativo DESC, nome ASC')
  ]);

  const contadores = {
    hoje: Number(contadoresBrutos?.hoje || 0),
    proximas: Number(contadoresBrutos?.proximas || 0),
    todas: Number(contadoresBrutos?.todas || 0),
    concluidas: Number(contadoresBrutos?.concluidas || 0),
    canceladas: Number(contadoresBrutos?.canceladas || 0)
  };

  return res.render('consultas/index', {
    titulo: 'Consultas',
    subtitulo: 'Agenda, confirmações e histórico de atendimentos',
    ativo: 'consultas',
    visao,
    consultas,
    paginacao: pag,
    filtros: { q, dentista_id: dentistaId, data: dataFiltro },
    contadores,
    dentistas,
    statusOpcoes: STATUS_CONSULTA
  });
}));

router.get('/nova', podeGerenciar, asyncHandler(async (req, res) => {
  const listas = await carregarListas();
  const dataParam = dataValida(req.query.data) ? req.query.data : hojeISO();
  const horaParam = /^\d{2}:\d{2}$/.test(String(req.query.hora || '')) ? req.query.hora : '09:00';

  return renderForm(res, {
    titulo: 'Novo agendamento',
    subtitulo: 'Reserve um horário para o paciente',
    modo: 'nova',
    valores: {
      paciente_id: Number(req.query.paciente_id) || '',
      dentista_id: Number(req.query.dentista_id) || '',
      procedimento_id: Number(req.query.procedimento_id) || '',
      data_hora: `${dataParam}T${horaParam}`,
      status: 'agendada',
      observacoes: ''
    },
    erros: {},
    listas
  });
}));

router.post('/', podeGerenciar, asyncHandler(async (req, res) => {
  const { valores, erros } = validarConsulta(req.body);
  const listas = await carregarListas();

  const [paciente, dentista, procedimento] = await Promise.all([
    valores.paciente_id ? db.queryOne('SELECT id, nome FROM pacientes WHERE id = ? LIMIT 1', [valores.paciente_id]) : null,
    valores.dentista_id ? db.queryOne('SELECT id, nome, ativo FROM dentistas WHERE id = ? LIMIT 1', [valores.dentista_id]) : null,
    valores.procedimento_id ? db.queryOne('SELECT id, nome, preco, duracao_minutos FROM procedimentos WHERE id = ? LIMIT 1', [valores.procedimento_id]) : null
  ]);

  if (valores.paciente_id && !paciente) erros.paciente_id = 'Paciente não encontrado.';
  if (valores.dentista_id && !dentista) erros.dentista_id = 'Dentista não encontrado.';
  if (dentista && !dentista.ativo) erros.dentista_id = 'Este dentista está inativo e não pode receber novos agendamentos.';
  if (valores.procedimento_id && !procedimento) erros.procedimento_id = 'Procedimento não encontrado.';

  if (!erros.data_hora && dataHoraValida(valores.data_hora)) {
    const escolhido = new Date(valores.data_hora);
    if (escolhido.getTime() < Date.now() - 5 * 60 * 1000) {
      erros.data_hora = 'Escolha um horário a partir de agora.';
    }
  }

  if (Object.keys(erros).length) {
    return renderForm(res, {
      status: 422,
      titulo: 'Novo agendamento',
      subtitulo: 'Reserve um horário para o paciente',
      modo: 'nova',
      valores,
      erros,
      listas
    });
  }

  const conflitos = await verificarConflitos({
    dentistaId: valores.dentista_id,
    pacienteId: valores.paciente_id,
    dataHora: valores.data_hora_mysql,
    procedimentoId: valores.procedimento_id
  });

  if (conflitos.dentista.length) {
    const c = conflitos.dentista[0];
    erros.dentista_id = `Horário ocupado para ${c.dentista}: ${formatarDataHoraCurta(c.data_hora)} (${c.procedimento}).`;
  }
  if (conflitos.paciente.length) {
    const c = conflitos.paciente[0];
    erros.paciente_id = `${c.paciente} já tem atendimento em ${formatarDataHoraCurta(c.data_hora)} (${c.procedimento}).`;
  }

  if (Object.keys(erros).length) {
    return renderForm(res, {
      status: 422,
      titulo: 'Novo agendamento',
      subtitulo: 'Reserve um horário para o paciente',
      modo: 'nova',
      valores,
      erros,
      listas
    });
  }

  const resultado = await db.run(`
    INSERT INTO consultas (paciente_id, dentista_id, procedimento_id, data_hora, status, observacoes)
    VALUES (?, ?, ?, ?, ?, ?)
  `, [
    valores.paciente_id,
    valores.dentista_id,
    valores.procedimento_id,
    valores.data_hora_mysql,
    valores.status,
    valores.observacoes || null
  ]);

  req.session.flash = { tipo: 'sucesso', mensagem: 'Consulta agendada com sucesso.' };
  return res.redirect(`/consultas/${resultado.insertId}`);
}));

router.get('/:id', asyncHandler(async (req, res) => {
  const id = obterId(req);
  if (!id) return naoEncontrado(res);

  const consulta = await db.queryOne(`
    SELECT c.*,
           p.nome AS paciente, p.cpf AS paciente_cpf, p.telefone AS paciente_telefone,
           p.email AS paciente_email, p.data_nascimento,
           d.nome AS dentista, d.cro, d.especialidade,
           pr.nome AS procedimento, pr.preco, pr.duracao_minutos, pr.descricao
      FROM consultas c
      JOIN pacientes p ON p.id = c.paciente_id
      JOIN dentistas d ON d.id = c.dentista_id
      JOIN procedimentos pr ON pr.id = c.procedimento_id
     WHERE c.id = ?
     LIMIT 1
  `, [id]);

  if (!consulta) return naoEncontrado(res);

  return res.render('consultas/show', {
    titulo: `Consulta #${consulta.id}`,
    subtitulo: 'Detalhes do agendamento',
    ativo: 'consultas',
    consulta,
    statusOpcoes: STATUS_CONSULTA
  });
}));

router.get('/:id/editar', podeGerenciar, asyncHandler(async (req, res) => {
  const id = obterId(req);
  if (!id) return naoEncontrado(res);

  const consulta = await db.queryOne('SELECT * FROM consultas WHERE id = ? LIMIT 1', [id]);
  if (!consulta) return naoEncontrado(res);

  const listas = await carregarListas();

  return renderForm(res, {
    titulo: `Editar consulta #${consulta.id}`,
    subtitulo: 'Atualize o agendamento',
    modo: 'editar',
    valores: { ...consulta, data_hora: paraInputDataHora(consulta.data_hora) },
    erros: {},
    listas,
    consulta
  });
}));

router.post('/:id', podeGerenciar, asyncHandler(async (req, res) => {
  const id = obterId(req);
  if (!id) return naoEncontrado(res);

  const consulta = await db.queryOne('SELECT * FROM consultas WHERE id = ? LIMIT 1', [id]);
  if (!consulta) return naoEncontrado(res);

  const { valores, erros } = validarConsulta(req.body);
  const listas = await carregarListas();

  const [paciente, dentista, procedimento] = await Promise.all([
    valores.paciente_id ? db.queryOne('SELECT id, nome FROM pacientes WHERE id = ? LIMIT 1', [valores.paciente_id]) : null,
    valores.dentista_id ? db.queryOne('SELECT id, nome, ativo FROM dentistas WHERE id = ? LIMIT 1', [valores.dentista_id]) : null,
    valores.procedimento_id ? db.queryOne('SELECT id, nome, preco, duracao_minutos FROM procedimentos WHERE id = ? LIMIT 1', [valores.procedimento_id]) : null
  ]);

  if (valores.paciente_id && !paciente) erros.paciente_id = 'Paciente não encontrado.';
  if (valores.dentista_id && !dentista) erros.dentista_id = 'Dentista não encontrado.';
  if (dentista && !dentista.ativo && dentista.id !== consulta.dentista_id) {
    erros.dentista_id = 'Este dentista está inativo e não pode receber novos agendamentos.';
  }
  if (valores.procedimento_id && !procedimento) erros.procedimento_id = 'Procedimento não encontrado.';

  if (Object.keys(erros).length) {
    return renderForm(res, {
      status: 422,
      titulo: `Editar consulta #${consulta.id}`,
      subtitulo: 'Atualize o agendamento',
      modo: 'editar',
      valores,
      erros,
      listas,
      consulta
    });
  }

  const conflitos = await verificarConflitos({
    dentistaId: valores.dentista_id,
    pacienteId: valores.paciente_id,
    dataHora: valores.data_hora_mysql,
    procedimentoId: valores.procedimento_id,
    ignorarId: id
  });

  if (conflitos.dentista.length) {
    const c = conflitos.dentista[0];
    erros.dentista_id = `Horário ocupado para ${c.dentista}: ${formatarDataHoraCurta(c.data_hora)} (${c.procedimento}).`;
  }
  if (conflitos.paciente.length) {
    const c = conflitos.paciente[0];
    erros.paciente_id = `${c.paciente} já tem atendimento em ${formatarDataHoraCurta(c.data_hora)} (${c.procedimento}).`;
  }

  if (Object.keys(erros).length) {
    return renderForm(res, {
      status: 422,
      titulo: `Editar consulta #${consulta.id}`,
      subtitulo: 'Atualize o agendamento',
      modo: 'editar',
      valores,
      erros,
      listas,
      consulta
    });
  }

  await db.run(`
    UPDATE consultas
       SET paciente_id = ?, dentista_id = ?, procedimento_id = ?,
           data_hora = ?, status = ?, observacoes = ?
     WHERE id = ?
  `, [
    valores.paciente_id,
    valores.dentista_id,
    valores.procedimento_id,
    valores.data_hora_mysql,
    valores.status,
    valores.observacoes || null,
    id
  ]);

  req.session.flash = { tipo: 'sucesso', mensagem: 'Consulta atualizada com sucesso.' };
  return res.redirect(`/consultas/${id}`);
}));

router.post('/:id/status', podeGerenciar, asyncHandler(async (req, res) => {
  const id = obterId(req);
  if (!id) return naoEncontrado(res);

  const consulta = await db.queryOne('SELECT id, status FROM consultas WHERE id = ? LIMIT 1', [id]);
  if (!consulta) return naoEncontrado(res);

  const novoStatus = String(req.body.status || '');
  if (!STATUS_VALORES.includes(novoStatus)) {
    req.session.flash = { tipo: 'erro', mensagem: 'Status inválido.' };
    return res.redirect(`/consultas/${id}`);
  }

  await db.run('UPDATE consultas SET status = ? WHERE id = ?', [novoStatus, id]);

  const rotulo = STATUS_CONSULTA.find((s) => s.valor === novoStatus)?.label || novoStatus;
  req.session.flash = { tipo: 'sucesso', mensagem: `Status atualizado para “${rotulo}”.` };
  return res.redirect(`/consultas/${id}`);
}));

router.post('/:id/excluir', podeGerenciar, asyncHandler(async (req, res) => {
  const id = obterId(req);
  if (!id) return naoEncontrado(res);

  const consulta = await db.queryOne('SELECT id FROM consultas WHERE id = ? LIMIT 1', [id]);
  if (!consulta) return naoEncontrado(res);

  await db.run('DELETE FROM consultas WHERE id = ?', [id]);
  req.session.flash = { tipo: 'sucesso', mensagem: 'Consulta excluída.' };
  return res.redirect('/consultas');
}));

module.exports = router;
