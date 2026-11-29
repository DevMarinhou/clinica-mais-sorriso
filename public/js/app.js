'use strict';

(function () {
  const reduzirMovimento = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- Menu lateral ---------- */

  const corpo = document.body;
  const botaoAbrir = document.querySelector('[data-abrir-menu]');
  const botaoFechar = document.querySelector('[data-fechar-menu]');
  const overlay = document.querySelector('[data-overlay]');

  function abrirMenu() {
    corpo.classList.add('menu-aberto');
    if (botaoAbrir) botaoAbrir.setAttribute('aria-expanded', 'true');
  }

  function fecharMenu() {
    corpo.classList.remove('menu-aberto');
    if (botaoAbrir) botaoAbrir.setAttribute('aria-expanded', 'false');
  }

  if (botaoAbrir) botaoAbrir.addEventListener('click', abrirMenu);
  if (botaoFechar) botaoFechar.addEventListener('click', fecharMenu);
  if (overlay) overlay.addEventListener('click', fecharMenu);

  /* ---------- Menu do usuário ---------- */

  const botaoUsuario = document.querySelector('[data-menu-usuario]');
  const painelUsuario = document.querySelector('[data-menu-usuario-painel]');

  function fecharMenuUsuario() {
    if (!botaoUsuario || !painelUsuario) return;
    painelUsuario.hidden = true;
    botaoUsuario.setAttribute('aria-expanded', 'false');
  }

  if (botaoUsuario && painelUsuario) {
    botaoUsuario.addEventListener('click', (evento) => {
      evento.stopPropagation();
      const aberto = !painelUsuario.hidden;
      painelUsuario.hidden = aberto;
      botaoUsuario.setAttribute('aria-expanded', aberto ? 'false' : 'true');
    });

    document.addEventListener('click', (evento) => {
      if (!painelUsuario.hidden && !painelUsuario.contains(evento.target) && evento.target !== botaoUsuario) {
        fecharMenuUsuario();
      }
    });
  }

  document.addEventListener('keydown', (evento) => {
    if (evento.key !== 'Escape') return;
    fecharMenu();
    fecharMenuUsuario();
  });

  window.addEventListener('resize', () => {
    if (window.innerWidth > 1024) fecharMenu();
  });

  /* ---------- Toasts ---------- */

  document.querySelectorAll('[data-toast]').forEach((toast) => {
    let temporizador = null;

    const remover = () => {
      if (temporizador) clearTimeout(temporizador);
      toast.style.transition = 'opacity .25s ease, transform .25s ease';
      toast.style.opacity = '0';
      toast.style.transform = 'translateY(12px)';
      window.setTimeout(() => toast.remove(), 260);
    };

    const agendar = (tempo = 6000) => {
      temporizador = window.setTimeout(remover, tempo);
    };

    const fechar = toast.querySelector('[data-fechar-toast]');
    if (fechar) fechar.addEventListener('click', remover);

    toast.addEventListener('mouseenter', () => {
      if (temporizador) clearTimeout(temporizador);
    });
    toast.addEventListener('mouseleave', () => agendar(2500));

    agendar();
  });

  /* ---------- Diálogo de confirmação ---------- */

  const dialogo = document.querySelector('[data-dialogo-confirmar]');
  const dialogoTitulo = document.querySelector('[data-dialogo-titulo]');
  const dialogoMensagem = document.querySelector('[data-dialogo-mensagem]');

  document.querySelectorAll('form[data-confirm]').forEach((formulario) => {
    formulario.addEventListener('submit', (evento) => {
      if (formulario.dataset.confirmado === 'sim') return;

      evento.preventDefault();
      const mensagem = formulario.dataset.confirm || 'Tem certeza de que deseja continuar?';

      const prosseguir = () => {
        formulario.dataset.confirmado = 'sim';
        if (typeof formulario.requestSubmit === 'function') {
          formulario.requestSubmit();
        } else {
          formulario.submit();
        }
      };

      if (!dialogo || typeof dialogo.showModal !== 'function') {
        if (window.confirm(mensagem)) prosseguir();
        return;
      }

      if (dialogoTitulo) dialogoTitulo.textContent = 'Confirmar ação';
      if (dialogoMensagem) dialogoMensagem.textContent = mensagem;

      dialogo.returnValue = 'cancelar';
      dialogo.showModal();

      dialogo.addEventListener('close', function aoFechar() {
        dialogo.removeEventListener('close', aoFechar);
        if (dialogo.returnValue === 'confirmar') prosseguir();
      }, { once: true });
    });
  });

  /* ---------- Máscaras de CPF e telefone ---------- */

  function formatarCpf(valor) {
    const digitos = valor.replace(/\D/g, '').slice(0, 11);
    return digitos
      .replace(/(\d{3})(\d)/, '$1.$2')
      .replace(/(\d{3})(\d)/, '$1.$2')
      .replace(/(\d{3})(\d{1,2})$/, '$1-$2');
  }

  function formatarTelefone(valor) {
    const digitos = valor.replace(/\D/g, '').slice(0, 11);
    if (digitos.length <= 10) {
      return digitos
        .replace(/(\d{2})(\d)/, '($1) $2')
        .replace(/(\d{4})(\d{1,4})$/, '$1-$2');
    }
    return digitos
      .replace(/(\d{2})(\d)/, '($1) $2')
      .replace(/(\d{5})(\d{1,4})$/, '$1-$2');
  }

  document.querySelectorAll('[data-mask]').forEach((campo) => {
    const tipo = campo.dataset.mask;
    const formatar = tipo === 'cpf' ? formatarCpf : formatarTelefone;

    if (campo.value) campo.value = formatar(campo.value);

    campo.addEventListener('input', () => {
      const posicaoFinal = campo.selectionStart === campo.value.length;
      campo.value = formatar(campo.value);
      if (posicaoFinal) {
        const fim = campo.value.length;
        campo.setSelectionRange(fim, fim);
      }
    });
  });

  /* ---------- Mostrar/ocultar senha ---------- */

  document.querySelectorAll('[data-toggle-senha]').forEach((botao) => {
    const campo = document.getElementById(botao.dataset.toggleSenha);
    if (!campo) return;

    botao.addEventListener('click', () => {
      const visivel = campo.type === 'text';
      campo.type = visivel ? 'password' : 'text';
      botao.setAttribute('aria-label', visivel ? 'Mostrar senha' : 'Ocultar senha');
      const uso = botao.querySelector('use');
      if (uso) uso.setAttribute('href', visivel ? '#i-eye' : '#i-eye-off');
    });
  });

  /* ---------- Contadores animados ---------- */

  const formatoNumero = new Intl.NumberFormat('pt-BR');
  const formatoMoeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

  function formatarValor(valor, formato) {
    return formato === 'moeda' ? formatoMoeda.format(valor) : formatoNumero.format(valor);
  }

  function animarContador(elemento) {
    const alvo = Number(String(elemento.dataset.contador || '0').replace(',', '.'));
    if (!Number.isFinite(alvo)) return;
    const formato = elemento.dataset.formato || 'numero';

    if (reduzirMovimento) {
      elemento.textContent = formatarValor(alvo, formato);
      return;
    }

    const duracao = 900;
    const inicio = performance.now();

    function passo(agora) {
      const progresso = Math.min((agora - inicio) / duracao, 1);
      const suavizado = 1 - Math.pow(1 - progresso, 3);
      elemento.textContent = formatarValor(alvo * suavizado, formato);
      if (progresso < 1) requestAnimationFrame(passo);
      else elemento.textContent = formatarValor(alvo, formato);
    }

    requestAnimationFrame(passo);
  }

  const contadores = document.querySelectorAll('[data-contador]');
  if (contadores.length) {
    if ('IntersectionObserver' in window) {
      const observador = new IntersectionObserver((entradas, obs) => {
        entradas.forEach((entrada) => {
          if (!entrada.isIntersecting) return;
          animarContador(entrada.target);
          obs.unobserve(entrada.target);
        });
      }, { threshold: 0.25 });

      contadores.forEach((contador) => observador.observe(contador));
    } else {
      contadores.forEach(animarContador);
    }
  }

  /* ---------- Resumo do agendamento ---------- */

  const campoProcedimento = document.querySelector('[data-procedimento]');
  const campoHora = document.querySelector('[data-hora-consulta]');

  if (campoProcedimento && campoHora) {
    const campoPaciente = document.querySelector('select[name="paciente_id"]');
    const campoDentista = document.querySelector('select[name="dentista_id"]');

    const resumoPaciente = document.querySelector('[data-resumo-paciente]');
    const resumoDentista = document.querySelector('[data-resumo-dentista]');
    const resumoProcedimento = document.querySelector('[data-resumo-procedimento]');
    const resumoDuracao = document.querySelector('[data-resumo-duracao]');
    const resumoTermino = document.querySelector('[data-resumo-termino]');
    const resumoPreco = document.querySelector('[data-resumo-preco]');

    function textoOpcao(select) {
      if (!select || !select.selectedOptions || !select.selectedOptions[0]) return '—';
      const opcao = select.selectedOptions[0];
      if (!opcao.value) return '—';
      return opcao.dataset.nome || opcao.textContent.trim().split(' — ')[0];
    }

    function atualizarResumo() {
      const opcao = campoProcedimento.selectedOptions[0];
      const temProcedimento = opcao && opcao.value;
      const duracao = temProcedimento ? Number(opcao.dataset.duracao || 0) : 0;
      const preco = temProcedimento ? Number(opcao.dataset.preco || 0) : 0;

      if (resumoPaciente) resumoPaciente.textContent = textoOpcao(campoPaciente);
      if (resumoDentista) resumoDentista.textContent = textoOpcao(campoDentista);
      if (resumoProcedimento) resumoProcedimento.textContent = textoOpcao(campoProcedimento);
      if (resumoDuracao) resumoDuracao.textContent = duracao ? `${duracao} min` : '—';
      if (resumoPreco) resumoPreco.textContent = temProcedimento ? formatoMoeda.format(preco) : '—';

      if (resumoTermino) {
        if (!campoHora.value || !duracao) {
          resumoTermino.textContent = '—';
        } else {
          const inicio = new Date(campoHora.value);
          if (Number.isNaN(inicio.getTime())) {
            resumoTermino.textContent = '—';
          } else {
            const fim = new Date(inicio.getTime() + duracao * 60000);
            resumoTermino.textContent = fim.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
          }
        }
      }
    }

    [campoPaciente, campoDentista, campoProcedimento, campoHora].forEach((campo) => {
      if (!campo) return;
      campo.addEventListener('change', atualizarResumo);
      campo.addEventListener('input', atualizarResumo);
    });

    atualizarResumo();
  }

  /* ---------- Filtros que enviam sozinhos ---------- */

  document.querySelectorAll('[data-auto-enviar]').forEach((campo) => {
    campo.addEventListener('change', () => {
      const formulario = campo.closest('form');
      if (formulario) formulario.submit();
    });
  });

  /* ---------- Impressão ---------- */

  document.querySelectorAll('[data-imprimir]').forEach((botao) => {
    botao.addEventListener('click', () => window.print());
  });
})();
