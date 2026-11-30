# Checklist e roteiro de apresentação

**Projeto:** Clínica Mais Sorriso — Redes II
**Duração sugerida:** 10 a 15 minutos de demonstração + perguntas.

---

## 1. Antes de começar (na véspera)

### Infraestrutura

- [ ] As três VMs estão **running** na AWS e na mesma VPC/AZ.
- [ ] Elastic IP associado à VM02 (Nginx).
- [ ] DNS `clinica.seudominio.com` aponta para o Elastic IP (`dig +short`).
- [ ] Certificado válido: `sudo certbot certificates` mostra mais de 30 dias.
- [ ] `sudo systemctl status clinica nginx mysql` — os três **active (running)**.
- [ ] `curl -s https://clinica.seudominio.com:8443/api/health` retorna `"status":"ok"`.
- [ ] Security Groups: 8443 aberto ao mundo; 3000 e 3306 apenas por referência.
- [ ] UFW ativo nas três VMs (`sudo ufw status verbose`).
- [ ] Backup recente do banco (`ls -lh /var/backups/clinica/`).

### Apresentação

- [ ] Aba aberta em `https://clinica.seudominio.com:8443/login`.
- [ ] Credenciais à mão: `admin` / `senha123`.
- [ ] Aba do site público (`/`) e do portal (`/portal/login`) abertas.
- [ ] Credenciais do paciente: CPF `123.456.789-09` / `paciente123`.
- [ ] Segunda janela anônima para demonstrar outro perfil (`financeiro`).
- [ ] Terminal SSH na VM02 com `sudo journalctl -u clinica -f` (opcional).
- [ ] Slides/relatório abertos para mostrar a arquitetura.
- [ ] Plano B: projeto rodando localmente (`npm start` + MySQL) caso a rede falhe.
- [ ] Celular com o site aberto para mostrar responsividade.

---

## 2. Roteiro de demonstração (15 minutos)

### 2.1 Abertura — 1 min

> “Este é o sistema de gestão da Clínica Mais Sorriso, desenvolvido em Node.js e MySQL
> para o projeto final de Redes II. Ele está publicado em três VMs na AWS, com
> HTTPS na porta 8443, e o banco e a aplicação não têm acesso pela internet.”

Mostre rapidamente o diagrama da arquitetura (seção 3 do relatório).

### 2.2 Login e painel — 2 min

1. Abra `https://clinica.seudominio.com:8443`.
2. Destaque o **cadeado** e o domínio com `:8443` na barra de endereço.
3. Entre com `admin` / `senha123`.
4. No painel, mostre:
   - KPIs (pacientes, consultas de hoje, confirmações pendentes, faturamento);
   - agenda do dia;
   - gráfico de status e receita dos últimos 6 meses;
   - próximos atendimentos.
5. Passe o mouse nos cards para mostrar as animações discretas.

**Fala sugerida:** “os números são calculados no MySQL a cada requisição, não são
valores fixos.”

### 2.3 Pacientes — 2 min

1. Abra **Pacientes**.
2. Busque por parte de um nome (a lista filtra ao digitar).
3. Abra a ficha de um paciente:
   - histórico de consultas;
   - próximo atendimento;
   - dados de contato.
4. Clique em **Novo paciente** e digite um CPF inválido, por exemplo
   `111.111.111-11`, para mostrar a validação.
5. Digite `12345678909` e mostre a máscara virando `123.456.789-09`.
6. **Não salve** (ou salve e exclua em seguida) para não sujar os dados.

### 2.4 Agendamento e conflito — 3 min (ponto alto)

1. Abra **Agenda → Novo agendamento**.
2. Selecione paciente, dentista, procedimento e horário.
3. Mostre o **resumo dinâmico**: duração, término previsto e valor.
   - Exemplo: procedimento de 90 min às 15:00 → término 16:30.
4. Tente salvar em um horário já ocupado do mesmo dentista.
5. Mostre o alerta de **conflito** com os dados da consulta existente.
6. Ajuste para um horário livre e salve.
7. Na listagem, altere o status para **Confirmada** e depois **Concluída**.

**Fala sugerida:** “o conflito considera a duração do procedimento, não só o
horário de início. Consultas canceladas liberam o horário.”

### 2.5 Relatórios e CSV — 2 min

1. Abra **Relatórios**.
2. Filtre um período (por exemplo, o mês atual).
3. Mostre receita total, ticket médio, receita por procedimento e por dentista.
4. Clique em **Exportar CSV** e abra o arquivo no Excel/LibreOffice.
5. Destaque os acentos corretos (BOM UTF-8).

### 2.6 Perfis e segurança — 2 min

1. Abra o menu do usuário → **Sair**.
2. Entre como `financeiro` / `senha123`.
3. Tente acessar `/usuarios` pela URL.
4. Mostre a página **403** personalizada.
5. Mostre que o menu não exibe o que o perfil não pode acessar.
6. (Opcional) No terminal da VM02, mostre o log da requisição com IP e status.

**Fala sugerida:** “a permissão é validada no servidor; esconder o menu é só
usabilidade, não é a proteção.”

### 2.7 Site público e portal do paciente — 3 min

1. Abra `/` em uma janela anônima e mostre a home, os serviços e a equipe.
2. Em `/agendar`, preencha um CPF válido, escolha procedimento e horário e envie.
   Mostre a página de confirmação.
3. Abra `/portal/login` e entre com o CPF `123.456.789-09` e a senha
   `paciente123`.
4. No painel do paciente, mostre a próxima consulta e o histórico.
5. Abra uma consulta futura, mostre o detalhe e **cancele** (ou agende um novo
   horário pelo portal).
6. Volte à área da equipe e abra a ficha do paciente para mostrar o cartão
   **Portal do paciente** com a opção de redefinir/remover o acesso.

**Fala sugerida:** “o paciente só enxerga as próprias consultas; o filtro por
`paciente_id` é feito no servidor. A recepção controla quem tem acesso ao portal.”

### 2.8 Infraestrutura — 2 min (se a banca pedir)

No terminal:

```bash
# 1. O site responde com TLS válido
curl -I https://clinica.seudominio.com:8443/login

# 2. O certificado é Let's Encrypt e cobre o domínio
openssl s_client -connect clinica.seudominio.com:8443 \
  -servername clinica.seudominio.com </dev/null 2>/dev/null | \
  openssl x509 -noout -subject -issuer -dates

# 3. A porta 3000 NÃO responde de fora
curl --max-time 5 http://IP_PUBLICO_VM03:3000/ || echo "bloqueado, como esperado"

# 4. O MySQL NÃO responde de fora
mysql -h IP_PUBLICO_VM01 -u clinica_app -p --connect-timeout=5 || echo "bloqueado"
```

Mostre também:

```bash
sudo ss -tlnp | grep -E '8443|3000|3306'
sudo ufw status verbose
```

---

## 3. Perguntas prováveis da banca

**Por que três VMs e não uma?**
Separação de papéis e de superfície de ataque: só o proxy tem IP público e porta
aberta. Se a aplicação for comprometida, o banco continua isolado por Security
Group. Também permite escalar ou trocar cada camada de forma independente.

**Por que a porta 8443 e não 443?**
É requisito do enunciado. O Nginx escuta `8443 ssl`; não há `listen 80` nem
`listen 443`. A URL inclui `:8443`.

**Como o certificado foi emitido sem abrir a porta 80?**
Com o desafio **DNS-01** do Let's Encrypt: o Certbot grava um TXT em
`_acme-challenge` e a autoridade valida o domínio pelo DNS. A renovação é
automática com o plugin do provedor (Cloudflare, no exemplo).

**O que acontece se o Node cair?**
O systemd reinicia (`Restart=on-failure`, `RestartSec=5`). Durante a queda, o
Nginx devolve 502. O `journalctl -u clinica` mostra o motivo.

**O banco está exposto?**
Não. `bind-address = 10.0.1.10`, Security Group aceita 3306 apenas do SG-App e o
UFW repete a regra. Um teste externo dá timeout.

**Como o Node sabe o IP real do cliente atrás do proxy?**
O Nginx envia `X-Forwarded-For` e `X-Forwarded-Proto`; o Express usa
`trust proxy` e o log registra `ip` e `xff`.

**As senhas são seguras?**
São hashes **scrypt** com salt aleatório por usuário, no formato
`scrypt$salt$hash`, comparados em tempo constante. O banco nunca guarda a senha.

**Como evitam SQL injection?**
Todas as consultas usam placeholders `?` do `mysql2`; não há concatenação de
valores do usuário no SQL.

**Como evitam CSRF?**
Token de 32 bytes por sessão, embutido em todo formulário POST e validado no
servidor. POST sem token retorna 403.

**Como o paciente entra no portal?**
Com CPF e senha. A senha fica na coluna opcional `pacientes.senha`, com hash
scrypt. A recepção libera, redefine ou remove o acesso pela ficha do paciente.
Toda consulta do portal é filtrada por `paciente_id`; tentar abrir a consulta de
outro paciente retorna 404.

**O agendamento do site cria cadastro automaticamente?**
Sim. O sistema procura o CPF; se não existir, cadastra o paciente com os dados
informados. Depois valida horário comercial e conflito de agenda, grava a consulta
como `agendada` e registra a origem em `observacoes`. A recepção confirma o
horário.

**O paciente pode cancelar qualquer consulta?**
Somente consultas futuras com status `agendada` ou `confirmada`. Depois do
atendimento ou de uma consulta já cancelada, o portal orienta a falar com a
recepção.

**O que é o conflito de agenda?**
Duas consultas se sobrepõem se `inicio_A < fim_B` e `inicio_B < fim_A`, onde
`fim = inicio + duracao_minutos`. A verificação é feita para o dentista **e**
para o paciente, ignorando a própria consulta na edição e ignorando canceladas.

**Por que EJS e não React?**
Não há etapa de build, o deploy é mais simples e o HTML já sai pronto do
servidor. Para o escopo, o ganho de React não compensaria a complexidade.

**Qual a limitação conhecida?**
As sessões ficam em memória: reiniciar o serviço derruba os logins. Em produção
real, o próximo passo é um store no MySQL ou Redis. Também não há prontuário
clínico detalhado nem integração com convênios.

**O que foi feito com IA?**
A IA foi usada como assistente de implementação, testes e documentação, com
validação manual. O detalhamento está na seção 9 do relatório.

---

## 4. Plano B (se a AWS falhar)

1. No notebook: `cd clinica-odontologica-node && npm start`.
2. MySQL local já contém o banco `clinica_odontologica_dev` com o seed.
3. Acesse `http://localhost:3000` e use as mesmas contas.
4. Para o portal, use `http://localhost:3000/portal/login` com
   `123.456.789-09` / `paciente123`.
5. Mostre o relatório e os arquivos de deploy como evidência da implantação.
6. Se possível, tenha prints das telas na AWS (login, health check, `ufw status`).

---

## 5. Evidências para entregar

- [ ] URL pública funcionando com HTTPS na 8443.
- [ ] Print do painel e de uma ficha de paciente.
- [ ] Print do site público (home/serviços) e do portal do paciente.
- [ ] Print do conflito de agenda.
- [ ] CSV exportado.
- [ ] Print das páginas 403 e 404.
- [ ] `curl` do `/api/health` com o banco ok.
- [ ] `openssl s_client` mostrando o certificado.
- [ ] `ss -tlnp` / `ufw status` comprovando o isolamento.
- [ ] Repositório com README, DER, relatório e arquivos de deploy.
- [ ] Seção de uso de IA preenchida no relatório.

---

## 6. Frases de encerramento

> “O sistema mantém as cinco tabelas e as regras do projeto original, mas com uma
> interface nova e uma implantação em três camadas. O resultado é uma aplicação
> que a recepção consegue usar sem treinamento longo e que demonstra, na prática,
> segmentação de rede, proxy reverso, TLS e isolamento de banco.”

> “Os pontos que eu evoluiria são: sessões persistentes, prontuário clínico,
> backup automatizado com teste de restauração e monitoramento.”
