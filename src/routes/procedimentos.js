'use strict';

const express = require('express');
const db = require('../db');
const { exigirLogin, exigirPerfil } = require('../auth');
const { normalizarTexto, validarProcedimento, paginacao } = require('../helpers');
const asyncHandler = require('../async-handler');

const router = express.Router();

router.use(exigirLogin);

const podeEditar = exigirPerfil('admin', 'financeiro');

function obterId(req) {
  const id = Number(req.params.id);
  return Number.isInteger(id) && id > 0 ? id : null;
}

function naoEncontrado(res) {
  return res.status(404).render('erros/404', {
    titulo: 'Procedimento não encontrado',
    ativo: 'procedimentos',
    mensagem: 'O procedimento solicitado não existe ou foi removido.'
  });
}

router.get('/', asyncHandler(async (req, res) => {
  const q = normalizarTexto(req.query.q);
  const pagina = Number(req.query.page) || 1;
  const params = [];
  let where = '1 = 1';

  if (q) {
    where += ' AND (pr.nome LIKE ? OR pr.descricao LIKE ?)';
    params.push(`%${q}%`, `%${q}%`);
  }

  const total = await db.queryOne(`SELECT COUNT(*) AS total FROM procedimentos pr WHERE ${where}`, params);
  const pag = paginacao(total?.total, pagina, 9);

  const procedimentos = await db.query(`
    SELECT pr.*,
           COUNT(c.id) AS total_consultas,
           COALESCE(SUM(CASE WHEN c.status = 'concluida' THEN pr.preco ELSE 0 END), 0) AS receita
      FROM procedimentos pr
      LEFT JOIN consultas c ON c.procedimento_id = pr.id
     WHERE ${where}
     GROUP BY pr.id
     ORDER BY pr.nome ASC
     LIMIT ? OFFSET ?
  `, [...params, pag.porPagina, pag.offset]);

  return res.render('procedimentos/index', {
    titulo: 'Procedimentos',
    subtitulo: 'Catálogo de serviços e valores',
    ativo: 'procedimentos',
    procedimentos,
    paginacao: pag,
    filtros: { q }
  });
}));

router.get('/novo', podeEditar, (req, res) => {
  return res.render('procedimentos/form', {
    titulo: 'Novo procedimento',
    subtitulo: 'Adicione um serviço ao catálogo',
    ativo: 'procedimentos',
    modo: 'novo',
    procedimento: null,
    valores: { duracao_minutos: 30 },
    erros: {}
  });
});

router.post('/', podeEditar, asyncHandler(async (req, res) => {
  const { valores, erros } = validarProcedimento(req.body);

  if (Object.keys(erros).length) {
    return res.status(422).render('procedimentos/form', {
      titulo: 'Novo procedimento',
      subtitulo: 'Adicione um serviço ao catálogo',
      ativo: 'procedimentos',
      modo: 'novo',
      procedimento: null,
      valores,
      erros
    });
  }

  const resultado = await db.run(`
    INSERT INTO procedimentos (nome, descricao, preco, duracao_minutos)
    VALUES (?, ?, ?, ?)
  `, [
    valores.nome,
    valores.descricao || null,
    Number(valores.preco),
    Number(valores.duracao_minutos)
  ]);

  req.session.flash = { tipo: 'sucesso', mensagem: 'Procedimento cadastrado com sucesso.' };
  return res.redirect(`/procedimentos/${resultado.insertId}/editar`);
}));

router.get('/:id/editar', podeEditar, asyncHandler(async (req, res) => {
  const id = obterId(req);
  if (!id) return naoEncontrado(res);

  const procedimento = await db.queryOne('SELECT * FROM procedimentos WHERE id = ? LIMIT 1', [id]);
  if (!procedimento) return naoEncontrado(res);

  return res.render('procedimentos/form', {
    titulo: `Editar ${procedimento.nome}`,
    subtitulo: 'Atualize as informações do serviço',
    ativo: 'procedimentos',
    modo: 'editar',
    procedimento,
    valores: procedimento,
    erros: {}
  });
}));

router.post('/:id', podeEditar, asyncHandler(async (req, res) => {
  const id = obterId(req);
  if (!id) return naoEncontrado(res);

  const procedimento = await db.queryOne('SELECT * FROM procedimentos WHERE id = ? LIMIT 1', [id]);
  if (!procedimento) return naoEncontrado(res);

  const { valores, erros } = validarProcedimento(req.body);

  if (Object.keys(erros).length) {
    return res.status(422).render('procedimentos/form', {
      titulo: `Editar ${procedimento.nome}`,
      subtitulo: 'Atualize as informações do serviço',
      ativo: 'procedimentos',
      modo: 'editar',
      procedimento,
      valores,
      erros
    });
  }

  await db.run(`
    UPDATE procedimentos
       SET nome = ?, descricao = ?, preco = ?, duracao_minutos = ?
     WHERE id = ?
  `, [
    valores.nome,
    valores.descricao || null,
    Number(valores.preco),
    Number(valores.duracao_minutos),
    id
  ]);

  req.session.flash = { tipo: 'sucesso', mensagem: 'Procedimento atualizado com sucesso.' };
  return res.redirect('/procedimentos');
}));

router.post('/:id/excluir', podeEditar, asyncHandler(async (req, res) => {
  const id = obterId(req);
  if (!id) return naoEncontrado(res);

  const procedimento = await db.queryOne('SELECT id, nome FROM procedimentos WHERE id = ? LIMIT 1', [id]);
  if (!procedimento) return naoEncontrado(res);

  const consultas = await db.queryOne('SELECT COUNT(*) AS total FROM consultas WHERE procedimento_id = ?', [id]);

  if (Number(consultas?.total || 0) > 0) {
    req.session.flash = {
      tipo: 'erro',
      mensagem: `Não é possível excluir ${procedimento.nome}: existem consultas usando este procedimento.`
    };
    return res.redirect('/procedimentos');
  }

  await db.run('DELETE FROM procedimentos WHERE id = ?', [id]);
  req.session.flash = { tipo: 'sucesso', mensagem: 'Procedimento excluído.' };
  return res.redirect('/procedimentos');
}));

module.exports = router;
