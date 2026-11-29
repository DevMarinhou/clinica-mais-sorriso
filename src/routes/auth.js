'use strict';

const express = require('express');
const db = require('../db');
const {
  autenticar,
  hashSenha,
  verificarSenha,
  exigirLogin,
  regenerarSessao,
  salvarSessao
} = require('../auth');
const { rateLimit } = require('../security');
const { validarLogin, validarTrocaSenha } = require('../helpers');
const asyncHandler = require('../async-handler');

const router = express.Router();

function renderLogin(req, res, { erro = null, login = '', aviso = null, status = 200 } = {}) {
  return res.status(status).render('auth/login', {
    titulo: 'Entrar',
    erro,
    login,
    aviso
  });
}

const limitarLogin = rateLimit({
  janelaMs: 15 * 60 * 1000,
  max: 8,
  aoLimitar: (req, res) => renderLogin(req, res, {
    status: 429,
    login: req.body?.login || '',
    erro: 'Muitas tentativas de login. Aguarde alguns minutos e tente novamente.'
  })
});

router.get('/', (req, res) => {
  if (req.usuario) return res.redirect('/painel');
  return res.redirect('/login');
});

router.get('/login', (req, res) => {
  if (req.usuario) return res.redirect('/painel');
  return renderLogin(req, res, {
    aviso: req.query.saiu ? 'Sessão encerrada com segurança.' : null
  });
});

router.post('/login', limitarLogin, asyncHandler(async (req, res) => {
  if (req.usuario) return res.redirect('/painel');

  const { valores, erros } = validarLogin(req.body);
  if (Object.keys(erros).length) {
    return renderLogin(req, res, { status: 422, login: valores.login, erro: Object.values(erros)[0] });
  }

  const usuario = await autenticar(valores.login, valores.senha);
  if (!usuario) {
    return renderLogin(req, res, {
      status: 401,
      login: valores.login,
      erro: 'Usuário ou senha inválidos.'
    });
  }

  const destino = req.session.returnTo;
  await regenerarSessao(req);
  req.session.usuarioId = usuario.id;
  req.session.flash = {
    tipo: 'sucesso',
    mensagem: `Bem-vindo(a), ${usuario.nome_completo.split(' ')[0]}!`
  };
  await salvarSessao(req);

  const seguro = typeof destino === 'string' && destino.startsWith('/') && !destino.startsWith('//');
  return res.redirect(seguro ? destino : '/painel');
}));

router.post('/logout', (req, res) => {
  req.session.destroy(() => {
    res.clearCookie('clinica.sid');
    res.redirect('/login?saiu=1');
  });
});

router.get('/perfil', exigirLogin, (req, res) => {
  res.render('auth/perfil', {
    titulo: 'Meu perfil',
    subtitulo: 'Dados da sua conta e segurança',
    ativo: 'perfil',
    valores: {
      nome_completo: req.usuario.nome_completo
    },
    erros: {}
  });
});

router.post('/perfil', exigirLogin, asyncHandler(async (req, res) => {
  const { valores, erros } = validarTrocaSenha(req.body);

  if (valores.nova_senha && !erros.senha_atual) {
    const conta = await db.queryOne('SELECT senha FROM usuarios WHERE id = ? LIMIT 1', [req.usuario.id]);
    if (!conta || !verificarSenha(valores.senha_atual, conta.senha)) {
      erros.senha_atual = 'Senha atual incorreta.';
    }
  }

  if (Object.keys(erros).length) {
    return res.status(422).render('auth/perfil', {
      titulo: 'Meu perfil',
      subtitulo: 'Dados da sua conta e segurança',
      ativo: 'perfil',
      valores,
      erros
    });
  }

  if (valores.nova_senha) {
    await db.run(
      'UPDATE usuarios SET nome_completo = ?, senha = ? WHERE id = ?',
      [valores.nome_completo, hashSenha(valores.nova_senha), req.usuario.id]
    );
  } else {
    await db.run(
      'UPDATE usuarios SET nome_completo = ? WHERE id = ?',
      [valores.nome_completo, req.usuario.id]
    );
  }

  req.session.flash = { tipo: 'sucesso', mensagem: 'Perfil atualizado com sucesso.' };
  return res.redirect('/perfil');
}));

module.exports = router;
