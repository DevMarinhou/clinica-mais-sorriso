# Implantação na AWS — 3 VMs (Ubuntu Server 26.04)

Guia completo para publicar a Clínica Mais Sorriso na arquitetura exigida:

- **VM01 — MySQL** (`10.0.1.10`)
- **VM02 — Nginx** (`10.0.1.20`) — única VM com acesso externo, HTTPS na porta **8443**
- **VM03 — Node.js** (`10.0.1.30`) — aplicação na porta interna **3000**

Sem containers. Nginx instalado diretamente no sistema operacional. O tráfego
entre as VMs usa **IPs privados**; a aplicação e o banco não ficam expostos na
internet.

```
                    Internet
                       │
                       │ HTTPS 8443
                       ▼
              ┌─────────────────┐
              │ VM02 — Nginx    │  10.0.1.20
              │ TLS + proxy     │  (IP público / Elastic IP)
              └────────┬────────┘
                       │ HTTP 3000 (rede privada)
                       ▼
              ┌─────────────────┐
              │ VM03 — Node.js  │  10.0.1.30
              │ Express + EJS   │  (porta 3000 só para a VM02)
              └────────┬────────┘
                       │ MySQL 3306 (rede privada)
                       ▼
              ┌─────────────────┐
              │ VM01 — MySQL    │  10.0.1.10
              │ banco clínica   │  (porta 3306 só para a VM03)
              └─────────────────┘
```

> **Domínio de exemplo:** `clinica.seudominio.com`. Troque em todos os arquivos.
> **Zona de disponibilidade:** mantenha as três VMs na mesma AZ para evitar
> tráfego entre zonas e custo extra.

---

## 1. Planejamento de rede

| Recurso | Valor sugerido |
|---|---|
| VPC | `10.0.0.0/16` |
| Sub-rede pública | `10.0.1.0/24` |
| Internet Gateway | `igw-clinica` |
| Tabela de rotas | `0.0.0.0/0` → Internet Gateway |
| VM01 MySQL | `10.0.1.10` |
| VM02 Nginx | `10.0.1.20` |
| VM03 Node | `10.0.1.30` |
| Domínio | `clinica.seudominio.com` |
| Porta externa | `8443/TCP` (HTTPS) |
| Porta interna da app | `3000/TCP` |
| Porta interna do banco | `3306/TCP` |

### Security Groups

Crie três grupos e use **referência de Security Group** nas regras internas — assim
o IP privado pode mudar sem quebrar a regra.

**SG-Web (VM02)**

| Direção | Porta | Origem/Destino | Para quê |
|---|---|---|---|
| Entrada | 8443 | `0.0.0.0/0` | HTTPS público |
| Entrada | 22 | `0.0.0.0/0` | SSH sem IP fixo |
| Saída | all | `0.0.0.0/0` | atualizações e proxy |

**SG-App (VM03)**

| Direção | Porta | Origem/Destino | Para quê |
|---|---|---|---|
| Entrada | 3000 | **SG-Web** | somente o Nginx acessa o Node |
| Entrada | 22 | `0.0.0.0/0` | SSH sem IP fixo |
| Saída | all | `0.0.0.0/0` | banco e atualizações |

**SG-DB (VM01)**

| Direção | Porta | Origem/Destino | Para quê |
|---|---|---|---|
| Entrada | 3306 | **SG-App** | somente o Node acessa o MySQL |
| Entrada | 22 | `0.0.0.0/0` | SSH sem IP fixo |
| Saída | all | `0.0.0.0/0` | atualizações |

> Para uma postura mais rígida, troque o SSH `0.0.0.0/0` por acesso via
> **bastion host** (a própria VM02) e remova o IP público da VM01 e da VM03.
> Nesse caso, acesse com `ssh -J ubuntu@IP_PUBLICO_VM02 ubuntu@10.0.1.30`.

### Instâncias

| VM | Tipo sugerido | Disco | Sistema |
|---|---|---|---|
| VM01 MySQL | `t3.small` (2 GB) ou `t3.micro` + 1 GB de swap | 20 GB gp3 | Ubuntu Server 26.04 LTS |
| VM02 Nginx | `t3.micro` | 20 GB gp3 | Ubuntu Server 26.04 LTS |
| VM03 Node | `t3.micro` | 20 GB gp3 | Ubuntu Server 26.04 LTS |

Habilite **auto-assign public IPv4** na sub-rede para conseguir o primeiro acesso
via SSH. Depois, associe um **Elastic IP** à VM02 para o DNS não mudar.

---

## 2. Preparação das três VMs

Em cada VM, depois de entrar por SSH:

```bash
# Nome da máquina (ajuste por VM)
sudo hostnamectl set-hostname vm01-mysql

# Fuso horário da clínica
sudo timedatectl set-timezone America/Araguaina

# Atualizações e ferramentas
sudo apt update && sudo apt upgrade -y
sudo apt install -y curl ufw fail2ban htop unzip ca-certificates

# Firewall local (além do Security Group da AWS)
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow 22/tcp
```

> **Atenção:** libere a porta 22 **antes** de executar `sudo ufw enable`, senão você
> perde o acesso SSH.

Habilite o fail2ban para proteger o SSH:

```bash
sudo systemctl enable --now fail2ban
sudo fail2ban-client status sshd
```

### Swap (recomendado nas VMs de 1 GB)

```bash
sudo fallocate -l 1G /swapfile
sudo chmod 600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
free -h
```

---

## 3. VM01 — MySQL

### 3.1 Instalar e configurar

```bash
sudo apt install -y mysql-server
sudo systemctl enable --now mysql
sudo mysql_secure_installation
```

No `mysql_secure_installation`:

1. **não troque a senha do root** (responda `n`): no Ubuntu o root já usa
   `auth_socket`, então `sudo mysql` entra sem senha;
2. remova usuários anônimos;
3. bloqueie login remoto do root;
4. remova o banco de teste;
5. recarregue os privilégios.

> Se você definir uma senha para o root, use `sudo mysql -p` em todos os
> comandos deste guia e `mysqldump -u root -p` no backup.

Descubra o IP privado:

```bash
hostname -I
# esperado: 10.0.1.10
```

Edite a configuração:

```bash
sudo nano /etc/mysql/mysql.conf.d/mysqld.cnf
```

Ajuste (o IP precisa ser o da VM01):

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
# deve mostrar 10.0.1.10:3306, e não 0.0.0.0:3306
```

Libere a porta apenas para a VM03:

```bash
sudo ufw allow from 10.0.1.30 to any port 3306 proto tcp
sudo ufw enable
sudo ufw status verbose
```

### 3.2 Criar banco, usuário e dados

Copie os scripts para a VM01:

```bash
# execute no seu computador, dentro do projeto
scp -i chave.pem database/*.sql ubuntu@IP_PUBLICO_VM01:/tmp/
```

Na VM01:

```bash
sudo mysql < /tmp/01_schema.sql
sudo mysql < /tmp/00_usuario.sql
sudo mysql < /tmp/02_seed.sql
```

> Em um banco anterior ao portal do paciente, aplique também
> `sudo mysql clinica_odontologica < /tmp/03_portal.sql` (idempotente). Em
> instalação nova, o schema e o seed já incluem a coluna `pacientes.senha` e a
> senha `paciente123` dos pacientes de demonstração.

> Antes de rodar `00_usuario.sql`, troque a senha `ClinicaSorriso@2026` por uma
> senha forte. Use a mesma em `DB_PASSWORD` no `.env` da VM03.

Valide:

```bash
sudo mysql -e "USE clinica_odontologica; SHOW TABLES; SELECT COUNT(*) AS consultas FROM consultas;"
sudo mysql -e "SELECT user, host FROM mysql.user WHERE user = 'clinica_app';"
```

Resultado esperado: 5 tabelas, 16 consultas e o usuário `clinica_app` para
`10.0.1.%`, `localhost` e `127.0.0.1`.

### 3.3 Teste remoto (na VM03, depois de configurada)

```bash
mysql -h 10.0.1.10 -u clinica_app -p clinica_odontologica -e "SELECT NOW();"
```

Se der `ERROR 2003`, veja a seção de solução de problemas.

---

## 4. VM03 — Aplicação Node.js

### 4.1 Instalar Node.js 24 LTS

```bash
curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash -
sudo apt install -y nodejs
node -v    # v24.x
npm -v
```

### 4.2 Criar usuário e copiar o projeto

```bash
sudo useradd --system --user-group --create-home \
  --home-dir /opt/clinica-sorriso \
  --shell /usr/sbin/nologin clinica
```

No seu computador:

```bash
rsync -av --exclude node_modules --exclude .env --exclude .git \
  ./ ubuntu@IP_PUBLICO_VM03:/tmp/clinica-sorriso/
```

Na VM03:

```bash
sudo cp -r /tmp/clinica-sorriso/. /opt/clinica-sorriso/
sudo chown -R clinica:clinica /opt/clinica-sorriso
sudo -u clinica bash -c 'cd /opt/clinica-sorriso && npm ci --omit=dev'
```

### 4.3 Criar o `.env` de produção

```bash
sudo nano /opt/clinica-sorriso/.env
```

```ini
NODE_ENV=production
HOST=10.0.1.30
PORT=3000

APP_NAME=Clínica Mais Sorriso
APP_URL=https://clinica.seudominio.com:8443

# Mostra admin/senha123 na tela de login. Use true só na apresentação.
SHOW_DEMO_CREDENTIALS=false

# gere com: node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
SESSION_SECRET=COLE_AQUI_UMA_CHAVE_DE_48_BYTES
COOKIE_SECURE=true
TRUST_PROXY=true

DB_HOST=10.0.1.10
DB_PORT=3306
DB_USER=clinica_app
DB_PASSWORD=SUA_SENHA_FORTE
DB_NAME=clinica_odontologica
DB_CONNECTION_LIMIT=10

TZ=America/Araguaina
```

```bash
sudo chown clinica:clinica /opt/clinica-sorriso/.env
sudo chmod 600 /opt/clinica-sorriso/.env
```

> `COOKIE_SECURE=true` exige HTTPS. Se testar por HTTP direto na 3000, o navegador
> não envia o cookie de sessão. Use o Nginx ou deixe `false` apenas em teste local.
>
> `SHOW_DEMO_CREDENTIALS=false` esconde o bloco `admin / senha123` da tela de
> login. Para a apresentação, você pode definir `true` e voltar para `false` depois.

### 4.4 Teste manual

```bash
sudo -u clinica bash -c 'cd /opt/clinica-sorriso && node src/server.js'
```

Em outro terminal da VM03:

```bash
curl -s http://10.0.1.30:3000/api/health
```

A resposta deve conter `"status":"ok"` e `"banco":{"ok":true,...}`. Encerre com
`Ctrl+C`.

### 4.5 Serviço systemd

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

Firewall:

```bash
sudo ufw allow from 10.0.1.20 to any port 3000 proto tcp
sudo ufw enable
sudo ufw status verbose
```

A porta 3000 **não** deve estar acessível pela internet. Teste de fora:

```bash
curl --max-time 5 http://IP_PUBLICO_VM03:3000/api/health
# deve dar timeout / connection refused
```

---

## 5. VM02 — Nginx e TLS

### 5.1 Instalar

```bash
sudo apt install -y nginx certbot
sudo systemctl enable --now nginx
```

### 5.2 Emitir o certificado (Let's Encrypt via DNS-01)

Como apenas a porta **8443** fica aberta, o desafio HTTP-01 (porta 80) não é
adequado. Use **DNS-01**, que valida o domínio por um registro TXT.

**Opção A — Cloudflare (renovação automática):**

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
  -d clinica.seudominio.com \
  --agree-tos -m seu@email.com --no-eff-email
```

**Opção B — desafio manual (funciona em qualquer registrador):**

```bash
sudo certbot certonly --manual --preferred-challenges dns \
  -d clinica.seudominio.com \
  --agree-tos -m seu@email.com --no-eff-email
```

O Certbot mostra um valor TXT. Crie no painel do seu domínio:

```
Nome:  _acme-challenge.clinica.seudominio.com
Tipo:  TXT
Valor: (o valor exibido pelo Certbot)
```

Aguarde a propagação (`dig +short TXT _acme-challenge.clinica.seudominio.com`) e
pressione Enter. A renovação manual precisa repetir esse processo; para a
apresentação, a opção A é mais confortável.

Os arquivos ficam em `/etc/letsencrypt/live/clinica.seudominio.com/`.

### 5.3 Configurar o proxy

```bash
sudo cp /opt/clinica-sorriso/deploy/nginx-clinica.conf /etc/nginx/sites-available/clinica
```

> Se o projeto não estiver na VM02, copie o arquivo do seu computador com `scp`.

Edite o domínio e o IP da VM03:

```bash
sudo nano /etc/nginx/sites-available/clinica
```

Ative o site e remova o default:

```bash
sudo ln -s /etc/nginx/sites-available/clinica /etc/nginx/sites-enabled/clinica
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t
sudo systemctl reload nginx
```

O arquivo **não** tem `listen 80`; a única entrada é `listen 8443 ssl`.

### 5.4 Firewall e renovação

```bash
sudo ufw allow 8443/tcp
sudo ufw enable
sudo ufw status verbose
```

Hook para recarregar o Nginx após renovar:

```bash
sudo mkdir -p /etc/letsencrypt/renewal-hooks/deploy
printf '#!/bin/sh\nsystemctl reload nginx\n' | \
  sudo tee /etc/letsencrypt/renewal-hooks/deploy/reload-nginx.sh
sudo chmod +x /etc/letsencrypt/renewal-hooks/deploy/reload-nginx.sh
sudo certbot renew --dry-run
```

---

## 6. DNS

No painel do domínio, crie:

| Tipo | Nome | Valor | TTL |
|---|---|---|---|
| A | `clinica` | IP público / Elastic IP da VM02 | 300 |

Valide:

```bash
dig +short clinica.seudominio.com
```

Deve retornar o IP da VM02. A URL final é:

```
https://clinica.seudominio.com:8443
```

> O `:8443` faz parte da URL porque a aplicação **não** usa a porta 443.

---

## 7. Validação de ponta a ponta

No seu computador:

```bash
# 1. O site responde em HTTPS
curl -I https://clinica.seudominio.com:8443/login

# 2. Health check com banco
curl -s https://clinica.seudominio.com:8443/api/health

# 3. O certificado é válido e cobre o domínio
openssl s_client -connect clinica.seudominio.com:8443 \
  -servername clinica.seudominio.com </dev/null 2>/dev/null | \
  openssl x509 -noout -subject -issuer -dates
```

Na VM02:

```bash
curl -s http://10.0.1.30:3000/api/health
```

Na VM03:

```bash
mysql -h 10.0.1.10 -u clinica_app -p -e "SELECT COUNT(*) FROM clinica_odontologica.consultas;"
```

Testes que devem **falhar** (prova de isolamento):

```bash
# de fora, a porta 3000 não responde
curl --max-time 5 http://IP_PUBLICO_VM03:3000/

# da VM02, o MySQL não responde
mysql -h 10.0.1.10 -u clinica_app -p --connect-timeout=5
```

### Roteiro rápido no navegador

1. abra `https://clinica.seudominio.com:8443`;
2. entre com `admin` / `senha123`;
3. confira o painel;
4. cadastre um paciente;
5. crie um agendamento e tente sobrepor o horário de outro dentista;
6. confirme uma consulta e veja o status mudar;
7. exporte o CSV em Relatórios;
8. saia e entre como `financeiro` para testar a restrição de usuários;
9. abra `/servicos`, `/equipe` e solicite um horário em `/agendar`;
10. abra `/portal/login` e entre com `123.456.789-09` / `paciente123`.

---

## 8. Operação

### Logs

```bash
sudo journalctl -u clinica -f          # aplicação
sudo journalctl -u nginx -f            # Nginx (serviço)
sudo tail -f /var/log/nginx/clinica.access.log
sudo tail -f /var/log/nginx/clinica.error.log
```

### Reiniciar / atualizar

```bash
sudo systemctl restart clinica

# atualização do código
cd /opt/clinica-sorriso
sudo -u clinica git pull            # ou rsync do projeto
sudo -u clinica npm ci --omit=dev
sudo systemctl restart clinica
```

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
> senha. Se você definiu senha para o root, use um arquivo `/root/.my.cnf`
> com permissão `600` em vez de deixar a senha no crontab.

### Restaurar

```bash
gunzip < /var/backups/clinica/clinica-2026-11-29.sql.gz | sudo mysql clinica_odontologica
```

---

## 9. Solução de problemas

| Sintoma | Causa provável | Correção |
|---|---|---|
| `502 Bad Gateway` no Nginx | Node parado, `HOST` errado ou SG bloqueando | `systemctl status clinica`, `curl http://10.0.1.30:3000/api/health` |
| `ETIMEDOUT` ao conectar no MySQL | Security Group, UFW ou `bind-address` | liberar 3306 de SG-App/10.0.1.30; conferir `ss -tlnp` |
| `ER_ACCESS_DENIED_ERROR` | usuário criado para outro host | `SELECT user, host FROM mysql.user;` e recriar para `10.0.1.30` |
| Login volta para `/login` | cookie `Secure` sobre HTTP | acessar por HTTPS ou `COOKIE_SECURE=false` só em teste |
| `ERR_SSL_PROTOCOL_ERROR` | certificado/porta errados | `nginx -t`, conferir caminhos em `/etc/letsencrypt/live/...` |
| `EADDRINUSE` | processo antigo na 3000 | `sudo ss -tlnp \| grep 3000`, `systemctl restart clinica` |
| Acentos quebrados | charset da conexão | `utf8mb4` no banco e no pool (já configurado) |
| Nginx não sobe | falta o link em `sites-enabled` ou conflito de porta | `sudo nginx -t`, `sudo ss -tlnp \| grep 8443` |
| Certificado expirado | renovação não configurada | `sudo certbot renew`, hook de reload |

### Checklist de segurança

- [ ] SSH somente com chave; `PasswordAuthentication no` em `/etc/ssh/sshd_config`.
- [ ] Root do MySQL com senha forte e login remoto bloqueado.
- [ ] `clinica_app` com permissão apenas em `clinica_odontologica.*`.
- [ ] Portas 3000 e 3306 fechadas para a internet (Security Group + UFW).
- [ ] `COOKIE_SECURE=true`, `TRUST_PROXY=true`, `SESSION_SECRET` aleatório.
- [ ] HTTPS com certificado válido; porta 80 não publicada.
- [ ] Backup diário testado (restaurar em ambiente separado).
- [ ] `apt upgrade` periódico e fail2ban ativo.
- [ ] Nenhuma senha real versionada no Git (`.env` no `.gitignore`).

---

## 10. Custos e observações acadêmicas

- Três instâncias `t3.micro` podem se enquadrar no free tier (750 h/mês por
  instância, conforme a conta). O MySQL roda melhor com 2 GB (`t3.small`).
- Elastic IP associado a instância em execução não cobra à parte; IP público
  dinâmico muda se a instância for parada.
- O certificado Let's Encrypt é gratuito e válido por 90 dias.
- Sessões ficam em memória no Node. Ao reiniciar o serviço, todos precisam entrar
  novamente. Para produção real, troque por um store no MySQL/Redis.
- O projeto não usa Docker, Kubernetes ou balanceador gerenciado — apenas as três
  VMs, como pede o enunciado.
