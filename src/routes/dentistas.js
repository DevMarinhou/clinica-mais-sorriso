'use strict';

const express = require('express');
const db = require('../db');
const { exigirLogin, exigirAdmin } = require('../auth');
const { normalizarTexto, validarDentista, paginacao } = require('../helpers');
const asyncHandler = require('../async-handler');

const router = express.Router();

router.use(exigirLogin);

function obterId(req) {
  const id = Number(req.params.id);
  return Number.isInteger(id) && id > 0 ? id : null;
}

function naoEncontrado(res) {
  return res.status(404).render('erros/404', {
    titulo: 'Dentista não encontrado',
    ativo: 'dentistas',
    mensagem: 'O dentista solicitado não existe ou foi removido.'
  });
}

router.get('/', asyncHandler(async (req, res) => {
  const q = normalizarTexto(req.query.q);
  const ativo = ['1', '0'].includes(String(req.query.ativo)) ? String(req.query.ativo) : '';
  const pagina = Number(req.query.page) || 1;
  const params = [];
  let where = '1 = 1';

  if (q) {
    where += ' AND (d.nome LIKE ? OR d.cro LIKE ? OR d.especialidade LIKE ? OR d.email LIKE ?)';
    params.push(`%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`);
  }

  if (ativo !== '') {
    where += ' AND d.ativo = ?';
    params.push(Number(ativo));
  }

  const total = await db.queryOne(`SELECT COUNT(*) AS total FROM dentistas d WHERE ${where}`, params);
  const pag = paginacao(total?.total, pagina, 9);

  const dentistas = await db.query(`
    SELECT d.*,
           (SELECT COUNT(*) FROM consultas c WHERE c.dentista_id = d.id) AS total_consultas,
           (SELECT COUNT(*) FROM consultas c
             WHERE c.dentista_id = d.id
               AND c.data_hora >= NOW()
               AND c.status IN ('agendada', 'confirmada')) AS proximas
      FROM dentistas d
     WHERE ${where}
     ORDER BY d.ativo DESC, d.nome ASC
     LIMIT ? OFFSET ?
  `, [...params, pag.porPagina, pag.offset]);

  return res.render('dentistas/index', {
    titulo: 'Dentistas',
    subtitulo: 'Equipe e agenda de atendimento',
    ativo: 'dentistas',
    dentistas,
    paginacao: pag,
    filtros: { q, ativo }
  });
}));

router.get('/novo', exigirAdmin, (req, res) => {
  return res.render('dentistas/form', {
    titulo: 'Novo dentista',
    subtitulo: 'Cadastre um profissional da equipe',
    ativo: 'dentistas',
    modo: 'novo',
    dentista: null,
    valores: { ativo: 1 },
    erros: {}
  });
});

router.post('/', exigirAdmin, asyncHandler(async (req, res) => {
  const { valores, erros } = validarDentista(req.body);

  if (Object.keys(erros).length) {
    return res.status(422).render('dentistas/form', {
      titulo: 'Novo dentista',
      subtitulo: 'Cadastre um profissional da equipe',
      ativo: 'dentistas',
      modo: 'novo',
      dentista: null,
      valores,
      erros
    });
  }

  try {
    const resultado = await db.run(`
      INSERT INTO dentistas (nome, cro, especialidade, telefone, email, ativo)
      VALUES (?, ?, ?, ?, ?, ?)
    `, [
      valores.nome,
      valores.cro,
      valores.especialidade || null,
      valores.telefone || null,
      valores.email || null,
      valores.ativo
    ]);

    req.session.flash = { tipo: 'sucesso', mensagem: 'Dentista cadastrado com sucesso.' };
    return res.redirect(`/dentistas/${resultado.insertId}`);
  } catch (erro) {
    if (erro.code === 'ER_DUP_ENTRY') {
      erros.cro = 'Já existe um dentista com este CRO.';
      return res.status(422).render('dentistas/form', {
        titulo: 'Novo dentista',
        subtitulo: 'Cadastre um profissional da equipe',
        ativo: 'dentistas',
        modo: 'novo',
        dentista: null,
        valores,
        erros
      });
    }
    throw erro;
  }
}));

router.get('/:id', asyncHandler(async (req, res) => {
  const id = obterId(req);
  if (!id) return naoEncontrado(res);

  const dentista = await db.queryOne('SELECT * FROM dentistas WHERE id = ? LIMIT 1', [id]);
  if (!dentista) return naoEncontrado(res);

  const [consultas, resumo] = await Promise.all([
    db.query(`
      SELECT c.*, p.nome AS paciente, pr.nome AS procedimento, pr.preco, pr.duracao_minutos
        FROM consultas c
        JOIN pacientes p ON p.id = c.paciente_id
        JOIN procedimentos pr ON pr.id = c.procedimento_id
       WHERE c.dentista_id = ?
       ORDER BY c.data_hora DESC
       LIMIT 30
    `, [id]),
    db.queryOne(`
      SELECT COUNT(*) AS total,
             COALESCE(SUM(status = 'concluida'), 0) AS concluidas,
             COALESCE(SUM(data_hora >= NOW() AND status IN ('agendada', 'confirmada')), 0) AS proximas
        FROM consultas
       WHERE dentista_id = ?
    `, [id])
  ]);

  return res.render('dentistas/show', {
    titulo: dentista.nome,
    subtitulo: dentista.especialidade || 'Profissional da clínica',
    ativo: 'dentistas',
    dentista,
    consultas,
    resumo: {
      total: Number(resumo?.total || 0),
      concluidas: Number(resumo?.concluidas || 0),
      proximas: Number(resumo?.proximas || 0)
    }
  });
}));

router.get('/:id/editar', exigirAdmin, asyncHandler(async (req, res) => {
  const id = obterId(req);
  if (!id) return naoEncontrado(res);

  const dentista = await db.queryOne('SELECT * FROM dentistas WHERE id = ? LIMIT 1', [id]);
  if (!dentista) return naoEncontrado(res);

  return res.render('dentistas/form', {
    titulo: `Editar ${dentista.nome}`,
    subtitulo: 'Atualize os dados do profissional',
    ativo: 'dentistas',
    modo: 'editar',
    dentista,
    valores: dentista,
    erros: {}
  });
}));

router.post('/:id', exigirAdmin, asyncHandler(async (req, res) => {
  const id = obterId(req);
  if (!id) return naoEncontrado(res);

  const dentista = await db.queryOne('SELECT * FROM dentistas WHERE id = ? LIMIT 1', [id]);
  if (!dentista) return naoEncontrado(res);

  const { valores, erros } = validarDentista(req.body);

  if (Object.keys(erros).length) {
    return res.status(422).render('dentistas/form', {
      titulo: `Editar ${dentista.nome}`,
      subtitulo: 'Atualize os dados do profissional',
      ativo: 'dentistas',
      modo: 'editar',
      dentista,
      valores,
      erros
    });
  }

  try {
    await db.run(`
      UPDATE dentistas
         SET nome = ?, cro = ?, especialidade = ?, telefone = ?, email = ?, ativo = ?
       WHERE id = ?
    `, [
      valores.nome,
      valores.cro,
      valores.especialidade || null,
      valores.telefone || null,
      valores.email || null,
      valores.ativo,
      id
    ]);

    req.session.flash = { tipo: 'sucesso', mensagem: 'Dentista atualizado com sucesso.' };
    return res.redirect(`/dentistas/${id}`);
  } catch (erro) {
    if (erro.code === 'ER_DUP_ENTRY') {
      erros.cro = 'Já existe outro dentista com este CRO.';
      return res.status(422).render('dentistas/form', {
        titulo: `Editar ${dentista.nome}`,
        subtitulo: 'Atualize os dados do profissional',
        ativo: 'dentistas',
        modo: 'editar',
        dentista,
        valores,
        erros
      });
    }
    throw erro;
  }
}));

router.post('/:id/excluir', exigirAdmin, asyncHandler(async (req, res) => {
  const id = obterId(req);
  if (!id) return naoEncontrado(res);

  const dentista = await db.queryOne('SELECT id, nome FROM dentistas WHERE id = ? LIMIT 1', [id]);
  if (!dentista) return naoEncontrado(res);

  const consultas = await db.queryOne('SELECT COUNT(*) AS total FROM consultas WHERE dentista_id = ?', [id]);

  if (Number(consultas?.total || 0) > 0) {
    req.session.flash = {
      tipo: 'erro',
      mensagem: `Não é possível excluir ${dentista.nome}: existem consultas vinculadas. Desative o cadastro em vez de excluir.`
    };
    return res.redirect(`/dentistas/${id}`);
  }

  await db.run('DELETE FROM dentistas WHERE id = ?', [id]);
  req.session.flash = { tipo: 'sucesso', mensagem: 'Dentista excluído.' };
  return res.redirect('/dentistas');
}));

module.exports = router;
