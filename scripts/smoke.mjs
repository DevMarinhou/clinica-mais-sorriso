#!/usr/bin/env node
// ============================================================
// Clínica Mais Sorriso — teste de fumaça (smoke test)
//
// Sobe nada: apenas conversa com uma instância já em execução.
//   npm start          (em outro terminal)
//   npm run smoke
//
// Variáveis opcionais:
//   SMOKE_URL=http://localhost:3000
//   SMOKE_USUARIO=admin
//   SMOKE_SENHA=senha123
//   SMOKE_IP=198.51.100.10   (opcional; isola o rate limit entre execuções)
// ============================================================

import 'dotenv/config';
import mysql from 'mysql2/promise';

const BASE = (process.env.SMOKE_URL || `http://localhost:${process.env.PORT || 3000}`).replace(/\/$/, '');
const LOGIN = process.env.SMOKE_USUARIO || 'admin';
const SENHA = process.env.SMOKE_SENHA || 'senha123';
const IP_TESTE = process.env.SMOKE_IP
  || `198.51.100.${Math.floor(Math.random() * 200) + 1}`;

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
    cabecalhos['x-forwarded-for'] = IP_TESTE;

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

function paraMysql(dataHora) {
  return `${dataHora.replace('T', ' ')}:00`;
}

async function horarioLivre(dentistaId, duracaoMinutos = 30, { pacienteId = null, diasIniciais = 45 } = {}) {
  for (let i = 0; i < 90; i += 1) {
    const data = new Date();
    data.setDate(data.getDate() + diasIniciais + i);
    if (data.getDay() === 0) continue;

    const p = (n) => String(n).padStart(2, '0');
    const valor = `${data.getFullYear()}-${p(data.getMonth() + 1)}-${p(data.getDate())}T09:00`;
    const inicio = paraMysql(valor);

    const fim = new Date(`${valor}:00`);
    fim.setMinutes(fim.getMinutes() + duracaoMinutos);
    const fimMysql = `${fim.getFullYear()}-${p(fim.getMonth() + 1)}-${p(fim.getDate())} ${p(fim.getHours())}:${p(fim.getMinutes())}:00`;

    const filtroPaciente = pacienteId ? ' OR c.paciente_id = ?' : '';
    const parametros = pacienteId
      ? [dentistaId, pacienteId, fimMysql, inicio]
      : [dentistaId, fimMysql, inicio];

    const [linhas] = await conexao.query(`
      SELECT c.id
        FROM consultas c
        JOIN procedimentos pr ON pr.id = c.procedimento_id
       WHERE c.status IN ('agendada', 'confirmada')
         AND (c.dentista_id = ?${filtroPaciente})
         AND c.data_hora < ?
         AND DATE_ADD(c.data_hora, INTERVAL pr.duracao_minutos MINUTE) > ?
       LIMIT 1
    `, parametros);

    if (!linhas.length) return valor;
  }
  return null;
}

/* ---------- Execução ---------- */

console.log(`\n\u001b[1mClínica Mais Sorriso — smoke test\u001b[0m\nAlvo: ${BASE}`);

let conexao = null;
let cpfSiteTeste = null;
let consultaPortalTeste = null;

try {
  secao('1. Disponibilidade e login');

  const anonima = new Sessao();
  const loginPagina = await anonima.get('/login');
  const htmlLogin = await loginPagina.text();
  const csrf = htmlLogin.match(/name="_csrf"\s+value="([^"]+)"/)?.[1] || '';

  verificar('GET /login responde 200', loginPagina.status === 200, `status ${loginPagina.status}`);
  verificar('Página de login traz token CSRF', csrf.length > 20, 'token ausente');
  verificar('Página de login tem a marca', htmlLogin.includes('Clínica Mais Sorriso'), 'marca não encontrada');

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

    const acessoPortal = await sessao.post(`/pacientes/${idNovo}/portal`, {
      _csrf: csrfExcluir,
      acao: 'definir',
      senha_portal: 'portal123',
      senha_portal_confirma: 'portal123'
    });
    verificar('Recepção libera acesso ao portal', acessoPortal.status === 302, `status ${acessoPortal.status}`);

    const fichaComPortal = await sessao.get(`/pacientes/${idNovo}`);
    const htmlComPortal = await fichaComPortal.text();
    verificar(
      'Ficha indica portal ativo',
      fichaComPortal.status === 200 && htmlComPortal.includes('Remover acesso ao portal'),
      `status ${fichaComPortal.status}`
    );

    const removerPortal = await sessao.post(`/pacientes/${idNovo}/portal`, {
      _csrf: csrfExcluir,
      acao: 'remover'
    });
    verificar('Recepção remove acesso ao portal', removerPortal.status === 302, `status ${removerPortal.status}`);

    const fichaSemPortal = await sessao.get(`/pacientes/${idNovo}`);
    const htmlSemPortal = await fichaSemPortal.text();
    verificar(
      'Ficha indica portal inativo',
      fichaSemPortal.status === 200 && htmlSemPortal.includes('Liberar acesso'),
      `status ${fichaSemPortal.status}`
    );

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

  secao('6. Site público');

  const visitante = new Sessao();

  const home = await visitante.get('/');
  const htmlHome = await home.text();
  verificar('GET / responde 200', home.status === 200, `status ${home.status}`);
  verificar(
    'Home traz a marca e chamada para agendar',
    htmlHome.includes('Clínica Mais Sorriso') && htmlHome.includes('/agendar'),
    'marca ou chamada ausente'
  );

  const servicos = await visitante.get('/servicos');
  const htmlServicos = await servicos.text();
  verificar(
    'GET /servicos lista procedimentos',
    servicos.status === 200 && htmlServicos.includes('Profilaxia (Limpeza)'),
    `status ${servicos.status}`
  );

  const equipe = await visitante.get('/equipe');
  const htmlEquipe = await equipe.text();
  verificar(
    'GET /equipe lista dentistas',
    equipe.status === 200 && htmlEquipe.includes('Ana Paula Ferreira'),
    `status ${equipe.status}`
  );

  const paginaAgendar = await csrfDe(visitante, '/agendar');
  verificar(
    'GET /agendar traz formulário e CSRF',
    paginaAgendar.resposta.status === 200 && paginaAgendar.csrf.length > 20,
    `status ${paginaAgendar.resposta.status}`
  );

  const loginPortalPagina = await visitante.get('/portal/login');
  const htmlLoginPortal = await loginPortalPagina.text();
  verificar(
    'GET /portal/login responde 200',
    loginPortalPagina.status === 200 && htmlLoginPortal.includes('Entrar no portal'),
    `status ${loginPortalPagina.status}`
  );

  secao('7. Agendamento pelo site');

  const [procedimentoSite] = await conexao.query(
    'SELECT id, duracao_minutos FROM procedimentos ORDER BY id LIMIT 1'
  );
  const [dentistaSite] = await conexao.query(
    'SELECT id FROM dentistas WHERE ativo = 1 ORDER BY id LIMIT 1'
  );

  if (!procedimentoSite.length || !dentistaSite.length) {
    falhar('Agendamento pelo site', 'procedimento ou dentista ausente no seed');
  } else {
    const procedimento = procedimentoSite[0];
    const dentista = dentistaSite[0];
    const horarioSite = await horarioLivre(dentista.id, procedimento.duracao_minutos);
    cpfSiteTeste = gerarCpf();

    if (!horarioSite) {
      falhar('Agendamento pelo site', 'não foi encontrado horário livre');
    } else {
      const dadosSite = {
        _csrf: paginaAgendar.csrf,
        nome: 'Paciente Site Smoke',
        cpf: cpfSiteTeste,
        data_nascimento: '1994-03-20',
        telefone: '(11) 98888-7777',
        email: 'site.smoke@teste.com',
        endereco: 'Rua do Site, 50',
        procedimento_id: procedimento.id,
        dentista_id: dentista.id,
        data_hora: horarioSite,
        observacoes: 'Teste automático do site'
      };

      const reserva = await visitante.post('/agendar', dadosSite);
      const destinoReserva = reserva.headers.get('location') || '';
      verificar(
        'Agendamento público redireciona para confirmação',
        reserva.status === 302 && destinoReserva === '/agendar/confirmado',
        `status ${reserva.status} location ${destinoReserva}`
      );

      const confirmado = await visitante.get('/agendar/confirmado');
      const htmlConfirmado = await confirmado.text();
      verificar(
        'Página de confirmação responde 200',
        confirmado.status === 200 && htmlConfirmado.includes('Solicitação enviada'),
        `status ${confirmado.status}`
      );

      const [pacienteSite] = await conexao.query(
        'SELECT id FROM pacientes WHERE cpf = ? LIMIT 1',
        [cpfSiteTeste]
      );
      verificar('Paciente é cadastrado pelo site', pacienteSite.length === 1, 'paciente não encontrado');

      if (pacienteSite.length) {
        const [consultaSite] = await conexao.query(
          'SELECT id, status, observacoes FROM consultas WHERE paciente_id = ? ORDER BY id DESC LIMIT 1',
          [pacienteSite[0].id]
        );
        verificar(
          'Consulta é criada como agendada',
          consultaSite[0]?.status === 'agendada'
            && /Solicitação pelo site\./.test(consultaSite[0]?.observacoes || ''),
          consultaSite[0] ? `status ${consultaSite[0].status}` : 'consulta não encontrada'
        );
      }

      const repetido = await visitante.post('/agendar', dadosSite);
      const htmlRepetido = await repetido.text();
      verificar(
        'Site bloqueia horário já ocupado',
        repetido.status === 422 && htmlRepetido.includes('Horário ocupado'),
        `status ${repetido.status}`
      );
    }
  }

  secao('8. Portal do paciente');

  const portal = new Sessao();
  const { csrf: csrfLoginPortal } = await csrfDe(portal, '/portal/login');

  const senhaErradaPortal = await portal.post('/portal/login', {
    _csrf: csrfLoginPortal,
    cpf: '123.456.789-09',
    senha: 'errada'
  });
  verificar('Portal rejeita senha incorreta', senhaErradaPortal.status === 401, `status ${senhaErradaPortal.status}`);

  const entradaPortal = await portal.post('/portal/login', {
    _csrf: csrfLoginPortal,
    cpf: '123.456.789-09',
    senha: 'paciente123'
  });
  verificar(
    'Login do paciente redireciona para /portal',
    entradaPortal.status === 302 && (entradaPortal.headers.get('location') || '') === '/portal',
    `status ${entradaPortal.status} location ${entradaPortal.headers.get('location') || ''}`
  );

  const painelPortal = await portal.get('/portal');
  const htmlPainelPortal = await painelPortal.text();
  verificar(
    'GET /portal responde 200',
    painelPortal.status === 200 && htmlPainelPortal.includes('Meu painel'),
    `status ${painelPortal.status}`
  );

  const listaPortal = await portal.get('/portal/consultas');
  const htmlListaPortal = await listaPortal.text();
  verificar(
    'GET /portal/consultas responde 200',
    listaPortal.status === 200 && htmlListaPortal.includes('Minhas consultas'),
    `status ${listaPortal.status}`
  );

  const [maria] = await conexao.query(
    "SELECT id FROM pacientes WHERE cpf = '123.456.789-09' LIMIT 1"
  );
  const [consultaAlheia] = await conexao.query(
    'SELECT id FROM consultas WHERE paciente_id <> ? ORDER BY id LIMIT 1',
    [maria[0]?.id || 0]
  );

  if (maria.length && consultaAlheia.length) {
    const acessoIndevido = await portal.get(`/portal/consultas/${consultaAlheia[0].id}`);
    verificar(
      'Paciente não acessa consulta de outro cadastro',
      acessoIndevido.status === 404,
      `status ${acessoIndevido.status}`
    );
  } else {
    falhar('Paciente não acessa consulta de outro cadastro', 'dados insuficientes para o teste');
  }

  const perfilPortal = await portal.get('/portal/perfil');
  const htmlPerfilPortal = await perfilPortal.text();
  verificar(
    'GET /portal/perfil responde 200',
    perfilPortal.status === 200 && htmlPerfilPortal.includes('Meus dados'),
    `status ${perfilPortal.status}`
  );

  if (!maria.length || !procedimentoSite.length || !dentistaSite.length) {
    falhar('Agendamento pelo portal', 'dados insuficientes para o teste');
  } else {
    const procedimento = procedimentoSite[0];
    const dentista = dentistaSite[0];
    const horarioPortal = await horarioLivre(dentista.id, procedimento.duracao_minutos, {
      pacienteId: maria[0].id
    });
    const { csrf: csrfAgendarPortal } = await csrfDe(portal, '/portal/agendar');

    if (!horarioPortal) {
      falhar('Agendamento pelo portal', 'não foi encontrado horário livre');
    } else {
      const reservaPortal = await portal.post('/portal/agendar', {
        _csrf: csrfAgendarPortal,
        procedimento_id: procedimento.id,
        dentista_id: dentista.id,
        data_hora: horarioPortal,
        observacoes: 'Teste automático do portal'
      });
      const destinoPortal = reservaPortal.headers.get('location') || '';
      verificar(
        'Agendamento pelo portal redireciona para a consulta',
        reservaPortal.status === 302 && /^\/portal\/consultas\/\d+$/.test(destinoPortal),
        `status ${reservaPortal.status} location ${destinoPortal}`
      );

      const idPortal = Number(destinoPortal.split('/').pop());
      if (idPortal) {
        consultaPortalTeste = idPortal;

        const detalhePortal = await portal.get(`/portal/consultas/${idPortal}`);
        const htmlDetalhePortal = await detalhePortal.text();
        verificar(
          'Detalhe da consulta do portal abre',
          detalhePortal.status === 200
            && htmlDetalhePortal.includes('Solicitação pelo portal'),
          `status ${detalhePortal.status}`
        );

        const [registroPortal] = await conexao.query(
          'SELECT paciente_id, status, observacoes FROM consultas WHERE id = ? LIMIT 1',
          [idPortal]
        );
        verificar(
          'Consulta do portal pertence ao paciente logado',
          Number(registroPortal[0]?.paciente_id) === Number(maria[0].id)
            && registroPortal[0]?.status === 'agendada'
            && /Solicitação pelo portal\./.test(registroPortal[0]?.observacoes || ''),
          registroPortal[0] ? `paciente ${registroPortal[0].paciente_id}` : 'consulta não encontrada'
        );

        const { csrf: csrfCancelar } = await csrfDe(portal, `/portal/consultas/${idPortal}`);
        const cancelamento = await portal.post(`/portal/consultas/${idPortal}/cancelar`, {
          _csrf: csrfCancelar
        });
        verificar('Cancelamento pelo portal redireciona', cancelamento.status === 302, `status ${cancelamento.status}`);

        const [cancelada] = await conexao.query(
          'SELECT status FROM consultas WHERE id = ? LIMIT 1',
          [idPortal]
        );
        verificar('Consulta fica marcada como cancelada', cancelada[0]?.status === 'cancelada', `status ${cancelada[0]?.status}`);
      }
    }
  }

  const { csrf: csrfSairPortal } = await csrfDe(portal, '/portal');
  const saidaPortal = await portal.post('/portal/logout', { _csrf: csrfSairPortal });
  verificar(
    'Logout do portal redireciona',
    saidaPortal.status === 302 && (saidaPortal.headers.get('location') || '').startsWith('/portal/login'),
    `status ${saidaPortal.status}`
  );

  const aposSaidaPortal = await portal.get('/portal');
  verificar(
    'Portal protegido após logout',
    aposSaidaPortal.status === 302
      && (aposSaidaPortal.headers.get('location') || '').startsWith('/portal/login'),
    `status ${aposSaidaPortal.status}`
  );

  secao('9. Permissões por perfil');

  const financeiro = await entrar('financeiro', SENHA);
  verificar('Login do financeiro funciona', financeiro.resposta.status === 302, `status ${financeiro.resposta.status}`);

  const usuariosFinanceiro = await financeiro.sessao.get('/usuarios');
  verificar('Financeiro não acessa /usuarios', usuariosFinanceiro.status === 403, `status ${usuariosFinanceiro.status}`);

  const consultasFinanceiro = await financeiro.sessao.get('/consultas');
  verificar('Financeiro acessa /consultas', consultasFinanceiro.status === 200, `status ${consultasFinanceiro.status}`);

  const novaConsultaFinanceiro = await financeiro.sessao.get('/consultas/nova');
  verificar('Financeiro não cria consultas', novaConsultaFinanceiro.status === 403, `status ${novaConsultaFinanceiro.status}`);

  secao('10. Logout');

  const { csrf: csrfLogout } = await csrfDe(sessao, '/painel');
  const saida = await sessao.post('/logout', { _csrf: csrfLogout });
  verificar('Logout redireciona', saida.status === 302, `status ${saida.status}`);

  const aposSaida = await sessao.get('/painel');
  verificar('Sessão encerrada protege o painel', aposSaida.status === 302, `status ${aposSaida.status}`);
} catch (erro) {
  falhas += 1;
  console.error(`\n\u001b[31mErro inesperado:\u001b[0m ${erro.stack || erro.message}`);
} finally {
  if (conexao) {
    if (cpfSiteTeste) {
      const [pacientesTeste] = await conexao.query(
        'SELECT id FROM pacientes WHERE cpf = ?',
        [cpfSiteTeste]
      ).catch(() => [[]]);

      for (const paciente of pacientesTeste) {
        await conexao.query('DELETE FROM consultas WHERE paciente_id = ?', [paciente.id]).catch(() => {});
        await conexao.query('DELETE FROM pacientes WHERE id = ?', [paciente.id]).catch(() => {});
      }
    }

    if (consultaPortalTeste) {
      await conexao.query('DELETE FROM consultas WHERE id = ?', [consultaPortalTeste]).catch(() => {});
    }

    await conexao.end().catch(() => {});
  }
}

console.log(`\n${'─'.repeat(52)}`);
if (falhas) {
  console.log(`\u001b[31m${falhas} de ${testes} verificações falharam.\u001b[0m\n`);
  process.exit(1);
}
console.log(`\u001b[32mTodas as ${testes} verificações passaram.\u001b[0m\n`);
