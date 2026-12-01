# https://clinica-mais-sorriso.duckdns.org/

# Clínica Mais Sorriso

Sistema de gestão para clínica odontológica desenvolvido para o projeto final de
**Redes II**. Aplicação **Node.js + MySQL**, interface server-rendered com EJS,
pensada para a rotina de recepção, dentistas e financeiro — com **site público**
e **portal do paciente** integrados.

> Projeto acadêmico. Os dados de demonstração são fictícios.
>
> Repositório: <https://github.com/DevMarinhou/clinica-mais-sorriso>

## Requisitos do trabalho × evidências

| Requisito | Como foi atendido | Onde comprovar |
|---|---|---|
| 3 VMs Ubuntu Server 26.04 | VM-01 MySQL, VM-02 Node.js, VM-03 Nginx | [`AMBIENTE-REAL.md`](docs/AMBIENTE-REAL.md) §1 |
| Mesma VPC | sub-redes distintas da mesma VPC, comunicação só por IP privado | §1 |
| Sem containers | instalação nativa via `apt` e `systemd` | [`ROTEIRO-PRINTS.md`](docs/ROTEIRO-PRINTS.md) item 21 |
| Nginx instalado diretamente | pacote do Ubuntu, config em `sites-available` | [`deploy/nginx-clinica-duckdns.conf`](deploy/nginx-clinica-duckdns.conf) |
| Aplicação em porta interna | `10.0.141.241:3000`, acessível apenas pela proxy | [`AMBIENTE-REAL.md`](docs/AMBIENTE-REAL.md) §4 |
| HTTPS externo na TCP **8443** | `listen 8443 ssl`, sem porta 80 | §5 |
| Domínio próprio + TLS válido | `clinica-mais-sorriso.duckdns.org` com Let's Encrypt (DNS-01) | §2 |
| Tráfego interno por IPs privados | Security Groups por IP de origem + UFW | §6 |
| SSH sem IP fixo | porta 22 aberta a `0.0.0.0/0`, autenticação por chave | §6 |
| Documentação do uso de IA | registro de prompts, decisões e revisão | [`RELATORIO.md`](docs/RELATORIO.md) |

## Stack

| Camada | Tecnologia |
|---|---|
| Runtime | Node.js 20+ (testado com 24 LTS) |
| Servidor HTTP | Express 4 |
| Views | EJS (server-side) |
| Banco | MySQL 8.x (`mysql2/promise`) |
| Sessão | `express-session` (cookie `clinica.sid`) |
| Segurança | scrypt, CSRF, Helmet, rate limit, perfis de acesso |
| Front-end | HTML, CSS e JavaScript puro (sem build) |
| Proxy | Nginx com TLS na porta **8443** |

## Funcionalidades

- **Painel** com KPIs (pacientes, consultas do dia, confirmações pendentes,
  faturamento do mês), agenda do dia, próximos agendamentos, distribuição por
  status, receita dos últimos 6 meses e pacientes recentes.
- **Pacientes** com busca por nome/CPF/telefone/e-mail, validação de CPF nos
  dígitos verificadores, máscaras, ficha com histórico e próximo atendimento.
- **Dentistas** com CRO único, especialidade, ativação/desativação e agenda.
- **Procedimentos** com preço em `DECIMAL(10,2)`, duração e descrição.
- **Consultas** com filtros por visão (hoje, próximas, todas, concluídas,
  canceladas), dentista e data; criação/edição com **detecção de conflito** para
  dentista e paciente considerando a duração dos procedimentos; mudança rápida de
  status.
- **Relatórios** por período, receita por procedimento e por dentista, status,
  ticket médio e **exportação CSV**.
- **Site público** com apresentação da clínica, serviços e valores, equipe,
  contato e **solicitação de agendamento online** (paciente novo ou já cadastrado,
  com validação de CPF e checagem de conflito de horário).
- **Portal do paciente** com login por CPF e senha, próximas consultas, histórico,
  detalhes do atendimento, **novo agendamento**, **cancelamento** e atualização
  dos dados de contato/senha. A recepção libera, redefine ou remove o acesso.
- **Usuários** (somente admin) com perfis `admin`, `recepcao`, `dentista` e
  `financeiro`, ativação/desativação e troca de senha no próprio perfil.
- **UX**: layout responsivo, sidebar, animações discretas, contadores, toasts,
  diálogo de confirmação, máscaras, resumo dinâmico do agendamento, respeito a
  `prefers-reduced-motion`, navegação por teclado e versão para impressão.
- **Operação**: `/api/health` com status do banco, logs de requisição para o
  `journalctl`, encerramento gracioso e verificação do MySQL na inicialização.

## Contas de demonstração

Todos os usuários do seed usam a senha **`senha123`**.

> O bloco de credenciais na tela de login aparece quando
> `SHOW_DEMO_CREDENTIALS=true` (padrão em desenvolvimento). Em produção, deixe
> `false` e use `true` apenas durante a apresentação.

| Login | Perfil | Acesso |
|---|---|---|
| `admin` | Administrador | tudo |
| `marina.recep` | Recepção | pacientes, agenda, relatórios |
| `carlos.recep` | Recepção | pacientes, agenda, relatórios |
| `dra.ana` | Dentista | painel, agenda, fichas, relatórios |
| `financeiro` | Financeiro | painel, procedimentos, relatórios |

### Pacientes de demonstração

Os seis pacientes do seed têm acesso ao portal com a senha **`paciente123`**.
Para entrar, use o CPF e a senha em **`/portal/login`**.

| Paciente | CPF |
|---|---|
| Maria Silva | `123.456.789-09` |
| João Oliveira | `987.654.321-00` |
| Ana Costa | `456.789.012-49` |
| Pedro Santos | `234.567.890-92` |
| Carla Rodrigues | `770.123.456-08` |
| Lucas Ferreira | `102.030.405-70` |

## Estrutura do projeto

```
clinica-mais-sorriso/
├─ src/
│  ├─ routes/            # auth, painel, pacientes, dentistas, procedimentos,
│  │                     # consultas, usuarios, relatorios, api,
│  │                     # site (público) e portal (paciente)
│  ├─ agenda.js          # detecção de conflito de horários
│  ├─ auth.js            # scrypt, sessão, permissões de equipe e paciente
│  ├─ config.js          # variáveis de ambiente
│  ├─ db.js              # pool MySQL e helpers
│  ├─ helpers.js         # validações, máscaras, formatação, paginação
│  ├─ security.js        # CSRF, rate limit, Helmet, logs, erros
│  └─ server.js          # bootstrap do Express
├─ views/                # EJS (partials, auth, painel, cadastros, erros,
│  │                     # site e portal)
├─ public/
│  ├─ css/               # design system, layout, dashboard, páginas, login,
│  │                     # responsivo, site público e portal
│  ├─ js/app.js          # menu, toasts, máscaras, contadores, resumo, diálogo
│  ├─ js/site.js         # menus do site, senha visível, resumo do agendamento
│  └─ img/favicon.svg
├─ database/
│  ├─ 00_usuario.sql     # usuário da aplicação
│  ├─ 01_schema.sql      # banco + 5 tabelas + FKs + índices
│  ├─ 02_seed.sql        # dados de demonstração (datas relativas a hoje)
│  ├─ 03_portal.sql      # migração idempotente: coluna pacientes.senha
│  └─ DER.md             # modelo entidade-relacionamento
├─ deploy/
│  ├─ nginx-clinica.conf        # proxy HTTPS 8443 (genérico)
│  ├─ nginx-clinica-duckdns.conf # configuração real implantada
│  └─ clinica.service           # serviço systemd
├─ docs/
│  ├─ PASSO-A-PASSO-VM.md # runbook copiável, na ordem de execução
│  ├─ IMPLANTACAO-AWS.md  # arquitetura e decisões das 3 VMs
│  ├─ AMBIENTE-REAL.md    # ambiente implantado (IPs, domínio, comandos)
│  ├─ ROTEIRO-PRINTS.md   # checklist de evidências da entrega
│  ├─ RELATORIO.md        # relatório do projeto e uso de IA
│  └─ CHECKLIST-APRESENTACAO.md
├─ scripts/smoke.mjs     # teste de fumaça (59 verificações)
├─ .env.example
└─ package.json
```

## Rodando localmente

### Pré-requisitos

- Node.js 20 ou superior
- MySQL 8.x em execução
- Git (opcional)

### 1. Banco de dados

No terminal (cmd, Git Bash ou terminal do Linux), dentro do projeto:

```bash
mysql --default-character-set=utf8mb4 -u root -p < database/01_schema.sql
mysql --default-character-set=utf8mb4 -u root -p < database/00_usuario.sql
mysql --default-character-set=utf8mb4 -u root -p < database/02_seed.sql
```

> No **PowerShell**, a redireção `<` não funciona e pode corromper acentos. Use
> `cmd /c "mysql --default-character-set=utf8mb4 -u root -p < database\01_schema.sql"`
> ou execute os scripts pelo MySQL Workbench, na ordem 01 → 00 → 02.

Isso cria o banco `clinica_odontologica`, o usuário `clinica_app` e os dados de
demonstração. O script `00_usuario.sql` cria o usuário para `10.0.1.%`,
`localhost` e `127.0.0.1` — troque a senha antes de publicar.

Se o banco já existia antes do portal do paciente, aplique a migração
idempotente que adiciona a coluna de senha:

```bash
mysql --default-character-set=utf8mb4 -u root -p clinica_odontologica < database/03_portal.sql
```

### 2. Dependências e configuração

```bash
npm install
```

Copie `.env.example` para `.env` e ajuste para o ambiente local:

```ini
NODE_ENV=development
HOST=127.0.0.1
PORT=3000

APP_NAME=Clínica Mais Sorriso
APP_URL=http://localhost:3000
SHOW_DEMO_CREDENTIALS=true

SESSION_SECRET=uma-chave-aleatoria-com-pelo-menos-32-caracteres
COOKIE_SECURE=false
TRUST_PROXY=false

DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=clinica_app
DB_PASSWORD=ClinicaSorriso@2026
DB_NAME=clinica_odontologica
DB_CONNECTION_LIMIT=10

TZ=America/Araguaina
```

> No Windows com PowerShell, use `npm.cmd install` e `npm.cmd start` caso a
> política de execução bloqueie o `npm.ps1`.

### 3. Subir a aplicação

```bash
npm start
```

Acesse **http://localhost:3000** e entre com `admin` / `senha123`.

Modo desenvolvimento com reload:

```bash
npm run dev
```

### 4. Teste de fumaça

Com o servidor rodando em outro terminal:

```bash
npm run smoke
```

O script valida login, CSRF, permissões por perfil, páginas principais, health
check, CSV, validação de CPF, cadastro/exclusão de paciente, conflito de agenda,
site público, agendamento pelo site, login e agendamento pelo portal, acesso a
consulta de outro paciente, cancelamento e logout. São **59 verificações**.

Variáveis opcionais:

```bash
SMOKE_URL=http://localhost:3000 SMOKE_USUARIO=admin SMOKE_SENHA=senha123 npm run smoke
```

## Rotas principais

| Rota | Método | Quem acessa |
|---|---|---|
| `/`, `/servicos`, `/equipe` | GET | público |
| `/agendar`, `/agendar/confirmado` | GET/POST | público |
| `/portal/login`, `/portal/logout` | GET/POST | público / paciente |
| `/portal`, `/portal/consultas`, `/portal/consultas/:id` | GET | paciente |
| `/portal/consultas/:id/cancelar` | POST | paciente |
| `/portal/agendar`, `/portal/perfil` | GET/POST | paciente |
| `/login`, `/logout` | GET/POST | público / sessão da equipe |
| `/painel` | GET | todos autenticados |
| `/perfil` | GET/POST | todos autenticados |
| `/pacientes` | GET | todos autenticados |
| `/pacientes/novo`, `/:id/editar`, `/:id/excluir` | GET/POST | admin, recepção |
| `/dentistas` | GET | todos autenticados |
| `/dentistas/novo`, `/:id/editar`, `/:id/excluir` | GET/POST | admin |
| `/procedimentos` | GET | todos autenticados |
| `/procedimentos/novo`, `/:id/editar`, `/:id/excluir` | GET/POST | admin, financeiro |
| `/consultas` | GET | todos autenticados |
| `/consultas/nova`, `/:id/editar`, `/:id/status`, `/:id/excluir` | GET/POST | admin, recepção |
| `/relatorios` | GET | todos autenticados |
| `/relatorios/exportar.csv` | GET | todos autenticados |
| `/usuarios` e edição | GET/POST | admin |
| `/api/health` | GET | público (status técnico) |

## Segurança implementada

- Senhas com **scrypt** (`scrypt$salt$hash`), salt aleatório por usuário.
- **CSRF** em todos os formulários POST, com token por sessão.
- **Rate limit** no login da equipe (8 tentativas / 15 min por IP) e no login do
  paciente (8 tentativas / 15 min por IP), além de limite de solicitações de
  agendamento público.
- Sessões separadas: `req.session.usuarioId` para a equipe e
  `req.session.pacienteId` para o paciente, com verificação de propriedade em
  toda consulta do portal.
- **Helmet** com CSP, `frame-ancestors 'none'`, `nosniff` e HSTS em produção.
- Sessão `httpOnly`, `sameSite=lax`, `secure` em produção, expiração de 8 h.
- **Perfis de acesso** verificados no servidor, não apenas no menu.
- Consultas SQL **parametrizadas** (`?`) em todas as rotas.
- Validação e normalização de CPF, telefone, e-mail, datas e valores.
- FKs com `ON DELETE RESTRICT` preservam o histórico.
- Logs de requisição com IP, `X-Forwarded-For`, protocolo, status e duração.
- `Cache-Control: no-store` nas páginas autenticadas.

## Deploy

O roteiro operacional, com os comandos na ordem de execução, está em
[`docs/PASSO-A-PASSO-VM.md`](docs/PASSO-A-PASSO-VM.md). A arquitetura e as
decisões das três VMs AWS estão em
[`docs/IMPLANTACAO-AWS.md`](docs/IMPLANTACAO-AWS.md):

- VM01 MySQL em `10.0.1.10`, acessível apenas pela VM03.
- VM02 Nginx em `10.0.1.20`, HTTPS **8443** com certificado Let's Encrypt.
- VM03 Node em `10.0.1.30`, porta **3000** acessível apenas pela VM02.
- Security Groups por referência, UFW, systemd, backup e checklist de segurança.

O ambiente **efetivamente implantado** está documentado em
[`docs/AMBIENTE-REAL.md`](docs/AMBIENTE-REAL.md) — IPs reais, domínio DuckDNS,
certificado via `acme.sh` (DNS-01), caminhos e comandos de operação:

- VM-01 MySQL `10.0.129.111` — banco `clinica_odontologica`, usuário `app_user`.
- VM-02 Node `10.0.141.241:3000` — serviço `clinica` em `/opt/clinica-sorriso`.
- VM-03 Nginx `10.0.4.219` (público `<IP_PUBLICO_VM03>`) — HTTPS **8443** em
  `https://clinica-mais-sorriso.duckdns.org:8443`.

Arquivos prontos:

- [`deploy/nginx-clinica.conf`](deploy/nginx-clinica.conf) — modelo genérico.
- [`deploy/nginx-clinica-duckdns.conf`](deploy/nginx-clinica-duckdns.conf) —
  configuração real em produção.
- [`deploy/clinica.service`](deploy/clinica.service)

## Documentação

- [`docs/RELATORIO.md`](docs/RELATORIO.md) — relatório técnico e uso de IA.
- [`docs/PASSO-A-PASSO-VM.md`](docs/PASSO-A-PASSO-VM.md) — runbook de
  implantação, do Windows até o HTTPS na 8443.
- [`docs/IMPLANTACAO-AWS.md`](docs/IMPLANTACAO-AWS.md) — arquitetura e
  justificativas.
- [`docs/AMBIENTE-REAL.md`](docs/AMBIENTE-REAL.md) — ambiente implantado, com
  IPs, domínio, certificado e rotina de operação.
- [`docs/ROTEIRO-PRINTS.md`](docs/ROTEIRO-PRINTS.md) — checklist de capturas de
  tela que comprovam cada requisito.
- [`docs/CHECKLIST-APRESENTACAO.md`](docs/CHECKLIST-APRESENTACAO.md) — roteiro
  de demonstração e perguntas prováveis.
- [`database/DER.md`](database/DER.md) — modelo de dados.

## Contexto acadêmico

Projeto desenvolvido para a disciplina **Redes II**, com base no projeto
Clínica Odontológica. Requisitos atendidos: três VMs Ubuntu Server 26.04 na mesma
VPC, sem containers, Nginx instalado diretamente, aplicação em porta interna,
HTTPS externo na TCP **8443**, domínio próprio com TLS válido, tráfego interno por
IPs privados e SSH sem dependência de IP fixo.
