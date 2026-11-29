'use strict';

const express = require('express');
const db = require('../db');
const { exigirLogin, exigirAdmin, hashSenha } = require('../auth');
const { normalizarTexto, validarUsuario, paginacao, PERFIS } = require('../helpers');
const asyncHandler = require('../async-handler');

const router = express.Router();

router.use(exigirLogin, exigirAdmin);

function obterId(req) {
  const id = Number(req.params.id);
  return Number.isInteger(id) && id > 0 ? id : null;
}

function naoEncontrado(res) {
  return res.status(404).render('erros/404', {
    titulo: 'Usuário não encontrado',
    ativo: 'usuarios',
    mensagem: 'O usuário solicitado não existe.'
  });
}

function renderForm(res, dados) {
  return res.status(dados.status || 200).render('usuarios/form', {
    titulo: dados.titulo,
    subtitulo: dados.subtitulo,
    ativo: 'usuarios',
    modo: dados.modo,
    registro: dados.registro || null,
    valores: dados.valores,
    erros: dados.erros,
    perfis: PERFIS
  });
}

router.get('/', asyncHandler(async (req, res) => {
  const q = normalizarTexto(req.query.q);
  const pagina = Number(req.query.page) || 1;
  const params = [];
  let where = '1 = 1';

  if (q) {
    where += ' AND (nome_usuario LIKE ? OR nome_completo LIKE ?)';
    params.push(`%${q}%`, `%${q}%`);
  }

  const total = await db.queryOne(`SELECT COUNT(*) AS total FROM usuarios WHERE ${where}`, params);
  const pag = paginacao(total?.total, pagina, 10);

  const usuarios = await db.query(`
    SELECT id, nome_usuario, nome_completo, perfil, ativo, criado_em
      FROM usuarios
     WHERE ${where}
     ORDER BY ativo DESC, nome_completo ASC
     LIMIT ? OFFSET ?
  `, [...params, pag.porPagina, pag.offset]);

  return res.render('usuarios/index', {
    titulo: 'Usuários',
    subtitulo: 'Contas e permissões de acesso',
    ativo: 'usuarios',
    usuarios,
    paginacao: pag,
    filtros: { q }
  });
}));

router.get('/novo', (req, res) => {
  return renderForm(res, {
    titulo: 'Novo usuário',
    subtitulo: 'Crie uma conta de acesso ao sistema',
    modo: 'novo',
    valores: { perfil: 'recepcao', ativo: 1 },
    erros: {}
  });
});

router.post('/', asyncHandler(async (req, res) => {
  const { valores, erros } = validarUsuario(req.body, { senhaObrigatoria: true });

  if (Object.keys(erros).length) {
    return renderForm(res, {
      status: 422,
      titulo: 'Novo usuário',
      subtitulo: 'Crie uma conta de acesso ao sistema',
      modo: 'novo',
      valores,
      erros
    });
  }

  try {
    await db.run(`
      INSERT INTO usuarios (nome_usuario, senha, nome_completo, perfil, ativo)
      VALUES (?, ?, ?, ?, ?)
    `, [
      valores.nome_usuario,
      hashSenha(valores.senha),
      valores.nome_completo,
      valores.perfil,
      valores.ativo
    ]);

    req.session.flash = { tipo: 'sucesso', mensagem: 'Usuário criado com sucesso.' };
    return res.redirect('/usuarios');
  } catch (erro) {
    if (erro.code === 'ER_DUP_ENTRY') {
      erros.nome_usuario = 'Este usuário de acesso já está em uso.';
      return renderForm(res, {
        status: 422,
        titulo: 'Novo usuário',
        subtitulo: 'Crie uma conta de acesso ao sistema',
        modo: 'novo',
        valores,
        erros
      });
    }
    throw erro;
  }
}));

router.get('/:id/editar', asyncHandler(async (req, res) => {
  const id = obterId(req);
  if (!id) return naoEncontrado(res);

  const registro = await db.queryOne(
    'SELECT id, nome_usuario, nome_completo, perfil, ativo, criado_em FROM usuarios WHERE id = ? LIMIT 1',
    [id]
  );
  if (!registro) return naoEncontrado(res);

  return renderForm(res, {
    titulo: `Editar ${registro.nome_completo}`,
    subtitulo: 'Atualize os dados e permissões',
    modo: 'editar',
    registro,
    valores: registro,
    erros: {}
  });
}));

router.post('/:id', asyncHandler(async (req, res) => {
  const id = obterId(req);
  if (!id) return naoEncontrado(res);

  const registro = await db.queryOne(
    'SELECT id, nome_usuario, nome_completo, perfil, ativo, criado_em FROM usuarios WHERE id = ? LIMIT 1',
    [id]
  );
  if (!registro) return naoEncontrado(res);

  const { valores, erros } = validarUsuario(req.body, { senhaObrigatoria: false });

  if (id === req.usuario.id && valores.ativo === 0) {
    erros.ativo = 'Você não pode desativar a própria conta.';
  }
  if (id === req.usuario.id && valores.perfil !== 'admin') {
    erros.perfil = 'Você não pode remover seu próprio perfil de administrador.';
  }

  if (Object.keys(erros).length) {
    return renderForm(res, {
      status: 422,
      titulo: `Editar ${registro.nome_completo}`,
      subtitulo: 'Atualize os dados e permissões',
      modo: 'editar',
      registro,
      valores,
      erros
    });
  }

  try {
    if (valores.senha) {
      await db.run(`
        UPDATE usuarios
           SET nome_usuario = ?, nome_completo = ?, perfil = ?, ativo = ?, senha = ?
         WHERE id = ?
      `, [
        valores.nome_usuario,
        valores.nome_completo,
        valores.perfil,
        valores.ativo,
        hashSenha(valores.senha),
        id
      ]);
    } else {
      await db.run(`
        UPDATE usuarios
           SET nome_usuario = ?, nome_completo = ?, perfil = ?, ativo = ?
         WHERE id = ?
      `, [
        valores.nome_usuario,
        valores.nome_completo,
        valores.perfil,
        valores.ativo,
        id
      ]);
    }

    req.session.flash = { tipo: 'sucesso', mensagem: 'Usuário atualizado com sucesso.' };
    return res.redirect('/usuarios');
  } catch (erro) {
    if (erro.code === 'ER_DUP_ENTRY') {
      erros.nome_usuario = 'Este usuário de acesso já está em uso.';
      return renderForm(res, {
        status: 422,
        titulo: `Editar ${registro.nome_completo}`,
        subtitulo: 'Atualize os dados e permissões',
        modo: 'editar',
        registro,
        valores,
        erros
      });
    }
    throw erro;
  }
}));

router.post('/:id/status', asyncHandler(async (req, res) => {
  const id = obterId(req);
  if (!id) return naoEncontrado(res);

  if (id === req.usuario.id) {
    req.session.flash = { tipo: 'erro', mensagem: 'Você não pode alterar o status da própria conta.' };
    return res.redirect('/usuarios');
  }

  const registro = await db.queryOne('SELECT id, ativo FROM usuarios WHERE id = ? LIMIT 1', [id]);
  if (!registro) return naoEncontrado(res);

  const novoAtivo = Number(registro.ativo) === 1 ? 0 : 1;
  await db.run('UPDATE usuarios SET ativo = ? WHERE id = ?', [novoAtivo, id]);

  req.session.flash = {
    tipo: 'sucesso',
    mensagem: novoAtivo ? 'Usuário ativado.' : 'Usuário desativado.'
  };
  return res.redirect('/usuarios');
}));

module.exports = router;
