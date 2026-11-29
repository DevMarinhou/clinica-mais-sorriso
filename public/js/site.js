'use strict';

(function () {
  /* ---------- Menu do site ---------- */

  const botaoSite = document.querySelector('[data-menu-site]');
  const navSite = document.getElementById('menu-site');

  function fecharMenuSite() {
    document.body.classList.remove('site-menu-aberto');
    if (botaoSite) botaoSite.setAttribute('aria-expanded', 'false');
  }

  if (botaoSite && navSite) {
    botaoSite.addEventListener('click', function () {
      const aberto = document.body.classList.toggle('site-menu-aberto');
      botaoSite.setAttribute('aria-expanded', aberto ? 'true' : 'false');
    });

    navSite.querySelectorAll('a').forEach(function (link) {
      link.addEventListener('click', fecharMenuSite);
    });
  }

  /* ---------- Menu do portal ---------- */

  const botaoPortal = document.querySelector('[data-menu-portal]');

  if (botaoPortal) {
    botaoPortal.addEventListener('click', function () {
      const aberto = document.body.classList.toggle('portal-menu-aberto');
      botaoPortal.setAttribute('aria-expanded', aberto ? 'true' : 'false');
    });
  }

  /* ---------- Mostrar / ocultar senha ---------- */

  document.querySelectorAll('[data-ver-senha]').forEach(function (botao) {
    botao.addEventListener('click', function () {
      const seletor = botao.getAttribute('data-ver-senha');
      const campo = seletor ? document.querySelector(seletor) : null;
      if (!campo) return;

      const visivel = campo.type === 'text';
      campo.type = visivel ? 'password' : 'text';
      botao.setAttribute('aria-label', visivel ? 'Mostrar senha' : 'Ocultar senha');
      botao.classList.toggle('ativo', !visivel);

      const uso = botao.querySelector('use');
      if (uso) uso.setAttribute('href', visivel ? '#i-eye' : '#i-eye-off');
    });
  });

  /* ---------- Resumo do agendamento ---------- */

  const procedimento = document.querySelector('[data-agendamento-procedimento]');
  const dentista = document.querySelector('[data-agendamento-dentista]');
  const titulo = document.querySelector('[data-resumo-titulo]');
  const detalhe = document.querySelector('[data-resumo-detalhe]');
  const valor = document.querySelector('[data-resumo-valor]');

  if (procedimento && titulo) {
    const campoData = document.querySelector('input[name="data_hora"]');
    const formatoMoeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

    function formatarDataHora(valorCampo) {
      if (!valorCampo) return '';
      const data = new Date(valorCampo);
      if (Number.isNaN(data.getTime())) return '';
      return data.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' }) +
        ' às ' + data.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    }

    function atualizarResumo() {
      const opcao = procedimento.selectedOptions[0];
      const nome = opcao && opcao.dataset.nome;
      const preco = Number(opcao && opcao.dataset.preco);
      const duracao = opcao && opcao.dataset.duracao;
      const profissional = dentista && dentista.selectedOptions[0] && dentista.selectedOptions[0].value
        ? dentista.selectedOptions[0].textContent.trim()
        : '';
      const quando = formatarDataHora(campoData && campoData.value);

      if (!nome) {
        titulo.textContent = 'Selecione o procedimento';
        if (detalhe) detalhe.textContent = 'O resumo do seu agendamento aparece aqui.';
        if (valor) valor.textContent = '—';
        return;
      }

      titulo.textContent = nome;
      const partes = [];
      if (profissional) partes.push(profissional);
      if (quando) partes.push(quando);
      if (duracao) partes.push(duracao + ' min');
      if (detalhe) detalhe.textContent = partes.join(' · ') || 'Escolha o dentista e o horário.';
      if (valor) valor.textContent = Number.isFinite(preco) ? formatoMoeda.format(preco) : '—';
    }

    procedimento.addEventListener('change', atualizarResumo);
    if (dentista) dentista.addEventListener('change', atualizarResumo);
    if (campoData) campoData.addEventListener('change', atualizarResumo);
    atualizarResumo();
  }
})();
