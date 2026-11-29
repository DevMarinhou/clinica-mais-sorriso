#!/usr/bin/env node
// ============================================================
// Clínica Sorriso — teste de fumaça (smoke test)
//
// Sobe nada: apenas conversa com uma instância já em execução.
//   npm start          (em outro terminal)
//   npm run smoke
//
// Variáveis opcionais:
//   SMOKE_URL=http://localhost:3000
//   SMOKE_USUARIO=admin
//   SMOKE_SENHA=senha123
// ============================================================

import 'dotenv/config';
import mysql from 'mysql2/promise';

const BASE = (process.env.SMOKE_URL || `http://localhost:${process.env.PORT || 3000}`).replace(/\/$/, '');
const LOGIN = process.env.SMOKE_USUARIO || 'admin';
const SENHA = process.env.SMOKE_SENHA || 'senha123';

let falhas = 0;
let testes = 0;

function ok(nome, detalhe = '') {
  testes += 1;
  console.log(`  \u001b[32m✓\u001b[0m ${nome}${detalhe ? ` \u001b[90m(${detalhe})\u001b[0m` : ''}`);
}

function falhar(nome, motivo) {
  testes += 1;
  falhas += 1;
  console.log(`  \u001b[31m✗\u001b[0m ${nome}\n      \u001b[31m${motivo}\u001b[0m`);
}

function verificar(nome, condicao, motivo) {
  if (condicao) ok(nome);
  else falhar(nome, motivo);
}

function secao(titulo) {
  console.log(`\n\u001b[1m${titulo}\u001b[0m`);
}

/* ---------- Cliente HTTP com cookie de sessão ---------- */

class Sessao {
  constructor() {
    this.cookies = new Map();
  }

  absorver(resposta) {
    const recebidos = resposta.headers.getSetCookie?.() || [];
    for (const linha of recebidos) {
      const [par] = linha.split(';');
      const indice = par.indexOf('=');
      if (indice < 0) continue;
      const nome = par.slice(0, indice).trim();
      const valor = par.slice(indice + 1).trim();
      if (valor === '' || /expires=Thu, 01 Jan 1970/i.test(linha)) this.cookies.delete(nome);
      else this.cookies.set(nome, valor);
    }
  }

  cabecalhoCookie() {
    return [...this.cookies.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
  }

  async pedir(caminho, opcoes = {}) {
    const cabecalhos = { ...(opcoes.headers || {}) };
    if (this.cookies.size) cabecalhos.cookie = this.cabecalhoCookie();

    const resposta = await fetch(`${BASE}${caminho}`, {
      ...opcoes,
      headers: cabecalhos,
      redirect: 'manual'
    });

    this.absorver(resposta);
    return resposta;
  }

  async get(caminho) {
    return this.pedir(caminho);
  }

  async post(caminho, campos) {
    return this.pedir(caminho, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(campos).toString()
    });
  }
}

async function csrfDe(sessao, caminho = '/login') {
  const resposta = await sessao.get(caminho);
  const html = await resposta.text();
  const encontrado = html.match(/name="_csrf"\s+value="([^"]+)"/);
  return { resposta, html, csrf: encontrado?.[1] || '' };
}

async function entrar(usuario, senha) {
  const sessao = new Sessao();
  const { csrf } = await csrfDe(sessao);
  const resposta = await sessao.post('/login', { _csrf: csrf, login: usuario, senha });
  return { sessao, resposta };
}

/* ---------- CPF válido gerado na hora ---------- */

function gerarCpf() {
  const base = String(Date.now()).slice(-9).padStart(9, '1');
  const digitos = base.split('').map(Number);

  let soma = 0;
  for (let i = 0; i < 9; i += 1) soma += digitos[i] * (10 - i);
  let d1 = (soma * 10) % 11;
  if (d1 === 10) d1 = 0;

  soma = 0;
  const parcial = [...digitos, d1];
  for (let i = 0; i < 10; i += 1) soma += parcial[i] * (11 - i);
  let d2 = (soma * 10) % 11;
  if (d2 === 10) d2 = 0;

  const bruto = `${base}${d1}${d2}`;
  return bruto.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4');
}

function paraInputDataHora(data) {
  const d = new Date(data);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

/* ---------- Execução ---------- */

console.log(`\n\u001b[1mClínica Sorriso — smoke test\u001b[0m\nAlvo: ${BASE}`);

let conexao = null;

try {
  secao('1. Disponibilidade e login');

  const anonima = new Sessao();
  const loginPagina = await anonima.get('/login');
  const htmlLogin = await loginPagina.text();
  const csrf = htmlLogin.match(/name="_csrf"\s+value="([^"]+)"/)?.[1] || '';

  verificar('GET /login responde 200', loginPagina.status === 200, `status ${loginPagina.status}`);
  verificar('Página de login traz token CSRF', csrf.length > 20, 'token ausente');
  verificar('Página de login tem a marca', htmlLogin.includes('Clínica Sorriso'), 'marca não encontrada');

  const semCsrf = await anonima.post('/login', { login: LOGIN, senha: SENHA });
  verificar('POST /login sem CSRF é bloqueado', semCsrf.status === 403, `status ${semCsrf.status}`);

  const senhaErrada = await anonima.post('/login', { _csrf: csrf, login: LOGIN, senha: 'errada' });
  verificar('Senha incorreta é rejeitada', senhaErrada.status === 401, `status ${senhaErrada.status}`);

  const { sessao, resposta: entrada } = await entrar(LOGIN, SENHA);
  verificar('Login válido redireciona', entrada.status === 302, `status ${entrada.status}`);
  verificar('Redireciona para /painel', (entrada.headers.get('location') || '') === '/painel', entrada.headers.get('location') || 'sem Location');

  const painel = await sessao.get('/painel');
  const htmlPainel = await painel.text();
  verificar('GET /painel responde 200', painel.status === 200, `status ${painel.status}`);
  verificar('Painel renderiza indicadores', /kpi-valor|data-contador/.test(htmlPainel), 'KPIs ausentes');
  verificar('Painel renderiza agenda', htmlPainel.includes('agenda'), 'agenda ausente');

  secao('2. Páginas principais');

  const paginas = [
    ['/pacientes', 'Pacientes'],
    ['/dentistas', 'Dentistas'],
    ['/procedimentos', 'Procedimentos'],
    ['/consultas', 'Consultas'],
    ['/usuarios', 'Usuários'],
    ['/relatorios', 'Relatórios'],
    ['/perfil', 'Meu perfil']
  ];

  for (const [caminho, marca] of paginas) {
    const resposta = await sessao.get(caminho);
    const html = await resposta.text();
    verificar(`GET ${caminho}`, resposta.status === 200 && html.includes(marca), `status ${resposta.status}`);
  }

  const saude = await sessao.get('/api/health');
  const jsonSaude = await saude.json().catch(() => ({}));
  verificar('GET /api/health', saude.status === 200 && jsonSaude.status === 'ok', `status ${saude.status}`);

  const csv = await sessao.get('/relatorios/exportar.csv');
  const textoCsv = await csv.text();
  verificar(
    'Exportação CSV',
    csv.status === 200 && /text\/csv/.test(csv.headers.get('content-type') || '') && textoCsv.includes('Paciente'),
    `status ${csv.status}`
  );

  const inexistente = await sessao.get('/rota-que-nao-existe');
  verificar('Página 404 personalizada', inexistente.status === 404, `status ${inexistente.status}`);

  secao('3. Validação de CPF');

  const { csrf: csrfPaciente } = await csrfDe(sessao, '/pacientes/novo');

  const cpfInvalido = await sessao.post('/pacientes', {
    _csrf: csrfPaciente,
    nome: 'Teste CPF Inválido',
    cpf: '111.111.111-11',
    data_nascimento: '1990-01-01',
    telefone: '(11) 90000-0000',
    email: 'invalido@teste.com',
    endereco: 'Rua de Teste, 1'
  });
  const htmlCpfInvalido = await cpfInvalido.text();
  verificar(
    'CPF com dígitos repetidos é recusado',
    cpfInvalido.status === 422 && htmlCpfInvalido.includes('CPF inválido'),
    `status ${cpfInvalido.status}`
  );

  secao('4. Cadastro e exclusão de paciente');

  const cpfNovo = gerarCpf();
  const criado = await sessao.post('/pacientes', {
    _csrf: csrfPaciente,
    nome: 'Paciente Smoke Test',
    cpf: cpfNovo,
    data_nascimento: '1992-06-15',
    telefone: '(11) 91234-5678',
    email: 'smoke@teste.com',
    endereco: 'Rua Automática, 100'
  });
  const localCriado = criado.headers.get('location') || '';
  verificar('Paciente válido é cadastrado', criado.status === 302 && /^\/pacientes\/\d+$/.test(localCriado), `status ${criado.status} location ${localCriado}`);

  const idNovo = Number(localCriado.split('/').pop());
  if (idNovo) {
    const ficha = await sessao.get(`/pacientes/${idNovo}`);
    const htmlFicha = await ficha.text();
    verificar('Ficha do paciente abre', ficha.status === 200 && htmlFicha.includes('Paciente Smoke Test'), `status ${ficha.status}`);

    const { csrf: csrfExcluir } = await csrfDe(sessao, `/pacientes/${idNovo}`);
    const excluido = await sessao.post(`/pacientes/${idNovo}/excluir`, { _csrf: csrfExcluir });
    verificar('Paciente de teste é excluído', excluido.status === 302, `status ${excluido.status}`);
  }

  secao('5. Conflito de agenda');

  conexao = await mysql.createConnection({
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME
  });

  const [agendadas] = await conexao.query(`
    SELECT c.dentista_id, c.paciente_id, c.data_hora, p.duracao_minutos
      FROM consultas c
      JOIN procedimentos p ON p.id = c.procedimento_id
     WHERE c.data_hora >= NOW()
       AND c.status IN ('agendada', 'confirmada')
     ORDER BY c.data_hora ASC
     LIMIT 1
  `);

  if (!agendadas.length) {
    falhar('Conflito de agenda', 'não há consulta futura no seed para testar');
  } else {
    const base = agendadas[0];
    const [outroPaciente] = await conexao.query(
      'SELECT id FROM pacientes WHERE id <> ? ORDER BY id LIMIT 1',
      [base.paciente_id]
    );

    const inicio = new Date(base.data_hora);
    inicio.setMinutes(inicio.getMinutes() + 5);

    const { csrf: csrfConsulta } = await csrfDe(sessao, '/consultas/nova');
    const conflito = await sessao.post('/consultas', {
      _csrf: csrfConsulta,
      paciente_id: outroPaciente[0]?.id || base.paciente_id,
      dentista_id: base.dentista_id,
      procedimento_id: 1,
      data_hora: paraInputDataHora(inicio),
      status: 'agendada',
      observacoes: 'Teste automático de conflito'
    });
    const htmlConflito = await conflito.text();
    verificar(
      'Agendamento sobreposto é bloqueado',
      conflito.status === 422 && htmlConflito.includes('Horário ocupado'),
      `status ${conflito.status}`
    );
  }

  secao('6. Permissões por perfil');

  const financeiro = await entrar('financeiro', SENHA);
  verificar('Login do financeiro funciona', financeiro.resposta.status === 302, `status ${financeiro.resposta.status}`);

  const usuariosFinanceiro = await financeiro.sessao.get('/usuarios');
  verificar('Financeiro não acessa /usuarios', usuariosFinanceiro.status === 403, `status ${usuariosFinanceiro.status}`);

  const consultasFinanceiro = await financeiro.sessao.get('/consultas');
  verificar('Financeiro acessa /consultas', consultasFinanceiro.status === 200, `status ${consultasFinanceiro.status}`);

  const novaConsultaFinanceiro = await financeiro.sessao.get('/consultas/nova');
  verificar('Financeiro não cria consultas', novaConsultaFinanceiro.status === 403, `status ${novaConsultaFinanceiro.status}`);

  secao('7. Logout');

  const { csrf: csrfLogout } = await csrfDe(sessao, '/painel');
  const saida = await sessao.post('/logout', { _csrf: csrfLogout });
  verificar('Logout redireciona', saida.status === 302, `status ${saida.status}`);

  const aposSaida = await sessao.get('/painel');
  verificar('Sessão encerrada protege o painel', aposSaida.status === 302, `status ${aposSaida.status}`);
} catch (erro) {
  falhas += 1;
  console.error(`\n\u001b[31mErro inesperado:\u001b[0m ${erro.stack || erro.message}`);
} finally {
  if (conexao) await conexao.end().catch(() => {});
}

console.log(`\n${'─'.repeat(52)}`);
if (falhas) {
  console.log(`\u001b[31m${falhas} de ${testes} verificações falharam.\u001b[0m\n`);
  process.exit(1);
}
console.log(`\u001b[32mTodas as ${testes} verificações passaram.\u001b[0m\n`);
