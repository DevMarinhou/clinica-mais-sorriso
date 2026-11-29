'use strict';

const STATUS_CONSULTA = [
  { valor: 'agendada', label: 'Agendada', classe: 'info', icone: 'calendar' },
  { valor: 'confirmada', label: 'Confirmada', classe: 'primario', icone: 'check' },
  { valor: 'em_andamento', label: 'Em andamento', classe: 'aviso', icone: 'clock' },
  { valor: 'concluida', label: 'Concluída', classe: 'sucesso', icone: 'check-circle' },
  { valor: 'cancelada', label: 'Cancelada', classe: 'perigo', icone: 'x-circle' }
];

const PERFIS = [
  { valor: 'admin', label: 'Administrador', classe: 'perigo' },
  { valor: 'recepcao', label: 'Recepção', classe: 'info' },
  { valor: 'dentista', label: 'Dentista', classe: 'primario' },
  { valor: 'financeiro', label: 'Financeiro', classe: 'aviso' }
];

const STATUS_VALORES = STATUS_CONSULTA.map((s) => s.valor);
const PERFIL_VALORES = PERFIS.map((p) => p.valor);

function normalizarTexto(valor) {
  return String(valor ?? '').replace(/\s+/g, ' ').trim();
}

function somenteDigitos(valor) {
  return String(valor ?? '').replace(/\D/g, '');
}

function formatarCpf(valor) {
  const digitos = somenteDigitos(valor);
  if (digitos.length !== 11) return String(valor ?? '').trim();
  return digitos.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4');
}

function normalizarCpf(valor) {
  const digitos = somenteDigitos(valor);
  return digitos.length === 11 ? formatarCpf(digitos) : String(valor ?? '').trim();
}

function cpfValido(valor) {
  const cpf = somenteDigitos(valor);
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;

  let soma = 0;
  for (let i = 0; i < 9; i += 1) soma += Number(cpf[i]) * (10 - i);
  let digito1 = (soma * 10) % 11;
  if (digito1 === 10) digito1 = 0;
  if (digito1 !== Number(cpf[9])) return false;

  soma = 0;
  for (let i = 0; i < 10; i += 1) soma += Number(cpf[i]) * (11 - i);
  let digito2 = (soma * 10) % 11;
  if (digito2 === 10) digito2 = 0;
  return digito2 === Number(cpf[10]);
}

function formatarTelefone(valor) {
  const d = somenteDigitos(valor);
  if (d.length === 11) return d.replace(/(\d{2})(\d{5})(\d{4})/, '($1) $2-$3');
  if (d.length === 10) return d.replace(/(\d{2})(\d{4})(\d{4})/, '($1) $2-$3');
  return String(valor ?? '').trim();
}

function normalizarTelefone(valor) {
  const d = somenteDigitos(valor);
  return d.length === 10 || d.length === 11 ? formatarTelefone(d) : String(valor ?? '').trim();
}

function telefoneValido(valor) {
  const d = somenteDigitos(valor);
  return d.length === 10 || d.length === 11;
}

function emailValido(valor) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(valor || ''));
}

function dataValida(valor) {
  const s = String(valor || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [ano, mes, dia] = s.split('-').map(Number);
  const data = new Date(ano, mes - 1, dia);
  return data.getFullYear() === ano && data.getMonth() === mes - 1 && data.getDate() === dia;
}

function dataHoraValida(valor) {
  const s = String(valor || '');
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s)) return false;
  const [data, hora] = s.split('T');
  if (!dataValida(data)) return false;
  const [h, m] = hora.split(':').map(Number);
  return h >= 0 && h < 24 && m >= 0 && m < 60;
}

function paraMysqlDataHora(valor) {
  const s = String(valor || '').replace('T', ' ');
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(s)) return `${s}:00`;
  return s;
}

function paraInputDataHora(valor) {
  if (!valor) return '';
  return String(valor).replace(' ', 'T').slice(0, 16);
}

function hojeISO() {
  const d = new Date();
  const mes = String(d.getMonth() + 1).padStart(2, '0');
  const dia = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mes}-${dia}`;
}

function agoraInput() {
  const d = new Date();
  const mes = String(d.getMonth() + 1).padStart(2, '0');
  const dia = String(d.getDate()).padStart(2, '0');
  const hora = String(d.getHours()).padStart(2, '0');
  const minuto = String(d.getMinutes()).padStart(2, '0');
  return `${d.getFullYear()}-${mes}-${dia}T${hora}:${minuto}`;
}

function formatarData(valor) {
  if (!valor) return '—';
  const s = String(valor).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return String(valor);
  const [ano, mes, dia] = s.split('-');
  return `${dia}/${mes}/${ano}`;
}

function formatarHora(valor) {
  if (!valor) return '—';
  const s = String(valor);
  if (/^\d{2}:\d{2}/.test(s)) return s.slice(0, 5);
  const encontrado = s.match(/(\d{2}:\d{2})/);
  return encontrado ? encontrado[1] : '—';
}

function formatarDataHora(valor) {
  if (!valor) return '—';
  return `${formatarData(valor)} ${formatarHora(valor)}`;
}

function formatarDataHoraCurta(valor) {
  if (!valor) return '—';
  const s = String(valor);
  const data = s.slice(0, 10);
  const hora = formatarHora(s);
  const hoje = hojeISO();
  const amanha = new Date();
  amanha.setDate(amanha.getDate() + 1);
  const amanhaISO = `${amanha.getFullYear()}-${String(amanha.getMonth() + 1).padStart(2, '0')}-${String(amanha.getDate()).padStart(2, '0')}`;

  if (data === hoje) return `Hoje, ${hora}`;
  if (data === amanhaISO) return `Amanhã, ${hora}`;
  return `${formatarData(data)}, ${hora}`;
}

function diaSemana(valor) {
  if (!valor) return '';
  const data = new Date(`${String(valor).slice(0, 10)}T12:00:00`);
  if (Number.isNaN(data.getTime())) return '';
  const texto = new Intl.DateTimeFormat('pt-BR', { weekday: 'long' }).format(data);
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

function idade(nascimento) {
  if (!nascimento || !dataValida(String(nascimento).slice(0, 10))) return null;
  const [ano, mes, dia] = String(nascimento).slice(0, 10).split('-').map(Number);
  const hoje = new Date();
  let anos = hoje.getFullYear() - ano;
  const aindaNaoFez = hoje.getMonth() + 1 < mes || (hoje.getMonth() + 1 === mes && hoje.getDate() < dia);
  if (aindaNaoFez) anos -= 1;
  return anos >= 0 ? anos : null;
}

function iniciais(nome) {
  const partes = normalizarTexto(nome).split(' ').filter(Boolean);
  if (!partes.length) return '?';
  if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase();
  return `${partes[0][0]}${partes[partes.length - 1][0]}`.toUpperCase();
}

function corAvatar(id) {
  return `avatar-${(Math.abs(Number(id) || 0) % 6) + 1}`;
}

function formatarMoeda(valor) {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(valor) || 0);
}

function formatarNumero(valor) {
  return new Intl.NumberFormat('pt-BR').format(Number(valor) || 0);
}

function formatarPercentual(valor) {
  const numero = Number(valor) || 0;
  const texto = Number.isInteger(numero) ? String(numero) : numero.toFixed(1).replace('.', ',');
  return `${texto}%`;
}

function plural(quantidade, singular, pluralTexto) {
  return Number(quantidade) === 1 ? singular : pluralTexto;
}

function hojeExtenso() {
  const texto = new Intl.DateTimeFormat('pt-BR', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric'
  }).format(new Date());
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

function saudacao() {
  const hora = new Date().getHours();
  if (hora < 12) return 'Bom dia';
  if (hora < 18) return 'Boa tarde';
  return 'Boa noite';
}

function statusInfo(valor) {
  return STATUS_CONSULTA.find((s) => s.valor === valor) || {
    valor,
    label: valor || '—',
    classe: 'neutro',
    icone: 'help'
  };
}

function perfilInfo(valor) {
  return PERFIS.find((p) => p.valor === valor) || {
    valor,
    label: valor || '—',
    classe: 'neutro'
  };
}

function paginacao(total, pagina, porPagina = 8) {
  const totalNumero = Math.max(0, Number(total) || 0);
  const porPaginaNumero = Math.max(1, Number(porPagina) || 8);
  const totalPaginas = Math.max(1, Math.ceil(totalNumero / porPaginaNumero));
  const paginaAtual = Math.min(Math.max(1, Number(pagina) || 1), totalPaginas);
  const offset = (paginaAtual - 1) * porPaginaNumero;

  const paginas = [];
  for (let i = 1; i <= totalPaginas; i += 1) {
    if (i === 1 || i === totalPaginas || Math.abs(i - paginaAtual) <= 1) {
      paginas.push(i);
    } else if (paginas[paginas.length - 1] !== '...') {
      paginas.push('...');
    }
  }

  return {
    total: totalNumero,
    pagina: paginaAtual,
    porPagina: porPaginaNumero,
    totalPaginas,
    offset,
    paginas,
    temAnterior: paginaAtual > 1,
    temProxima: paginaAtual < totalPaginas,
    anterior: paginaAtual - 1,
    proxima: paginaAtual + 1
  };
}

function validarLogin(body) {
  const valores = {
    login: normalizarTexto(body.login),
    senha: String(body.senha || '')
  };
  const erros = {};

  if (valores.login.length < 3 || valores.login.length > 50) {
    erros.login = 'Informe o usuário de acesso.';
  }
  if (valores.senha.length < 1 || valores.senha.length > 100) {
    erros.senha = 'Informe a senha.';
  }

  return { valores, erros };
}

function validarPaciente(body) {
  const valores = {
    nome: normalizarTexto(body.nome),
    cpf: normalizarCpf(body.cpf),
    data_nascimento: String(body.data_nascimento || '').trim(),
    telefone: normalizarTelefone(body.telefone),
    email: String(body.email || '').trim().toLowerCase(),
    endereco: normalizarTexto(body.endereco)
  };
  const erros = {};

  if (valores.nome.length < 3 || valores.nome.length > 100) {
    erros.nome = 'Informe o nome completo (3 a 100 caracteres).';
  }
  if (!cpfValido(valores.cpf)) {
    erros.cpf = 'CPF inválido. Confira os 11 dígitos.';
  }
  if (!dataValida(valores.data_nascimento)) {
    erros.data_nascimento = 'Informe uma data de nascimento válida.';
  } else {
    const nascimento = new Date(`${valores.data_nascimento}T12:00:00`);
    const hoje = new Date();
    hoje.setHours(23, 59, 59, 999);
    if (nascimento > hoje) {
      erros.data_nascimento = 'A data de nascimento não pode estar no futuro.';
    } else if (idade(valores.data_nascimento) > 120) {
      erros.data_nascimento = 'Confira a data de nascimento.';
    }
  }
  if (valores.telefone && !telefoneValido(valores.telefone)) {
    erros.telefone = 'Telefone inválido. Use DDD + número.';
  }
  if (valores.email && !emailValido(valores.email)) {
    erros.email = 'E-mail inválido.';
  }
  if (valores.endereco.length > 150) {
    erros.endereco = 'Endereço muito longo (máximo 150 caracteres).';
  }

  return { valores, erros };
}

function validarLoginPaciente(body) {
  const valores = {
    cpf: normalizarCpf(body.cpf),
    senha: String(body.senha || '')
  };
  const erros = {};

  if (!cpfValido(valores.cpf)) erros.cpf = 'Informe um CPF válido.';
  if (!valores.senha) erros.senha = 'Informe sua senha.';

  return { valores, erros };
}

function validarAgendamento(body) {
  const valores = {
    dentista_id: Number(body.dentista_id) || 0,
    procedimento_id: Number(body.procedimento_id) || 0,
    data_hora: String(body.data_hora || '').trim(),
    observacoes: normalizarTexto(body.observacoes)
  };
  const erros = {};

  if (valores.dentista_id <= 0) erros.dentista_id = 'Selecione o dentista.';
  if (valores.procedimento_id <= 0) erros.procedimento_id = 'Selecione o procedimento.';
  if (!dataHoraValida(valores.data_hora)) {
    erros.data_hora = 'Informe a data e o horário do atendimento.';
  } else {
    valores.data_hora_mysql = paraMysqlDataHora(valores.data_hora);
  }
  if (valores.observacoes.length > 180) {
    erros.observacoes = 'Observações muito longas (máximo 180 caracteres).';
  }

  return { valores, erros };
}

function validarContatoPaciente(body) {
  const valores = {
    telefone: normalizarTelefone(body.telefone),
    email: String(body.email || '').trim().toLowerCase()
  };
  const erros = {};

  if (!valores.telefone && !valores.email) {
    erros.telefone = 'Informe um telefone ou um e-mail para contato.';
  }
  if (valores.telefone && !telefoneValido(valores.telefone)) {
    erros.telefone = 'Telefone inválido. Use DDD + número.';
  }
  if (valores.email && !emailValido(valores.email)) {
    erros.email = 'E-mail inválido.';
  }

  return { valores, erros };
}

function validarTrocaSenhaPaciente(body) {
  const valores = {
    senha_atual: String(body.senha_atual || ''),
    nova_senha: String(body.nova_senha || ''),
    confirmar_senha: String(body.confirmar_senha || '')
  };
  const erros = {};

  if (valores.nova_senha) {
    if (valores.nova_senha.length < 6 || valores.nova_senha.length > 72) {
      erros.nova_senha = 'A nova senha deve ter entre 6 e 72 caracteres.';
    }
    if (valores.nova_senha !== valores.confirmar_senha) {
      erros.confirmar_senha = 'As senhas não conferem.';
    }
    if (!valores.senha_atual) {
      erros.senha_atual = 'Informe a senha atual para trocar a senha.';
    }
  }

  return { valores, erros };
}

function horarioComercial(dataHora, duracaoMinutos) {
  if (!dataHoraValida(dataHora)) return 'Informe uma data e um horário válidos.';

  const [data, hora] = String(dataHora).split('T');
  const [ano, mes, dia] = data.split('-').map(Number);
  const [h, m] = hora.split(':').map(Number);
  const inicio = new Date(ano, mes - 1, dia, h, m);

  if (inicio.getDay() === 0) {
    return 'Aos domingos a clínica está fechada. Escolha de segunda a sábado.';
  }

  const minutos = h * 60 + m;
  if (minutos < 8 * 60) return 'A clínica atende a partir das 8h.';

  const duracao = Number(duracaoMinutos) || 0;
  if (minutos + duracao > 18 * 60) return 'O atendimento precisa terminar até as 18h.';
  if (inicio.getTime() < Date.now() - 5 * 60 * 1000) return 'Escolha um horário a partir de agora.';

  return null;
}

function proximoDiaUtilISO(dias = 1) {
  const d = new Date();
  d.setDate(d.getDate() + dias);
  while (d.getDay() === 0) d.setDate(d.getDate() + 1);
  const mes = String(d.getMonth() + 1).padStart(2, '0');
  const dia = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mes}-${dia}`;
}

function consultaCancelavel(consulta) {
  if (!consulta || !['agendada', 'confirmada'].includes(consulta.status)) return false;
  const data = new Date(String(consulta.data_hora).replace(' ', 'T'));
  return !Number.isNaN(data.getTime()) && data.getTime() > Date.now();
}

function validarDentista(body) {
  const valores = {
    nome: normalizarTexto(body.nome),
    cro: normalizarTexto(body.cro).toUpperCase(),
    especialidade: normalizarTexto(body.especialidade),
    telefone: normalizarTelefone(body.telefone),
    email: String(body.email || '').trim().toLowerCase(),
    ativo: body.ativo === '1' || body.ativo === 'on' || body.ativo === true ? 1 : 0
  };
  const erros = {};

  if (valores.nome.length < 3 || valores.nome.length > 100) {
    erros.nome = 'Informe o nome do dentista (3 a 100 caracteres).';
  }
  if (valores.cro.length < 3 || valores.cro.length > 20) {
    erros.cro = 'Informe o CRO (3 a 20 caracteres).';
  }
  if (valores.especialidade.length > 60) {
    erros.especialidade = 'Especialidade muito longa (máximo 60).';
  }
  if (valores.telefone && !telefoneValido(valores.telefone)) {
    erros.telefone = 'Telefone inválido. Use DDD + número.';
  }
  if (valores.email && !emailValido(valores.email)) {
    erros.email = 'E-mail inválido.';
  }

  return { valores, erros };
}

function validarProcedimento(body) {
  const precoTexto = String(body.preco ?? '').replace(',', '.');
  const valores = {
    nome: normalizarTexto(body.nome),
    descricao: normalizarTexto(body.descricao),
    preco: precoTexto,
    duracao_minutos: String(body.duracao_minutos ?? '').trim()
  };
  const erros = {};
  const preco = Number(precoTexto);
  const duracao = Number(valores.duracao_minutos);

  if (valores.nome.length < 3 || valores.nome.length > 80) {
    erros.nome = 'Informe o nome do procedimento (3 a 80 caracteres).';
  }
  if (valores.descricao.length > 200) {
    erros.descricao = 'Descrição muito longa (máximo 200).';
  }
  if (!Number.isFinite(preco) || preco < 0 || preco > 999999.99) {
    erros.preco = 'Informe um preço válido.';
  }
  if (!Number.isInteger(duracao) || duracao < 5 || duracao > 480) {
    erros.duracao_minutos = 'A duração deve ficar entre 5 e 480 minutos.';
  }

  return { valores, erros };
}

function validarConsulta(body) {
  const valores = {
    paciente_id: Number(body.paciente_id) || 0,
    dentista_id: Number(body.dentista_id) || 0,
    procedimento_id: Number(body.procedimento_id) || 0,
    data_hora: String(body.data_hora || '').trim(),
    status: STATUS_VALORES.includes(body.status) ? body.status : 'agendada',
    observacoes: normalizarTexto(body.observacoes)
  };
  const erros = {};

  if (valores.paciente_id <= 0) erros.paciente_id = 'Selecione o paciente.';
  if (valores.dentista_id <= 0) erros.dentista_id = 'Selecione o dentista.';
  if (valores.procedimento_id <= 0) erros.procedimento_id = 'Selecione o procedimento.';
  if (!dataHoraValida(valores.data_hora)) {
    erros.data_hora = 'Informe a data e o horário do atendimento.';
  } else {
    valores.data_hora_mysql = paraMysqlDataHora(valores.data_hora);
  }
  if (valores.observacoes.length > 255) {
    erros.observacoes = 'Observações muito longas (máximo 255).';
  }

  return { valores, erros };
}

function validarUsuario(body, { senhaObrigatoria = false } = {}) {
  const valores = {
    nome_usuario: normalizarTexto(body.nome_usuario).toLowerCase(),
    nome_completo: normalizarTexto(body.nome_completo),
    perfil: PERFIL_VALORES.includes(body.perfil) ? body.perfil : 'recepcao',
    senha: String(body.senha || ''),
    ativo: body.ativo === '1' || body.ativo === 'on' || body.ativo === true ? 1 : 0
  };
  const erros = {};

  if (!/^[a-z0-9._-]{3,50}$/.test(valores.nome_usuario)) {
    erros.nome_usuario = 'Use 3 a 50 caracteres: letras, números, ponto, hífen ou sublinhado.';
  }
  if (valores.nome_completo.length < 3 || valores.nome_completo.length > 100) {
    erros.nome_completo = 'Informe o nome completo (3 a 100 caracteres).';
  }
  if (!PERFIL_VALORES.includes(valores.perfil)) {
    erros.perfil = 'Selecione um perfil válido.';
  }
  if (senhaObrigatoria && !valores.senha) {
    erros.senha = 'Defina uma senha para o usuário.';
  }
  if (valores.senha && (valores.senha.length < 6 || valores.senha.length > 72)) {
    erros.senha = 'A senha deve ter entre 6 e 72 caracteres.';
  }

  return { valores, erros };
}

function validarTrocaSenha(body) {
  const valores = {
    nome_completo: normalizarTexto(body.nome_completo),
    senha_atual: String(body.senha_atual || ''),
    nova_senha: String(body.nova_senha || ''),
    confirmar_senha: String(body.confirmar_senha || '')
  };
  const erros = {};

  if (valores.nome_completo.length < 3 || valores.nome_completo.length > 100) {
    erros.nome_completo = 'Informe o nome completo (3 a 100 caracteres).';
  }
  if (valores.nova_senha) {
    if (valores.nova_senha.length < 6 || valores.nova_senha.length > 72) {
      erros.nova_senha = 'A nova senha deve ter entre 6 e 72 caracteres.';
    }
    if (valores.nova_senha !== valores.confirmar_senha) {
      erros.confirmar_senha = 'As senhas não conferem.';
    }
    if (!valores.senha_atual) {
      erros.senha_atual = 'Informe a senha atual para trocar a senha.';
    }
  }

  return { valores, erros };
}

module.exports = {
  STATUS_CONSULTA,
  PERFIS,
  STATUS_VALORES,
  PERFIL_VALORES,
  normalizarTexto,
  somenteDigitos,
  formatarCpf,
  normalizarCpf,
  cpfValido,
  formatarTelefone,
  normalizarTelefone,
  telefoneValido,
  emailValido,
  dataValida,
  dataHoraValida,
  paraMysqlDataHora,
  paraInputDataHora,
  hojeISO,
  agoraInput,
  formatarData,
  formatarHora,
  formatarDataHora,
  formatarDataHoraCurta,
  diaSemana,
  idade,
  iniciais,
  corAvatar,
  formatarMoeda,
  formatarNumero,
  formatarPercentual,
  plural,
  hojeExtenso,
  saudacao,
  statusInfo,
  perfilInfo,
  paginacao,
  validarLogin,
  validarLoginPaciente,
  validarAgendamento,
  validarContatoPaciente,
  validarTrocaSenhaPaciente,
  horarioComercial,
  proximoDiaUtilISO,
  consultaCancelavel,
  validarPaciente,
  validarDentista,
  validarProcedimento,
  validarConsulta,
  validarUsuario,
  validarTrocaSenha
};
