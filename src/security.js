'use strict';

const crypto = require('crypto');
const helmet = require('helmet');
const config = require('./config');

function seguroIgual(a, b) {
  const bufferA = Buffer.from(String(a));
  const bufferB = Buffer.from(String(b));
  return bufferA.length === bufferB.length && crypto.timingSafeEqual(bufferA, bufferB);
}

function csrfProtection(req, res, next) {
  if (!req.session.csrfToken) {
    req.session.csrfToken = crypto.randomBytes(32).toString('hex');
  }

  res.locals.csrfToken = req.session.csrfToken;

  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();

  const recebido = req.body?._csrf || req.get('x-csrf-token');
  if (!recebido || !seguroIgual(recebido, req.session.csrfToken)) {
    const erro = new Error('Token de segurança inválido ou expirado. Recarregue a página e tente novamente.');
    erro.status = 403;
    return next(erro);
  }

  return next();
}

function rateLimit({ janelaMs = 15 * 60 * 1000, max = 10, chave = (req) => req.ip, aoLimitar } = {}) {
  const tentativas = new Map();

  const limpeza = setInterval(() => {
    const agora = Date.now();
    for (const [k, v] of tentativas) {
      if (v.reset <= agora) tentativas.delete(k);
    }
  }, janelaMs);
  if (limpeza.unref) limpeza.unref();

  return (req, res, next) => {
    const k = chave(req) || 'desconhecido';
    const agora = Date.now();
    let registro = tentativas.get(k);

    if (!registro || registro.reset <= agora) {
      registro = { contagem: 0, reset: agora + janelaMs };
      tentativas.set(k, registro);
    }

    registro.contagem += 1;

    if (registro.contagem > max) {
      res.set('Retry-After', String(Math.ceil((registro.reset - agora) / 1000)));
      if (aoLimitar) return aoLimitar(req, res);
      return res.status(429).send('Muitas tentativas. Tente novamente mais tarde.');
    }

    return next();
  };
}

function logRequisicao(req, res, next) {
  const inicio = process.hrtime.bigint();

  res.on('finish', () => {
    const duracaoMs = Number(process.hrtime.bigint() - inicio) / 1e6;
    const ip = req.ip || req.socket?.remoteAddress || '-';
    const encaminhado = req.get('x-forwarded-for') || '-';
    const protocolo = req.get('x-forwarded-proto') || req.protocol;
    console.log(
      `[${new Date().toISOString()}] ${req.method} ${req.originalUrl} -> ${res.statusCode} ` +
      `${duracaoMs.toFixed(1)}ms ip=${ip} xff=${encaminhado} proto=${protocolo}`
    );
  });

  next();
}

function helmetMiddleware() {
  return helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:'],
        fontSrc: ["'self'"],
        connectSrc: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
        baseUri: ["'self'"],
        objectSrc: ["'none'"],
        upgradeInsecureRequests: config.isProduction ? [] : null
      }
    },
    crossOriginEmbedderPolicy: false,
    strictTransportSecurity: config.isProduction ? undefined : false
  });
}

function naoEncontrado(req, res) {
  res.status(404).render('erros/404', {
    titulo: 'Página não encontrada',
    ativo: '',
    mensagem: 'O endereço que você tentou abrir não existe.'
  });
}

function tratarErro(erro, req, res, next) {
  if (res.headersSent) return next(erro);

  const status = Number(erro.status) || 500;

  if (status >= 500) {
    console.error('[erro]', erro);
  }

  const mensagem = status === 403
    ? 'Sua sessão expirou ou o formulário perdeu a validade. Recarregue a página e tente novamente.'
    : status === 429
      ? 'Muitas tentativas. Aguarde alguns minutos antes de tentar novamente.'
      : status === 404
        ? 'O endereço que você tentou abrir não existe.'
        : 'Ocorreu um erro inesperado. Tente novamente em instantes.';

  return res.status(status).render(status === 404 ? 'erros/404' : status === 403 ? 'erros/403' : 'erros/500', {
    titulo: status === 404 ? 'Página não encontrada' : status === 403 ? 'Acesso negado' : 'Algo deu errado',
    ativo: '',
    mensagem,
    detalhe: config.isProduction ? null : erro.stack
  });
}

module.exports = {
  csrfProtection,
  rateLimit,
  logRequisicao,
  helmetMiddleware,
  naoEncontrado,
  tratarErro
};
