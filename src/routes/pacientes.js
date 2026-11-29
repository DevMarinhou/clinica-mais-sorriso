'use strict';

const express = require('express');
const db = require('../db');
const { exigirLogin, exigirPerfil, hashSenha } = require('../auth');
const {
  normalizarTexto,
  somenteDigitos,
  validarPaciente,
  paginacao,
  formatarDataHoraCurta
} = require('../helpers');
const asyncHandler = require('../async-handler');

const router = express.Router();

router.use(exigirLogin);

const podeEditar = exigirPerfil('admin', 'recepcao');

function obterId(req) {
  const id = Number(req.params.id);
  return Number.isInteger(id) && id > 0 ? id : null;
}

function validarSenhaPortal(body) {
  const senha = String(body.senha_portal || '');
  const confirmacao = String(body.senha_portal_confirma || '');
  const erros = {};

  if (senha) {
    if (senha.length < 6 || senha.length > 72) {
      erros.senha_portal = 'A senha do portal deve ter entre 6 e 72 caracteres.';
    } else if (senha !== confirmacao) {
      erros.senha_portal_confirma = 'As senhas não conferem.';
    }
  }

  return { senha, erros };
}

function naoEncontrado(res) {
  return res.status(404).render('erros/404', {
    titulo: 'Paciente não encontrado',
    ativo: 'pacientes',
    mensagem: 'O paciente solicitado não existe ou foi removido.'
  });
}

router.get('/', asyncHandler(async (req, res) => {
  const q = normalizarTexto(req.query.q);
  const pagina = Number(req.query.page) || 1;
  const params = [];
  let where = '1 = 1';

  if (q) {
    const digitos = somenteDigitos(q);
    where += ' AND (p.nome LIKE ? OR p.email LIKE ? OR p.telefone LIKE ? OR p.cpf LIKE ?';
    params.push(`%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`);
    if (digitos) {
      where += " OR REPLACE(REPLACE(p.cpf, '.', ''), '-', '') LIKE ?";
      params.push(`%${digitos}%`);
    }
    where += ')';
  }

  const total = await db.queryOne(`SELECT COUNT(*) AS total FROM pacientes p WHERE ${where}`, params);
  const pag = paginacao(total?.total, pagina, 8);

  const pacientes = await db.query(`
    SELECT p.*,
           (SELECT MAX(c.data_hora) FROM consultas c
             WHERE c.paciente_id = p.id
               AND c.data_hora <= NOW()
               AND c.status <> 'cancelada') AS ultima_consulta,
           (SELECT COUNT(*) FROM consultas c WHERE c.paciente_id = p.id) AS total_consultas
      FROM pacientes p
     WHERE ${where}
     ORDER BY p.nome ASC
     LIMIT ? OFFSET ?
  `, [...params, pag.porPagina, pag.offset]);

  return res.render('pacientes/index', {
    titulo: 'Pacientes',
    subtitulo: 'Cadastro e histórico de atendimentos',
    ativo: 'pacientes',
    pacientes,
    paginacao: pag,
    filtros: { q }
  });
}));

router.get('/novo', podeEditar, (req, res) => {
  return res.render('pacientes/form', {
    titulo: 'Novo paciente',
    subtitulo: 'Cadastre os dados do paciente',
    ativo: 'pacientes',
    modo: 'novo',
    paciente: null,
    valores: {},
    erros: {}
  });
});

router.post('/', podeEditar, asyncHandler(async (req, res) => {
  const { valores, erros } = validarPaciente(req.body);
  const portal = validarSenhaPortal(req.body);
  Object.assign(erros, portal.erros);

  if (Object.keys(erros).length) {
    return res.status(422).render('pacientes/form', {
      titulo: 'Novo paciente',
      subtitulo: 'Cadastre os dados do paciente',
      ativo: 'pacientes',
      modo: 'novo',
      paciente: null,
      valores,
      erros
    });
  }

  try {
    const resultado = await db.run(`
      INSERT INTO pacientes (nome, cpf, data_nascimento, telefone, email, endereco, senha)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `, [
      valores.nome,
      valores.cpf,
      valores.data_nascimento,
      valores.telefone || null,
      valores.email || null,
      valores.endereco || null,
      portal.senha ? hashSenha(portal.senha) : null
    ]);

    req.session.flash = { tipo: 'sucesso', mensagem: 'Paciente cadastrado com sucesso.' };
    return res.redirect(`/pacientes/${resultado.insertId}`);
  } catch (erro) {
    if (erro.code === 'ER_DUP_ENTRY') {
      erros.cpf = 'Já existe um paciente cadastrado com este CPF.';
      return res.status(422).render('pacientes/form', {
        titulo: 'Novo paciente',
        subtitulo: 'Cadastre os dados do paciente',
        ativo: 'pacientes',
        modo: 'novo',
        paciente: null,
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

  const paciente = await db.queryOne('SELECT * FROM pacientes WHERE id = ? LIMIT 1', [id]);
  if (!paciente) return naoEncontrado(res);

  const [consultas, resumo] = await Promise.all([
    db.query(`
      SELECT c.*, d.nome AS dentista, pr.nome AS procedimento, pr.preco, pr.duracao_minutos
        FROM consultas c
        JOIN dentistas d ON d.id = c.dentista_id
        JOIN procedimentos pr ON pr.id = c.procedimento_id
       WHERE c.paciente_id = ?
       ORDER BY c.data_hora DESC
    `, [id]),
    db.queryOne(`
      SELECT COUNT(*) AS total,
             COALESCE(SUM(status = 'concluida'), 0) AS concluidas,
             COALESCE(SUM(status = 'cancelada'), 0) AS canceladas
        FROM consultas
       WHERE paciente_id = ?
    `, [id])
  ]);

  const proxima = consultas
    .filter((c) => ['agendada', 'confirmada'].includes(c.status) && new Date(c.data_hora.replace(' ', 'T')) >= new Date())
    .sort((a, b) => String(a.data_hora).localeCompare(String(b.data_hora)))[0] || null;

  return res.render('pacientes/show', {
    titulo: paciente.nome,
    subtitulo: 'Ficha do paciente',
    ativo: 'pacientes',
    paciente,
    consultas,
    resumo: {
      total: Number(resumo?.total || 0),
      concluidas: Number(resumo?.concluidas || 0),
      canceladas: Number(resumo?.canceladas || 0)
    },
    proxima
  });
}));

router.get('/:id/editar', podeEditar, asyncHandler(async (req, res) => {
  const id = obterId(req);
  if (!id) return naoEncontrado(res);

  const paciente = await db.queryOne('SELECT * FROM pacientes WHERE id = ? LIMIT 1', [id]);
  if (!paciente) return naoEncontrado(res);

  return res.render('pacientes/form', {
    titulo: `Editar ${paciente.nome}`,
    subtitulo: 'Atualize os dados do paciente',
    ativo: 'pacientes',
    modo: 'editar',
    paciente,
    valores: paciente,
    erros: {}
  });
}));

router.post('/:id', podeEditar, asyncHandler(async (req, res) => {
  const id = obterId(req);
  if (!id) return naoEncontrado(res);

  const paciente = await db.queryOne('SELECT * FROM pacientes WHERE id = ? LIMIT 1', [id]);
  if (!paciente) return naoEncontrado(res);

  const { valores, erros } = validarPaciente(req.body);
  const portal = validarSenhaPortal(req.body);
  Object.assign(erros, portal.erros);

  if (Object.keys(erros).length) {
    return res.status(422).render('pacientes/form', {
      titulo: `Editar ${paciente.nome}`,
      subtitulo: 'Atualize os dados do paciente',
      ativo: 'pacientes',
      modo: 'editar',
      paciente,
      valores,
      erros
    });
  }

  try {
    await db.run(`
      UPDATE pacientes
         SET nome = ?, cpf = ?, data_nascimento = ?, telefone = ?, email = ?, endereco = ?,
             senha = COALESCE(?, senha)
       WHERE id = ?
    `, [
      valores.nome,
      valores.cpf,
      valores.data_nascimento,
      valores.telefone || null,
      valores.email || null,
      valores.endereco || null,
      portal.senha ? hashSenha(portal.senha) : null,
      id
    ]);

    req.session.flash = {
      tipo: 'sucesso',
      mensagem: portal.senha
        ? 'Paciente atualizado e senha do portal redefinida.'
        : 'Paciente atualizado com sucesso.'
    };
    return res.redirect(`/pacientes/${id}`);
  } catch (erro) {
    if (erro.code === 'ER_DUP_ENTRY') {
      erros.cpf = 'Já existe outro paciente com este CPF.';
      return res.status(422).render('pacientes/form', {
        titulo: `Editar ${paciente.nome}`,
        subtitulo: 'Atualize os dados do paciente',
        ativo: 'pacientes',
        modo: 'editar',
        paciente,
        valores,
        erros
      });
    }
    throw erro;
  }
}));

router.post('/:id/portal', podeEditar, asyncHandler(async (req, res) => {
  const id = obterId(req);
  if (!id) return naoEncontrado(res);

  const paciente = await db.queryOne('SELECT id, nome FROM pacientes WHERE id = ? LIMIT 1', [id]);
  if (!paciente) return naoEncontrado(res);

  if (req.body.acao === 'remover') {
    await db.run('UPDATE pacientes SET senha = NULL WHERE id = ?', [id]);
    req.session.flash = {
      tipo: 'sucesso',
      mensagem: `Acesso ao portal de ${paciente.nome} removido.`
    };
    return res.redirect(`/pacientes/${id}`);
  }

  const { senha, erros } = validarSenhaPortal(req.body);
  if (!senha) erros.senha_portal = 'Informe a nova senha do portal.';

  if (Object.keys(erros).length) {
    req.session.flash = { tipo: 'erro', mensagem: Object.values(erros)[0] };
    return res.redirect(`/pacientes/${id}#portal`);
  }

  await db.run('UPDATE pacientes SET senha = ? WHERE id = ?', [hashSenha(senha), id]);
  req.session.flash = {
    tipo: 'sucesso',
    mensagem: `Senha do portal de ${paciente.nome} atualizada.`
  };
  return res.redirect(`/pacientes/${id}`);
}));

router.post('/:id/excluir', podeEditar, asyncHandler(async (req, res) => {
  const id = obterId(req);
  if (!id) return naoEncontrado(res);

  const paciente = await db.queryOne('SELECT id, nome FROM pacientes WHERE id = ? LIMIT 1', [id]);
  if (!paciente) return naoEncontrado(res);

  const consultas = await db.queryOne('SELECT COUNT(*) AS total FROM consultas WHERE paciente_id = ?', [id]);

  if (Number(consultas?.total || 0) > 0) {
    req.session.flash = {
      tipo: 'erro',
      mensagem: `Não é possível excluir ${paciente.nome}: existem consultas vinculadas ao histórico.`
    };
    return res.redirect(`/pacientes/${id}`);
  }

  await db.run('DELETE FROM pacientes WHERE id = ?', [id]);
  req.session.flash = { tipo: 'sucesso', mensagem: 'Paciente excluído.' };
  return res.redirect('/pacientes');
}));

module.exports = router;
