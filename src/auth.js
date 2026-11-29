'use strict';

const crypto = require('crypto');
const db = require('./db');
const { normalizarCpf } = require('./helpers');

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

async function autenticarPaciente(cpf, senha) {
  const paciente = await db.queryOne(
    'SELECT id, nome, cpf, email, telefone, senha FROM pacientes WHERE cpf = ? LIMIT 1',
    [normalizarCpf(cpf)]
  );

  if (!paciente || !paciente.senha) return null;
  if (!verificarSenha(senha, paciente.senha)) return null;

  return {
    id: paciente.id,
    nome: paciente.nome,
    cpf: paciente.cpf,
    email: paciente.email,
    telefone: paciente.telefone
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

async function carregarPaciente(req, res, next) {
  try {
    res.locals.paciente = null;

    if (!req.session || !req.session.pacienteId) return next();

    const paciente = await db.queryOne(
      'SELECT id, nome, cpf, email, telefone FROM pacientes WHERE id = ? LIMIT 1',
      [req.session.pacienteId]
    );

    if (!paciente) {
      delete req.session.pacienteId;
      return next();
    }

    req.paciente = paciente;
    res.locals.paciente = paciente;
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

function exigirLoginPaciente(req, res, next) {
  if (req.paciente) return next();

  if (req.method === 'GET') {
    req.session.returnToPortal = req.originalUrl;
  }

  req.session.flash = { tipo: 'aviso', mensagem: 'Entre com seu CPF e senha para acessar o portal do paciente.' };
  return res.redirect('/portal/login');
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
  autenticarPaciente,
  carregarUsuario,
  carregarPaciente,
  exigirLogin,
  exigirLoginPaciente,
  exigirPerfil,
  exigirAdmin,
  regenerarSessao,
  salvarSessao
};
