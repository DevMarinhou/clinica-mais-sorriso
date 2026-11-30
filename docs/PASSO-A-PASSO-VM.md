# Passo a passo — colocar a Clínica Mais Sorriso nas VMs

Este é o roteiro **operacional**, na ordem em que você deve executar. A explicação
conceitual está em [`IMPLANTACAO-AWS.md`](IMPLANTACAO-AWS.md); aqui o foco é
copiar, colar e conferir.

> **Ambiente já implantado:** os IPs, o domínio e o certificado reais estão em
> [`AMBIENTE-REAL.md`](AMBIENTE-REAL.md). Na prática, a entrega usou IPs
> diferentes dos placeholders abaixo, `acme.sh` (DNS-01) em vez de `certbot` e
> DuckDNS em vez de domínio próprio. Use este runbook como referência de
> sequência e o `AMBIENTE-REAL.md` como fonte dos valores.

**Arquitetura da entrega:**

| VM | Papel | IP privado | Porta exposta |
|---|---|---|---|
| VM01 | MySQL | `10.0.1.10` | 3306 apenas para a VM03 |
| VM02 | Nginx + TLS | `10.0.1.20` | **8443** para a internet |
| VM03 | Node.js + Express | `10.0.1.30` | 3000 apenas para a VM02 |

> **Substitua os placeholders** em todos os comandos:
>
> - `SEU_DOMINIO` → `clinica.seudominio.com`
> - `IP_PUBLICO_VM01`, `IP_PUBLICO_VM02`, `IP_PUBLICO_VM03`
> - `CAMINHO_DA_CHAVE.pem` → caminho da sua chave SSH no Windows
> - `SENHA_FORTE_DB` → senha do usuário `clinica_app`
> - `SEU_EMAIL` → e-mail para o Let's Encrypt

---

## 0. Antes de começar

Você precisa ter:

- [ ] 3 instâncias **Ubuntu Server 26.04 LTS** na mesma VPC e sub-rede.
- [ ] Security Groups criados (seção 1).
- [ ] Chave SSH `.pem` no computador.
- [ ] Domínio com acesso ao DNS (Cloudflare, Registro.br etc.).
- [ ] Projeto em `C:\Users\Dev Marinho\clinica-odontologica-node`.
- [ ] Terminal **PowerShell** aberto na pasta do projeto.

Teste o SSH (repita para os três IPs públicos):

```powershell
ssh -i "C:\caminho\CAMINHO_DA_CHAVE.pem" ubuntu@IP_PUBLICO_VM03
```

Se aparecer `Permission denied`, confira o usuário (`ubuntu`), o caminho da chave
e se a porta 22 está liberada no Security Group.

---

## 1. Rede e Security Groups (Console AWS)

### 1.1 VPC e sub-rede

Use uma VPC `10.0.0.0/16` com sub-rede `10.0.1.0/24`, Internet Gateway e rota
`0.0.0.0/0` para o IGW. As três VMs devem ficar na **mesma sub-rede e na mesma
zona de disponibilidade** para o tráfego privado funcionar sem custo entre AZs.

### 1.2 Security Groups

Crie três grupos e use **referência de Security Group** nas regras internas.

**SG-Web** (associar à VM02)

| Direção | Porta | Origem/Destino |
|---|---|---|
| Entrada | 8443 | `0.0.0.0/0` |
| Entrada | 22 | `0.0.0.0/0` |
| Saída | all | `0.0.0.0/0` |

**SG-App** (associar à VM03)

| Direção | Porta | Origem/Destino |
|---|---|---|
| Entrada | 3000 | **SG-Web** |
| Entrada | 22 | `0.0.0.0/0` |
| Saída | all | `0.0.0.0/0` |

**SG-DB** (associar à VM01)

| Direção | Porta | Origem/Destino |
|---|---|---|
| Entrada | 3306 | **SG-App** |
| Entrada | 22 | `0.0.0.0/0` |
| Saída | all | `0.0.0.0/0` |

> A porta 3000 **não** deve ter origem `0.0.0.0/0`. A 3306 também não.

### 1.3 Elastic IP e DNS

1. Aloque um **Elastic IP** e associe à **VM02**.
2. No painel do domínio, crie:

| Tipo | Nome | Valor | TTL |
|---|---|---|---|
| A | `clinica` | IP do Elastic IP da VM02 | 300 |

3. Confira a propagação no seu computador:

```powershell
nslookup SEU_DOMINIO
```

O IP retornado deve ser o da VM02. Faça isso **antes** do Certbot.

---

## 2. Preparar e enviar o projeto (Windows)

### 2.1 Gerar o pacote sem `node_modules` e sem `.env`

No PowerShell, dentro de `C:\Users\Dev Marinho\clinica-odontologica-node`:

```powershell
tar -czf clinica-sorriso.tar.gz --exclude=node_modules --exclude=.env --exclude=.git .
```

> O `tar` já vem no Windows 10/11. O arquivo deve ter alguns MB, não centenas.

### 2.2 Enviar o projeto para a VM03

```powershell
scp -i "C:\caminho\CAMINHO_DA_CHAVE.pem" clinica-sorriso.tar.gz ubuntu@IP_PUBLICO_VM03:/tmp/
```

### 2.3 Enviar os SQLs para a VM01

```powershell
scp -i "C:\caminho\CAMINHO_DA_CHAVE.pem" `
  database\01_schema.sql database\00_usuario.sql database\02_seed.sql `
  database\03_portal.sql ubuntu@IP_PUBLICO_VM01:/tmp/
```

### 2.4 Enviar a configuração do Nginx para a VM02

```powershell
scp -i "C:\caminho\CAMINHO_DA_CHAVE.pem" deploy\nginx-clinica.conf ubuntu@IP_PUBLICO_VM02:/tmp/
```

---

## 3. VM01 — MySQL

Entre na VM01:

```powershell
ssh -i "C:\caminho\CAMINHO_DA_CHAVE.pem" ubuntu@IP_PUBLICO_VM01
```

### 3.1 Preparação básica

```bash
sudo hostnamectl set-hostname vm01-mysql
sudo timedatectl set-timezone America/Araguaina
sudo apt update && sudo apt upgrade -y
sudo apt install -y curl ufw fail2ban htop unzip ca-certificates
```

### 3.2 Instalar e proteger o MySQL

```bash
sudo apt install -y mysql-server
sudo systemctl enable --now mysql
sudo mysql_secure_installation
```

No assistente:

1. **não troque a senha do root** (responda `n`): no Ubuntu o root já usa
   `auth_socket`, então `sudo mysql` entra sem senha;
2. remova usuários anônimos;
3. bloqueie login remoto do root;
4. remova o banco de teste;
5. recarregue os privilégios.

> Se você preferir definir uma senha para o root, use `sudo mysql -p` em todos
> os comandos deste guia e `mysqldump -u root -p` no backup.

### 3.3 Fazer o MySQL escutar só no IP privado

```bash
sudo nano /etc/mysql/mysql.conf.d/mysqld.cnf
```

Deixe assim (o IP é o da VM01):

```ini
[mysqld]
bind-address            = 10.0.1.10
mysqlx-bind-address     = 127.0.0.1
character-set-server    = utf8mb4
collation-server        = utf8mb4_general_ci
default-time-zone       = '-03:00'
```

```bash
sudo systemctl restart mysql
sudo ss -tlnp | grep 3306
```

O resultado deve mostrar `10.0.1.10:3306`, e **não** `0.0.0.0:3306`.

### 3.4 Firewall

```bash
sudo ufw allow 22/tcp
sudo ufw allow from 10.0.1.30 to any port 3306 proto tcp
sudo ufw enable
sudo ufw status verbose
```

> Libere o SSH **antes** do `ufw enable`.

### 3.5 Criar banco, usuário e dados

Antes de importar, troque a senha de exemplo no arquivo:

```bash
nano /tmp/00_usuario.sql
# troque ClinicaSorriso@2026 por SENHA_FORTE_DB
```

Importe na ordem:

```bash
sudo mysql < /tmp/01_schema.sql
sudo mysql < /tmp/00_usuario.sql
sudo mysql < /tmp/02_seed.sql
```

> Em um banco criado antes do portal do paciente, rode também
> `sudo mysql clinica_odontologica < /tmp/03_portal.sql`. O script é idempotente
> e adiciona a coluna `pacientes.senha`. Em instalação nova, o `01_schema.sql` já
> inclui a coluna e o `02_seed.sql` já define a senha `paciente123` dos pacientes
> de demonstração.

Confira:

```bash
sudo mysql -e "USE clinica_odontologica; SHOW TABLES;"
sudo mysql -e "SELECT COUNT(*) AS consultas FROM clinica_odontologica.consultas;"
sudo mysql -e "SELECT user, host FROM mysql.user WHERE user = 'clinica_app';"
```

Esperado: **5 tabelas**, **16 consultas** e o usuário `clinica_app` para
`10.0.1.%`, `localhost` e `127.0.0.1`.

> `01_schema.sql` recria o banco do zero (`DROP DATABASE`). Nunca rode esse
> arquivo em produção depois que houver dados reais.

---

## 4. VM03 — Aplicação Node.js

Entre na VM03:

```powershell
ssh -i "C:\caminho\CAMINHO_DA_CHAVE.pem" ubuntu@IP_PUBLICO_VM03
```

### 4.1 Preparação básica

```bash
sudo hostnamectl set-hostname vm03-node
sudo timedatectl set-timezone America/Araguaina
sudo apt update && sudo apt upgrade -y
sudo apt install -y curl ufw fail2ban htop unzip ca-certificates
```

### 4.2 Instalar Node.js 24 LTS

```bash
curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash -
sudo apt install -y nodejs
node -v    # v24.x
npm -v
```

### 4.3 Criar usuário e copiar o projeto

```bash
sudo useradd --system --user-group --create-home \
  --home-dir /opt/clinica-sorriso \
  --shell /usr/sbin/nologin clinica

mkdir -p /tmp/clinica-sorriso
tar -xzf /tmp/clinica-sorriso.tar.gz -C /tmp/clinica-sorriso

sudo mkdir -p /opt/clinica-sorriso
sudo cp -r /tmp/clinica-sorriso/. /opt/clinica-sorriso/
sudo chown -R clinica:clinica /opt/clinica-sorriso

sudo -u clinica bash -c 'cd /opt/clinica-sorriso && npm ci --omit=dev'
```

### 4.4 Criar o `.env` de produção

Gere uma chave de sessão:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Copie o valor e edite:

```bash
sudo nano /opt/clinica-sorriso/.env
```

Conteúdo (ajuste domínio, senha e IPs):

```ini
NODE_ENV=production
HOST=10.0.1.30
PORT=3000

APP_NAME=Clínica Mais Sorriso
APP_URL=https://SEU_DOMINIO:8443
SHOW_DEMO_CREDENTIALS=false

SESSION_SECRET=COLE_A_CHAVE_GERADA_ACIMA
COOKIE_SECURE=true
TRUST_PROXY=true

DB_HOST=10.0.1.10
DB_PORT=3306
DB_USER=clinica_app
DB_PASSWORD=SENHA_FORTE_DB
DB_NAME=clinica_odontologica
DB_CONNECTION_LIMIT=10

TZ=America/Araguaina
```

> Para a **apresentação**, você pode usar `SHOW_DEMO_CREDENTIALS=true` para
> mostrar `admin / senha123` na tela de login. Depois volte para `false`.

```bash
sudo chown clinica:clinica /opt/clinica-sorriso/.env
sudo chmod 600 /opt/clinica-sorriso/.env
```

### 4.5 Testar antes de criar o serviço

```bash
sudo -u clinica bash -c 'cd /opt/clinica-sorriso && node src/server.js'
```

Em **outro terminal** (ou depois de `Ctrl+C`, usando o serviço):

```bash
curl -s http://10.0.1.30:3000/api/health
```

A resposta deve conter `"status":"ok"` e `"banco":{"ok":true,...}`.

### 4.6 Criar o serviço systemd

```bash
sudo cp /opt/clinica-sorriso/deploy/clinica.service /etc/systemd/system/clinica.service
sudo systemctl daemon-reload
sudo systemctl enable --now clinica
sudo systemctl status clinica --no-pager
```

Logs:

```bash
sudo journalctl -u clinica -f
```

### 4.7 Firewall

```bash
sudo ufw allow 22/tcp
sudo ufw allow from 10.0.1.20 to any port 3000 proto tcp
sudo ufw enable
sudo ufw status verbose
```

A porta 3000 **não** deve responder de fora. Teste no seu computador:

```powershell
curl --max-time 5 http://IP_PUBLICO_VM03:3000/
# deve dar timeout / connection refused
```

---

## 5. VM02 — Nginx e HTTPS na 8443

Entre na VM02:

```powershell
ssh -i "C:\caminho\CAMINHO_DA_CHAVE.pem" ubuntu@IP_PUBLICO_VM02
```

### 5.1 Preparação básica

```bash
sudo hostnamectl set-hostname vm02-nginx
sudo timedatectl set-timezone America/Araguaina
sudo apt update && sudo apt upgrade -y
sudo apt install -y curl ufw fail2ban htop unzip ca-certificates
```

### 5.2 Instalar Nginx e Certbot

```bash
sudo apt install -y nginx certbot
sudo systemctl enable --now nginx
```

### 5.3 Emitir o certificado (DNS-01)

Como **só a 8443** fica aberta, não use HTTP-01 (porta 80). Use DNS-01.

**Opção A — Cloudflare (renovação automática, recomendada):**

```bash
sudo apt install -y python3-certbot-dns-cloudflare
sudo mkdir -p /root/.secrets
sudo nano /root/.secrets/cloudflare.ini
```

```ini
dns_cloudflare_api_token = SEU_TOKEN_DE_API_COM_PERMISSAO_DNS_EDIT
```

```bash
sudo chmod 600 /root/.secrets/cloudflare.ini
sudo certbot certonly \
  --dns-cloudflare \
  --dns-cloudflare-credentials /root/.secrets/cloudflare.ini \
  -d SEU_DOMINIO \
  --agree-tos -m SEU_EMAIL --no-eff-email
```

**Opção B — desafio manual (funciona em qualquer registrador):**

```bash
sudo certbot certonly --manual --preferred-challenges dns \
  -d SEU_DOMINIO \
  --agree-tos -m SEU_EMAIL --no-eff-email
```

Crie no DNS:

```text
Nome:  _acme-challenge.SEU_DOMINIO
Tipo:  TXT
Valor: (o valor que o Certbot mostrar)
```

Espere a propagação (`nslookup -type=TXT _acme-challenge.SEU_DOMINIO`) e
pressione Enter. A renovação manual precisa repetir o processo; para a
apresentação, prefira a opção A.

Os arquivos ficam em:

```text
/etc/letsencrypt/live/SEU_DOMINIO/fullchain.pem
/etc/letsencrypt/live/SEU_DOMINIO/privkey.pem
```

### 5.4 Configurar o proxy

```bash
sudo cp /tmp/nginx-clinica.conf /etc/nginx/sites-available/clinica
sudo nano /etc/nginx/sites-available/clinica
```

Troque:

- `clinica.seudominio.com` → `SEU_DOMINIO`
- `10.0.1.30` → IP privado da VM03 (se você seguiu o padrão, já está certo)

Ative:

```bash
sudo ln -sfn /etc/nginx/sites-available/clinica /etc/nginx/sites-enabled/clinica
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t
sudo systemctl reload nginx
```

O arquivo **não** tem `listen 80`; a única entrada é `listen 8443 ssl`.

### 5.5 Firewall e renovação

```bash
sudo ufw allow 22/tcp
sudo ufw allow 8443/tcp
sudo ufw enable
sudo ufw status verbose
```

Hook para recarregar o Nginx depois da renovação:

```bash
sudo mkdir -p /etc/letsencrypt/renewal-hooks/deploy
printf '#!/bin/sh\nsystemctl reload nginx\n' | \
  sudo tee /etc/letsencrypt/renewal-hooks/deploy/reload-nginx.sh
sudo chmod +x /etc/letsencrypt/renewal-hooks/deploy/reload-nginx.sh
sudo certbot renew --dry-run
```

---

## 6. Validação de ponta a ponta

No seu computador:

```powershell
# 1. O site responde em HTTPS
curl.exe -I https://SEU_DOMINIO:8443/login

# 2. O health check vê o banco
curl.exe -s https://SEU_DOMINIO:8443/api/health

# 3. O certificado é válido e cobre o domínio
openssl s_client -connect SEU_DOMINIO:8443 -servername SEU_DOMINIO `
  </dev/null 2>$null | openssl x509 -noout -subject -issuer -dates
```

Na VM02:

```bash
curl -s http://10.0.1.30:3000/api/health
sudo ss -tlnp | grep 8443
```

Na VM03:

```bash
sudo systemctl status clinica --no-pager
sudo ss -tlnp | grep 3000
```

Na VM01:

```bash
sudo ss -tlnp | grep 3306
```

Testes que devem **falhar** (prova de isolamento):

```powershell
# de fora, a 3000 não responde
curl.exe --max-time 5 http://IP_PUBLICO_VM03:3000/

# de fora, a 3306 não responde
curl.exe --max-time 5 http://IP_PUBLICO_VM01:3306/
```

### Roteiro no navegador

1. Abra `https://SEU_DOMINIO:8443`.
2. Entre com `admin` / `senha123` (se o seed foi importado).
3. Confira o painel.
4. Cadastre um paciente.
5. Crie um agendamento e tente sobrepor o horário de outro atendimento.
6. Confirme uma consulta e veja o status mudar.
7. Exporte o CSV em **Relatórios**.
8. Saia e entre como `financeiro` para testar a restrição de usuários.
9. Abra `/servicos`, `/equipe` e faça uma solicitação em `/agendar`.
10. Abra `/portal/login` e entre com `123.456.789-09` / `paciente123` para testar
    o portal do paciente.

> Em produção real, troque a senha do `admin` em **Perfil** e remova os usuários
> de demonstração que não forem usar.

---

## 7. Operação do dia a dia

### Logs

```bash
sudo journalctl -u clinica -f                 # aplicação
sudo journalctl -u nginx -f                   # nginx
sudo tail -f /var/log/nginx/clinica.access.log
sudo tail -f /var/log/nginx/clinica.error.log
```

### Reiniciar

```bash
sudo systemctl restart clinica
sudo systemctl reload nginx
```

### Atualizar o código

No seu computador:

```powershell
tar -czf clinica-sorriso.tar.gz --exclude=node_modules --exclude=.env --exclude=.git .
scp -i "C:\caminho\CAMINHO_DA_CHAVE.pem" clinica-sorriso.tar.gz ubuntu@IP_PUBLICO_VM03:/tmp/
```

Na VM03:

```bash
mkdir -p /tmp/clinica-sorriso-novo
tar -xzf /tmp/clinica-sorriso.tar.gz -C /tmp/clinica-sorriso-novo
sudo cp -r /tmp/clinica-sorriso-novo/. /opt/clinica-sorriso/
sudo chown -R clinica:clinica /opt/clinica-sorriso
sudo -u clinica bash -c 'cd /opt/clinica-sorriso && npm ci --omit=dev'
sudo systemctl restart clinica
sudo systemctl status clinica --no-pager
```

> O `.env` não vai no pacote; ele permanece em `/opt/clinica-sorriso/.env`.

### Backup do MySQL

```bash
sudo mkdir -p /var/backups/clinica
sudo mysqldump --single-transaction --routines --triggers \
  clinica_odontologica | \
  gzip > /var/backups/clinica/clinica-$(date +%F-%H%M).sql.gz
```

Agende no cron (diário às 02:00, mantendo 7 dias):

```bash
sudo crontab -e
```

```cron
0 2 * * * mysqldump --single-transaction --routines --triggers clinica_odontologica | gzip > /var/backups/clinica/clinica-$(date +\%F).sql.gz
0 3 * * * find /var/backups/clinica -name '*.sql.gz' -mtime +7 -delete
```

> O cron roda como root e o MySQL usa `auth_socket`, então não é preciso
> senha. Se você definiu senha para o root, crie `/root/.my.cnf` com
> permissão `600` em vez de escrever a senha no crontab.

Restaurar:

```bash
gunzip < /var/backups/clinica/clinica-2026-11-29.sql.gz | sudo mysql clinica_odontologica
```

---

## 8. Problemas comuns

| Sintoma | Causa provável | Correção |
|---|---|---|
| `502 Bad Gateway` | Node parado, `HOST` errado ou SG bloqueando | `systemctl status clinica`, `curl http://10.0.1.30:3000/api/health` |
| `ETIMEDOUT` no MySQL | SG, UFW ou `bind-address` | liberar 3306 de SG-App/10.0.1.30; conferir `ss -tlnp` |
| `ER_ACCESS_DENIED_ERROR` | usuário criado para outro host | `SELECT user, host FROM mysql.user;` e recriar para `10.0.1.30` |
| Login volta para `/login` | cookie `Secure` sobre HTTP | acessar por HTTPS ou `COOKIE_SECURE=false` só em teste |
| `ERR_SSL_PROTOCOL_ERROR` | certificado/porta errados | `nginx -t`; conferir caminhos em `/etc/letsencrypt/live/...` |
| `EADDRINUSE` | processo antigo na 3000 | `sudo ss -tlnp \| grep 3000`; `systemctl restart clinica` |
| Acentos quebrados | charset da conexão | `utf8mb4` no banco e no pool (já configurado) |
| Nginx não sobe | falta link em `sites-enabled` ou conflito de porta | `sudo nginx -t`; `sudo ss -tlnp \| grep 8443` |
| Certificado expirado | renovação não configurada | `sudo certbot renew`; hook de reload |

---

## 9. Checklist final da entrega

- [ ] 3 VMs Ubuntu Server 26.04 na mesma VPC.
- [ ] MySQL escutando em `10.0.1.10:3306`, acessível só pela VM03.
- [ ] Node escutando em `10.0.1.30:3000`, acessível só pela VM02.
- [ ] Nginx escutando **somente** em `8443 ssl`.
- [ ] Certificado Let's Encrypt válido para o domínio.
- [ ] DNS `A` apontando para o Elastic IP da VM02.
- [ ] `https://SEU_DOMINIO:8443` abre o login.
- [ ] `/api/health` retorna `"status":"ok"` e `"banco":{"ok":true}`.
- [ ] Portas 3000 e 3306 fechadas para a internet.
- [ ] `systemctl status clinica nginx mysql` ativos.
- [ ] Backup do MySQL testado.
- [ ] `docs/RELATORIO.md` com nome, turma e professor preenchidos.
- [ ] Seção de uso de IA revisada.
- [ ] `SHOW_DEMO_CREDENTIALS=false` fora da apresentação.
- [ ] Senha do `admin` trocada após a primeira entrada.

---

## Apêndice A — teste rápido em uma única VM (opcional)

> **Não é a entrega.** Serve para testar o sistema sem montar as três VMs.

Em uma única VM Ubuntu:

```bash
sudo apt update
sudo apt install -y mysql-server nodejs npm
```

Se o `nodejs` do apt for antigo, use o NodeSource:

```bash
curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash -
sudo apt install -y nodejs
```

Crie o banco local:

```bash
sudo mysql < /tmp/01_schema.sql
sudo mysql < /tmp/00_usuario.sql
sudo mysql < /tmp/02_seed.sql
```

No `.env` da aplicação, use:

```ini
NODE_ENV=development
HOST=127.0.0.1
PORT=3000
APP_URL=http://localhost:3000
SHOW_DEMO_CREDENTIALS=true
COOKIE_SECURE=false
TRUST_PROXY=false

DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=clinica_app
DB_PASSWORD=SENHA_FORTE_DB
DB_NAME=clinica_odontologica
```

Suba a aplicação:

```bash
npm ci
node src/server.js
```

No seu computador, abra um túnel SSH:

```powershell
ssh -i "C:\caminho\CAMINHO_DA_CHAVE.pem" -L 3000:127.0.0.1:3000 ubuntu@IP_PUBLICO_DA_VM
```

Acesse `http://localhost:3000`. Para a entrega oficial, volte para o roteiro das
três VMs e configure o Nginx com TLS na 8443.
