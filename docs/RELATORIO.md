# Relatório do projeto — Clínica Mais Sorriso

**Disciplina:** Redes II
**Projeto:** Sistema de gestão para clínica odontológica
**Aluno(a):** _preencher_
**Turma:** _preencher_
**Professor(a):** _preencher_
**Data:** novembro de 2026

---

## Resumo

Este trabalho apresenta a reimplementação do projeto Clínica Odontológica como uma
aplicação web **Node.js + MySQL**, com interface reformulada e implantação em três
máquinas virtuais Ubuntu Server 26.04 na AWS. A arquitetura separa banco de dados,
proxy reverso e aplicação: o MySQL fica na VM01, o Nginx com TLS na VM02 e o Node.js
na VM03. O acesso externo ocorre exclusivamente por HTTPS na porta **8443**; a
aplicação e o banco trocam tráfego apenas por IPs privados. O sistema cobre cadastro
de pacientes, dentistas e procedimentos, agendamento com detecção de conflitos,
controle de status, relatórios com exportação CSV, autenticação com hash scrypt,
CSRF, rate limit e permissões por perfil. Além da área interna, o sistema inclui um
**site público** com serviços, equipe e solicitação de agendamento, e um **portal do
paciente** com login por CPF, histórico, agendamento e cancelamento.

**Palavras-chave:** Node.js, MySQL, Nginx, AWS, HTTPS, redes de computadores.

---

## 1. Introdução

Clínicas odontológicas de pequeno porte costumam controlar agenda, pacientes e
procedimentos em planilhas ou cadernos. Isso dificulta a consulta ao histórico, a
verificação de horários ocupados e a produção de indicadores de faturamento. O
projeto propõe um sistema web simples de operar, bonito e funcional, que centraliza
essas tarefas e ao mesmo tempo exercita os conceitos de redes da disciplina:
endereçamento privado, segmentação por Security Groups, proxy reverso, TLS e
serviços systemd.

O ponto de partida foi o projeto **Clínica Odontológica** já existente, mantendo o
modelo de cinco tabelas e as regras de negócio. A camada de apresentação e o
servidor foram reescritos em Node.js, e a interface foi refeita com um design
system próprio, animações discretas e foco em usabilidade.

### 1.1 Objetivos

- Modernizar a interface e a experiência de uso do sistema original.
- Manter o modelo relacional de cinco tabelas e a integridade dos dados.
- Implantar a solução em três VMs Ubuntu Server 26.04 na mesma VPC.
- Publicar apenas o Nginx na internet, com HTTPS válido na porta 8443.
- Manter MySQL e Node inacessíveis externamente, usando IPs privados.
- Documentar o processo e o uso de ferramentas de IA.

### 1.2 Escopo

Incluído: autenticação, perfis, CRUD de pacientes/dentistas/procedimentos,
agendamento com conflito, status, relatórios, CSV, health check, site público,
portal do paciente e implantação.
Fora do escopo: prontuário clínico detalhado, odontograma, faturamento com
pagamentos, integração com convênios, envio de e-mail/WhatsApp e aplicativo móvel.

---

## 2. Requisitos e decisões

### 2.1 Requisitos do enunciado

| Requisito | Como foi atendido |
|---|---|
| Exatamente 3 VMs | VM01 MySQL, VM02 Nginx, VM03 Node |
| Ubuntu Server 26.04 | AMI Ubuntu Server 26.04 LTS nas três |
| Mesma VPC | VPC `10.0.0.0/16`, sub-rede `10.0.1.0/24` |
| Sem containers | Instalação nativa via `apt` e systemd |
| Nginx instalado diretamente | `apt install nginx`, configuração em `sites-available` |
| Aplicação em porta interna | Node em `10.0.1.30:3000` |
| HTTPS externo na TCP 8443 | `listen 8443 ssl` no Nginx |
| Domínio próprio + TLS válido | Let's Encrypt via DNS-01 |
| IPs privados no tráfego interno | Nginx → Node e Node → MySQL por `10.0.1.x` |
| SSH sem IP fixo | Security Group libera 22/TCP para `0.0.0.0/0` com chave |
| Banco na VM | MySQL 8.x na VM01, dados em `/var/lib/mysql` |
| Documentação do uso de IA | Seção 9 deste relatório |

### 2.2 Decisões técnicas

**Node.js + Express + EJS.** O enunciado pede Node.js; EJS permite renderizar no
servidor sem etapa de build, o que simplifica a implantação e a apresentação. Não
há React/Vue, bundler ou dependência de CDN.

**MySQL mantido.** O modelo original já estava em 3ª forma normal, com FKs e
`DECIMAL(10,2)`. A migração para outro banco não traria benefício e quebraria a
continuidade do projeto.

**Sessão em memória.** Para uma única instância e um trabalho acadêmico, o
`MemoryStore` do `express-session` é suficiente. A limitação (logout ao reiniciar)
está documentada; em produção real, o próximo passo é um store no MySQL ou Redis.

**Sem containers.** Requisito explícito. O isolamento é feito por VMs, Security
Groups e UFW, não por Docker.

**Porta 8443.** A aplicação não usa 443 nem 80. O Nginx escuta somente 8443 com
TLS; o certificado é emitido por DNS-01 para não precisar abrir a porta 80.

---

## 3. Arquitetura

```
Internet
   │  HTTPS 8443
   ▼
┌──────────────────────────────┐
│ VM02 — Nginx                 │  10.0.1.20
│ - termina TLS                │  IP público / Elastic IP
│ - proxy para 10.0.1.30:3000  │
└──────────────┬───────────────┘
               │ HTTP 3000 (privado)
               ▼
┌──────────────────────────────┐
│ VM03 — Node.js + Express     │  10.0.1.30
│ - EJS, sessão, CSRF          │  porta 3000 só para VM02
│ - regras de negócio          │
└──────────────┬───────────────┘
               │ MySQL 3306 (privado)
               ▼
┌──────────────────────────────┐
│ VM01 — MySQL 8.x             │  10.0.1.10
│ - clinica_odontologica       │  porta 3306 só para VM03
│ - 5 tabelas + FKs            │
└──────────────────────────────┘
```

### 3.1 Fluxo de uma requisição

1. O navegador resolve `clinica.seudominio.com` para o IP da VM02.
2. Abre TLS na 8443; o Nginx valida o certificado e encaminha a requisição para
   `http://10.0.1.30:3000`.
3. O Express carrega a sessão do cookie `clinica.sid`, valida CSRF nos POSTs,
   consulta o MySQL em `10.0.1.10:3306` e renderiza o EJS.
4. A resposta volta pelo Nginx, que adiciona cabeçalhos e entrega ao cliente.

### 3.2 Segmentação

- **SG-Web**: entrada 8443 de qualquer origem; SSH 22.
- **SG-App**: entrada 3000 apenas do SG-Web; SSH 22.
- **SG-DB**: entrada 3306 apenas do SG-App; SSH 22.
- UFW repete a regra dentro de cada VM (defesa em profundidade).
- MySQL com `bind-address = 10.0.1.10`; Node com `HOST=10.0.1.30`.

---

## 4. Modelo de dados

O banco `clinica_odontologica` tem cinco tabelas:

- `usuarios` — login, hash scrypt, nome, perfil, ativo.
- `pacientes` — nome, CPF único, nascimento, contato, endereço e hash opcional de
  acesso ao portal.
- `dentistas` — nome, CRO único, especialidade, ativo.
- `procedimentos` — nome, descrição, preço, duração.
- `consultas` — paciente + dentista + procedimento + data/hora + status.

Relacionamentos:

```
pacientes  1 ─── N consultas
dentistas  1 ─── N consultas
procedimentos 1 ─── N consultas
```

Todas as FKs usam `ON UPDATE CASCADE` e `ON DELETE RESTRICT`. O detalhamento está
em [`database/DER.md`](../database/DER.md).

### 4.1 Regras de negócio

- CPF validado por dígitos verificadores e único.
- CRO único.
- Preço em `DECIMAL(10,2)`.
- Conflito de agenda por dentista e por paciente, considerando a duração.
- Status restrito ao `ENUM`.
- Exclusão bloqueada quando há histórico.
- Dentista inativo não recebe novo agendamento.
- Acesso do paciente ao portal condicionado a `pacientes.senha`; toda consulta é
  filtrada pelo `paciente_id` da sessão.
- Agendamentos do site e do portal entram como `agendada`, com a origem registrada
  em `observacoes`.

---

## 5. Implementação

### 5.1 Back-end

- `src/server.js` monta o Express, a sessão, o CSRF, o Helmet, os arquivos
  estáticos e os routers; valida o MySQL antes de escutar.
- `src/db.js` cria o pool `mysql2/promise` com `utf8mb4`, `dateStrings` e fuso
  `-03:00`; oferece `query`, `queryOne`, `run`, `transaction` e `health`.
- `src/auth.js` implementa scrypt (`scrypt$salt$hash`), verificação em tempo
  constante, regeneração de sessão no login e middleware de perfil.
- `src/security.js` concentra CSRF, rate limit, Helmet/CSP, log de requisições e
  tratamento de erros.
- `src/agenda.js` detecta sobreposição com duas consultas SQL que comparam
  intervalos `[início, início + duração)`.
- `src/helpers.js` valida e formata CPF, telefone, e-mail, datas, moeda e
  paginação; é exposto aos templates via `app.locals`.

### 5.2 Rotas

| Arquivo | Responsabilidade |
|---|---|
| `routes/auth.js` | login, logout, perfil, troca de senha |
| `routes/painel.js` | KPIs, agenda do dia, gráficos |
| `routes/pacientes.js` | CRUD, busca, ficha, histórico |
| `routes/dentistas.js` | CRUD, ativação, agenda |
| `routes/procedimentos.js` | CRUD do catálogo |
| `routes/consultas.js` | agenda, criação/edição, conflito, status |
| `routes/usuarios.js` | contas e perfis (admin) |
| `routes/relatorios.js` | agregados e CSV |
| `routes/site.js` | site público, serviços, equipe e agendamento |
| `routes/portal.js` | login, painel, consultas, agendamento e perfil do paciente |
| `routes/api.js` | `/api/health` |

### 5.3 Front-end

O layout usa sidebar fixa, topbar com busca e menu de usuário, cards, tabelas
responsivas e formulários em seções. O CSS é dividido em:

- `base.css` — tokens de cor, tipografia, botões, badges, formulários.
- `layout.css` — shell, sidebar, topbar, cards, tabelas, toasts, diálogo.
- `dashboard.css` — hero, KPIs, agenda, donut, barras.
- `pages.css` — filtros, agenda, fichas, relatórios, perfil.
- `login.css` — tela de login e páginas de erro.
- `publico.css` — marca, botões e animações compartilhadas do site e portal.
- `site.css` — home, serviços, equipe e formulário público de agendamento.
- `portal.css` — login, painel, consultas e perfil do paciente.
- `responsive.css` — breakpoints, movimento reduzido e impressão.

O JavaScript (`public/js/app.js`) não tem dependências e implementa menu lateral,
menu do usuário, toasts, diálogo de confirmação, máscaras de CPF/telefone, mostrar
senha, contadores animados, resumo dinâmico do agendamento, filtros com envio
automático e impressão. O `public/js/site.js` complementa o site e o portal com
menus móveis, botão de mostrar senha e resumo do agendamento.

### 5.4 Funcionalidades de destaque

**Conflito de agenda.** Ao salvar uma consulta, o sistema calcula o intervalo do
novo procedimento e compara com todas as consultas não canceladas do mesmo
dentista e do mesmo paciente. A consulta conflitante é exibida com data, hora e
procedimento. Consultas canceladas liberam o horário.

**Relatórios.** Os indicadores são calculados no MySQL com `SUM`, `COUNT`,
`GROUP BY` e `DATE_FORMAT`; o CSV é gerado no servidor com BOM UTF-8 para abrir
corretamente no Excel.

**Dashboard.** KPIs, agenda, donut de status, barras de receita e listas de
próximos atendimentos/pacientes recentes, com contadores animados e gráficos em
SVG/CSS (sem biblioteca externa).

**Site público.** A home apresenta a clínica, procedimentos e equipe; `/servicos`
lista preços e durações; `/equipe` mostra os profissionais ativos; `/agendar`
permite solicitar um horário informando nome, CPF, nascimento e contato. O servidor
valida CPF, data, horário comercial e conflito antes de criar o paciente (se ainda
não existir) e a consulta.

**Portal do paciente.** O login usa CPF + senha scrypt. O painel mostra a próxima
consulta e o resumo do histórico; a listagem separa próximas e histórico; o detalhe
exibe procedimento, dentista, valor e observações; o paciente pode agendar e
cancelar consultas futuras. A recepção controla o acesso pela ficha do paciente.

---

## 6. Segurança

| Controle | Implementação |
|---|---|
| Senhas | scrypt com salt aleatório de 16 bytes; hash de 64 bytes |
| Sessão | cookie `httpOnly`, `sameSite=lax`, `secure` em produção, 8 h |
| CSRF | token de 32 bytes por sessão em todo POST |
| Rate limit | 8 tentativas de login por IP a cada 15 min (equipe e paciente) e 6 agendamentos públicos por hora |
| Sessões | `usuarioId` para a equipe e `pacienteId` para o paciente, com verificação de propriedade |
| Cabeçalhos | Helmet: CSP, `frame-ancestors 'none'`, `nosniff`, HSTS |
| SQL injection | queries parametrizadas em todas as rotas |
| XSS | EJS escapa por padrão (`<%= %>`) |
| Autorização | middleware por perfil no servidor |
| Força bruta | rate limit + mensagens genéricas de login |
| Exposição | somente Nginx na 8443; app e banco em portas internas |
| TLS | Let's Encrypt, TLS 1.2/1.3, sessões TLS |
| Logs | requisição, IP, `X-Forwarded-For`, protocolo e duração |

O formulário de login não revela se o usuário existe. A sessão é regenerada após
autenticar (proteção contra fixation). O logout destrói a sessão e limpa o cookie.

---

## 7. Implantação

O roteiro completo está em [`docs/IMPLANTACAO-AWS.md`](IMPLANTACAO-AWS.md).
Resumo:

1. VPC `10.0.0.0/16`, sub-rede `10.0.1.0/24`, Internet Gateway e rota padrão.
2. Security Groups SG-Web, SG-App e SG-DB com referência entre grupos.
3. Três VMs Ubuntu Server 26.04 LTS na mesma AZ.
4. VM01: MySQL, `bind-address 10.0.1.10`, schema, usuário e seed.
5. VM03: Node 24 LTS, usuário `clinica`, `.env`, `npm ci --omit=dev`, systemd.
6. VM02: Nginx, certificado DNS-01, proxy 8443, UFW.
7. DNS: registro A do subdomínio para o Elastic IP da VM02.
8. Validação: `curl`, `openssl s_client`, login e testes de isolamento.

Arquivos de apoio: [`deploy/nginx-clinica.conf`](../deploy/nginx-clinica.conf) e
[`deploy/clinica.service`](../deploy/clinica.service).

---

## 8. Testes e resultados

### 8.1 Teste automatizado

O script `scripts/smoke.mjs` sobe sessões HTTP reais e executa 59 verificações:

- disponibilidade do login e presença de CSRF;
- bloqueio de POST sem CSRF (403);
- senha incorreta (401);
- login válido e redirecionamento para `/painel`;
- renderização do painel, KPIs e agenda;
- 200 nas páginas de pacientes, dentistas, procedimentos, consultas, usuários,
  relatórios e perfil;
- `/api/health` com banco ok;
- exportação CSV com `Content-Type` correto;
- página 404 personalizada;
- CPF inválido recusado (422);
- cadastro, ficha, liberação/remoção do acesso ao portal e exclusão de paciente;
- conflito de agenda bloqueado (422);
- site público: home, serviços, equipe, formulário e login do portal;
- agendamento público com criação de paciente/consulta e bloqueio de horário
  repetido;
- portal: senha incorreta, login, painel, listagem, bloqueio de consulta de outro
  paciente, perfil, agendamento, detalhe, cancelamento e logout;
- financeiro recebe 403 em `/usuarios` e `/consultas/nova`, mas acessa
  `/consultas`;
- logout e proteção do painel após sair.

O teste remove os pacientes e consultas que cria. Resultado da execução local:
**59/59 verificações passaram**.

### 8.2 Testes manuais no navegador

- Login em tela dividida, com animações e credenciais de demonstração.
- Painel em 1056 px e em largura de desktop, com sidebar e sem sidebar.
- Listagens, filtros, paginação e estados vazios.
- Formulários com máscara de CPF (`12345678909` → `123.456.789-09`).
- Resumo do agendamento: procedimento de 90 min às 15:00 → término 16:30 e
  valor R$ 650,00.
- Páginas 403 e 404 personalizadas.
- Toasts, diálogo de confirmação, menu do usuário e menu lateral.
- Console do navegador sem erros de JavaScript.
- Tabela de pacientes em 1056 px sem quebra de CPF/telefone e sem corte de colunas.
- Site público em home, serviços, equipe e agendamento, com menus móveis e sem
  erros no console.
- Portal do paciente em login, painel, lista, detalhe, agendamento e perfil.
- Auditoria Lighthouse no painel: **acessibilidade 100**, **boas práticas 100** e
  **SEO 100**. As páginas do site público e do portal do paciente também foram
  auditadas e ficaram em **100** nas três categorias.

### 8.3 Testes negativos de infraestrutura (a executar na AWS)

- `curl` externo na 3000 da VM03 deve falhar.
- `mysql` da VM02 para a VM01 deve falhar.
- `curl` externo na 8443 deve retornar 200.
- `openssl s_client` deve mostrar o certificado Let's Encrypt válido.

---

## 9. Uso de inteligência artificial

### 9.1 Ferramentas

- **OpenCode** como ambiente de agente de código.
- Modelo **DeepSeek V4.1 Flash Free** para geração e revisão.
- Navegador automatizado para inspeção visual das telas.
- MySQL CLI, Node.js e PowerShell para execução e testes.

### 9.2 Como a IA foi usada

A IA foi utilizada como **assistente de implementação e documentação**, não como
substituta da validação. As principais contribuições foram:

1. Reestruturação do projeto Flask original para Node.js + Express + EJS.
2. Escrita do design system (CSS), dos templates EJS e do JavaScript de interação.
3. Geração dos scripts SQL de schema, usuário e seed, preservando o modelo de cinco
   tabelas.
4. Implementação de validações (CPF, telefone, datas), conflito de agenda,
   relatórios e exportação CSV.
5. Configuração de segurança (scrypt, CSRF, Helmet, rate limit, perfis).
6. Criação do site público e do portal do paciente, com autenticação por CPF,
   agendamento e cancelamento.
7. Criação do teste de fumaça e execução local.
8. Redação do README, do roteiro de implantação e deste relatório.

### 9.3 O que foi verificado manualmente

- Leitura do PDF de requisitos e conferência item a item.
- Preservação do schema e das regras do projeto original.
- Execução real do servidor e do MySQL local.
- Execução do teste de fumaça (59 verificações).
- Inspeção visual das telas no navegador, incluindo site público, portal do
  paciente, responsividade e console.
- Ajustes de layout encontrados na inspeção (truncamento da topbar, semântica da
  última consulta, acessibilidade de botões ícone).
- Revisão das credenciais e das instruções de implantação.

### 9.4 Limitações e responsabilidade

- A IA pode gerar código plausível, mas incorreto; todo código foi executado e
  testado antes de ser aceito.
- Nenhum dado real de paciente foi usado; o seed é fictício.
- A implantação na AWS não foi executada pela IA: depende de conta, domínio,
  chaves SSH e DNS do aluno.
- O texto deste relatório deve ser revisado e adaptado pelo aluno, conforme as
  regras de integridade acadêmica da instituição.
- O uso de IA está declarado exatamente para atender ao requisito de documentação.

### 9.5 Exemplos de comandos/prompts usados

- “Reescreva o projeto Flask da clínica em Node.js + MySQL, mantendo as 5 tabelas
  e as regras de negócio.”
- “Crie um design system teal/coral, responsivo, com animações discretas e sem
  bibliotecas externas.”
- “Implemente detecção de conflito de agenda considerando a duração dos
  procedimentos.”
- “Escreva um teste de fumaça que valide login, CSRF, permissões e conflito.”
- “Documente a implantação em 3 VMs AWS com Nginx na 8443 e TLS via DNS-01.”

---

## 10. Dificuldades e aprendizados

- **Codificação no Windows.** O PowerShell corrompia acentos ao redirecionar SQL;
  a solução foi usar `cmd` com `--default-character-set=utf8mb4` e arquivos UTF-8
  sem BOM.
- **Fuso horário.** O banco e o Node precisam concordar em `-03:00` para que
  “hoje” e os relatórios não desloquem consultas.
- **Conflito de agenda.** Comparar apenas horários iguais não basta; é preciso
  comparar intervalos com a duração de cada procedimento.
- **TLS sem porta 80.** O desafio DNS-01 resolve a emissão sem expor HTTP.
- **Responsividade da topbar.** Entre 1025 e 1200 px a sidebar ainda aparece e a
  topbar ficava sem espaço; os breakpoints foram ajustados.
- **Sessão em memória.** Reiniciar o serviço derruba as sessões; é uma limitação
  aceitável para o escopo, mas deve ser evoluída em produção.

---

## 11. Conclusão

O projeto entrega uma aplicação completa de gestão odontológica em Node.js e MySQL,
com interface moderna, regras de negócio preservadas e implantação compatível com
os requisitos de Redes II. O site público amplia o alcance da clínica e o portal dá
autonomia ao paciente para consultar o histórico e gerenciar horários. A separação
em três VMs, o uso de IPs privados, o proxy reverso com TLS na 8443 e a restrição de
portas por Security Groups demonstram, na prática, os conceitos de segmentação, NAT
de aplicação e segurança de perímetro.

Como evolução, destacam-se: store de sessões no MySQL, backups automatizados com
teste de restauração, monitoramento com `uptime`/Grafana, testes de carga e um
prontuário clínico mais completo.

---

## Referências

- Documentação do Node.js — <https://nodejs.org/docs>
- Express — <https://expressjs.com>
- MySQL 8.0 Reference Manual — <https://dev.mysql.com/doc>
- Nginx — <https://nginx.org/en/docs>
- Let's Encrypt / Certbot — <https://certbot.eff.org>
- OWASP Cheat Sheet Series — <https://cheatsheetseries.owasp.org>
- AWS VPC e Security Groups — <https://docs.aws.amazon.com/vpc>
- MDN Web Docs (HTML, CSS, acessibilidade) — <https://developer.mozilla.org>
