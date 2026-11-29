'use strict';

const path = require('path');
const express = require('express');
const session = require('express-session');

const config = require('./config');
const db = require('./db');
const helpers = require('./helpers');
const { carregarUsuario, carregarPaciente } = require('./auth');
const {
  csrfProtection,
  logRequisicao,
  helmetMiddleware,
  naoEncontrado,
  tratarErro
} = require('./security');

process.env.TZ = config.timezone;

const app = express();

app.disable('x-powered-by');
app.set('trust proxy', config.trustProxy ? 1 : false);
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, '..', 'views'));

Object.assign(app.locals, helpers, {
  appName: config.appName,
  appUrl: config.appUrl,
  showDemoCredentials: config.showDemoCredentials,
  clinica: config.clinica
});

app.use(helmetMiddleware());
app.use(express.static(path.join(__dirname, '..', 'public'), {
  maxAge: config.isProduction ? '7d' : 0,
  etag: true
}));
app.use(express.urlencoded({ extended: false, limit: '100kb' }));
app.use(express.json({ limit: '100kb' }));

app.use(session({
  name: 'clinica.sid',
  secret: config.sessionSecret,
  resave: false,
  saveUninitialized: false,
  rolling: true,
  cookie: {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.cookieSecure,
    maxAge: 8 * 60 * 60 * 1000
  }
}));

app.use(csrfProtection);

app.use((req, res, next) => {
  res.locals.appName = config.appName;
  res.locals.appUrl = config.appUrl;
  res.locals.anoAtual = new Date().getFullYear();
  res.locals.rotaAtual = req.path;
  res.locals.usuario = null;
  res.locals.paciente = null;
  res.locals.flash = req.session.flash || null;
  delete req.session.flash;
  res.set('Cache-Control', 'no-store');
  next();
});

app.use(carregarUsuario);
app.use(carregarPaciente);
app.use(logRequisicao);

app.use('/', require('./routes/site'));
app.use('/portal', require('./routes/portal'));
app.use('/', require('./routes/auth'));
app.use('/', require('./routes/painel'));
app.use('/pacientes', require('./routes/pacientes'));
app.use('/dentistas', require('./routes/dentistas'));
app.use('/procedimentos', require('./routes/procedimentos'));
app.use('/consultas', require('./routes/consultas'));
app.use('/usuarios', require('./routes/usuarios'));
app.use('/relatorios', require('./routes/relatorios'));
app.use('/api', require('./routes/api'));

app.use(naoEncontrado);
app.use(tratarErro);

let servidor = null;

async function start() {
  const saude = await db.health();

  return new Promise((resolve, reject) => {
    servidor = app.listen(config.port, config.host, () => {
      const exibicao = config.host === '0.0.0.0' ? 'localhost' : config.host;
      console.log('');
      console.log(`  ${config.appName}`);
      console.log(`  Ambiente: ${config.env}`);
      console.log(`  Aplicação: http://${exibicao}:${config.port}`);
      console.log(`  Escutando em: ${config.host}:${config.port}`);
      console.log(`  Banco: ${config.db.user}@${config.db.host}:${config.db.port}/${config.db.database}`);
      console.log(`  MySQL ${saude.versao} | latência ${saude.latenciaMs} ms`);
      console.log('');
      resolve(servidor);
    });

    servidor.on('error', reject);
  });
}

async function encerrar(sinal) {
  console.log(`\n[${sinal}] encerrando...`);
  if (servidor) {
    servidor.close(async () => {
      await db.close();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000).unref();
  } else {
    process.exit(0);
  }
}

if (require.main === module) {
  start().catch((erro) => {
    console.error('[fatal] não foi possível iniciar a aplicação:', erro.message);
    process.exit(1);
  });
}

process.on('SIGINT', () => encerrar('SIGINT'));
process.on('SIGTERM', () => encerrar('SIGTERM'));

module.exports = { app, start };
