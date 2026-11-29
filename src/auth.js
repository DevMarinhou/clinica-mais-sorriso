'use strict';

const crypto = require('crypto');
const db = require('./db');

function hashSenha(senha) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(senha), salt, 64).toString('hex');
  return `scrypt$${salt}$${hash}`;
}

function verificarSenha(senha, armazenado) {
  try {
    const partes = String(armazenado || '').split('$');
    if (partes.length !== 3 || partes[0] !== 'scrypt') return false;
    const [, salt, hash] = partes;
    const calculado = crypto.scryptSync(String(senha), salt, 64);
    const esperado = Buffer.from(hash, 'hex');
    return calculado.length === esperado.length && crypto.timingSafeEqual(calculado, esperado);
  } catch {
    return false;
  }
}

async function autenticar(login, senha) {
  const usuario = await db.queryOne(
    'SELECT id, nome_usuario, senha, nome_completo, perfil, ativo FROM usuarios WHERE nome_usuario = ? LIMIT 1',
    [login]
  );

  if (!usuario || !usuario.ativo) return null;
  if (!verificarSenha(senha, usuario.senha)) return null;

  return {
    id: usuario.id,
    nome_usuario: usuario.nome_usuario,
    nome_completo: usuario.nome_completo,
    perfil: usuario.perfil
  };
}

async function carregarUsuario(req, res, next) {
  try {
    res.locals.usuario = null;

    if (!req.session || !req.session.usuarioId) return next();

    const usuario = await db.queryOne(
      'SELECT id, nome_usuario, nome_completo, perfil, ativo FROM usuarios WHERE id = ? LIMIT 1',
      [req.session.usuarioId]
    );

    if (!usuario || !usuario.ativo) {
      req.session.destroy(() => {});
      return next();
    }

    req.usuario = usuario;
    res.locals.usuario = usuario;
    return next();
  } catch (erro) {
    return next(erro);
  }
}

function exigirLogin(req, res, next) {
  if (req.usuario) return next();

  if (req.method === 'GET') {
    req.session.returnTo = req.originalUrl;
  }

  req.session.flash = { tipo: 'aviso', mensagem: 'Faça login para acessar o sistema.' };
  return res.redirect('/login');
}

function exigirPerfil(...perfis) {
  return (req, res, next) => {
    if (!req.usuario) return exigirLogin(req, res, next);
    if (perfis.includes(req.usuario.perfil)) return next();

    return res.status(403).render('erros/403', {
      titulo: 'Acesso negado',
      ativo: '',
      mensagem: 'Seu perfil não tem permissão para acessar esta área.'
    });
  };
}

const exigirAdmin = exigirPerfil('admin');

function regenerarSessao(req) {
  return new Promise((resolve, reject) => {
    req.session.regenerate((erro) => (erro ? reject(erro) : resolve()));
  });
}

function salvarSessao(req) {
  return new Promise((resolve, reject) => {
    req.session.save((erro) => (erro ? reject(erro) : resolve()));
  });
}

module.exports = {
  hashSenha,
  verificarSenha,
  autenticar,
  carregarUsuario,
  exigirLogin,
  exigirPerfil,
  exigirAdmin,
  regenerarSessao,
  salvarSessao
};
