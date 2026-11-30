# Ambiente real — Clínica Mais Sorriso

Este documento descreve o ambiente **efetivamente implantado** na AWS, com os
valores reais (IPs, domínio, caminhos e comandos). Ele complementa o
[`PASSO-A-PASSO-VM.md`](PASSO-A-PASSO-VM.md), que é o roteiro genérico com
placeholders, e o [`IMPLANTACAO-AWS.md`](IMPLANTACAO-AWS.md), que explica a
arquitetura.

> Senhas, tokens e chaves **não** ficam neste arquivo. Elas vivem apenas no
> `.env` da VM-02 e na conta do DuckDNS.

## 1. Topologia

| VM | Hostname | Papel | IP privado | IP público | Portas |
|---|---|---|---|---|---|
| VM-01-BD | `vm01-mysql` | MySQL 8.x | `10.0.129.111` | — | 3306 (só VM-02) |
| VM-02-App | `ip-10-0-141-241` | Node.js 22 + Express | `10.0.141.241` | — | 3000 (só VM-03) |
| VM-03-Proxy | `vm03-proxy` | Nginx + TLS | `10.0.4.219` | `<IP_PUBLICO_VM03>` | **8443** (internet) |

- As três instâncias rodam **Ubuntu Server 26.04 LTS**, na mesma VPC.
- VM-01 e VM-02 **não têm IP público**: só são alcançáveis pela rede privada.
- O único ponto de entrada da internet é a VM-03, na porta **8443**.

> O IP público da VM-03 foi omitido deste documento. Ele é o Elastic IP associado
> à instância (visível no console EC2) e é o destino do registro A do domínio —
> para acessar o sistema, use `https://clinica-mais-sorriso.duckdns.org:8443`.

Fluxo de uma requisição:

```
Internet ──HTTPS 8443──▶ VM-03 (Nginx/TLS)
                              │ HTTP 3000 (rede privada)
                              ▼
                         VM-02 (Node/Express)
                              │ TCP 3306 (rede privada)
                              ▼
                         VM-01 (MySQL)
```

## 2. Domínio e certificado

| Item | Valor |
|---|---|
| Domínio | `clinica-mais-sorriso.duckdns.org` |
| Provedor DNS | DuckDNS (registro A → `<IP_PUBLICO_VM03>`) |
| Emissor | Let's Encrypt (via `acme.sh`) |
| Desafio | **DNS-01** (TXT), sem uso da porta 80 |
| Chave | ECDSA `ec-256` |
| Certificado | `/etc/ssl/clinica/fullchain.pem` |
| Chave privada | `/etc/ssl/clinica/privkey.pem` |
| Renovação | automática (cron do `acme.sh`), ~30 dias antes de expirar |

O plano free do No-IP não permite registro TXT, por isso a escolha do DuckDNS:
ele expõe a API de TXT usada pelo `acme.sh` no desafio DNS-01. Um cron na VM-03
atualiza o IP a cada 5 minutos e mantém o subdomínio ativo.

```bash
# conferir o certificado instalado
~/.acme.sh/acme.sh --list
openssl x509 -in /etc/ssl/clinica/fullchain.pem -noout -subject -issuer -dates

# forçar renovação (teste)
~/.acme.sh/acme.sh --renew -d clinica-mais-sorriso.duckdns.org --ecc --force
```

## 3. Banco de dados (VM-01)

| Item | Valor |
|---|---|
| Endereço | `10.0.129.111:3306` |
| `bind-address` | `10.0.129.111` (não escuta em `0.0.0.0`) |
| Banco | `clinica_odontologica` |
| Usuário da aplicação | `app_user` (somente DML no banco do projeto) |
| root | `auth_socket` (acesso apenas local, via `sudo mysql`) |

Importação usada:

```bash
cd /tmp && git clone --depth 1 https://github.com/DevMarinhou/clinica-mais-sorriso.git repo-clinica
sudo mysql < repo-clinica/database/01_schema.sql
sudo mysql -e "GRANT SELECT, INSERT, UPDATE, DELETE ON clinica_odontologica.* TO 'app_user'@'%'; FLUSH PRIVILEGES;"
sudo mysql < repo-clinica/database/02_seed.sql
```

> O banco `sistema_db` já existente na VM **não** foi alterado.

Conferência:

```bash
sudo mysql -e "USE clinica_odontologica; SHOW TABLES; SELECT COUNT(*) FROM consultas;"
sudo ss -tlnp | grep 3306
```

## 4. Aplicação (VM-02)

| Item | Valor |
|---|---|
| Código | `/opt/clinica-sorriso` |
| Usuário do serviço | `clinica` (sem shell, sem login) |
| Serviço | `clinica.service` (systemd) |
| Runtime | Node.js **v22.22.1** (o projeto exige `>=20`) |
| Porta | `10.0.141.241:3000` |
| Configuração | `/opt/clinica-sorriso/.env` (modo `600`, dono `clinica`) |

Variáveis relevantes do `.env` (sem segredos):

```ini
NODE_ENV=production
HOST=10.0.141.241
PORT=3000
APP_NAME=Clínica Mais Sorriso
APP_URL=https://clinica-mais-sorriso.duckdns.org:8443
COOKIE_SECURE=true
TRUST_PROXY=true
DB_HOST=10.0.129.111
DB_PORT=3306
DB_USER=app_user
DB_NAME=clinica_odontologica
TZ=America/Araguaina
```

Comandos de operação:

```bash
sudo systemctl status clinica
sudo journalctl -u clinica -n 50 --no-pager
sudo systemctl restart clinica
curl -s http://10.0.141.241:3000/api/health
```

## 5. Proxy (VM-03)

| Item | Valor |
|---|---|
| Configuração | `/etc/nginx/sites-available/clinica` |
| Escuta | `8443 ssl` (IPv4 e IPv6), HTTP/2 |
| Upstream | `http://10.0.141.241:3000` |
| Porta 80 | **não publicada** |
| Arquivo no repositório | [`deploy/nginx-clinica-duckdns.conf`](../deploy/nginx-clinica-duckdns.conf) |

```bash
sudo nginx -t
sudo systemctl reload nginx
sudo ss -tlnp | grep 8443
sudo tail -20 /var/log/nginx/clinica.error.log
```

## 6. Firewall

### Security Groups (AWS)

| SG | Entrada | Origem |
|---|---|---|
| SG-Web (VM-03) | `8443/tcp` | `0.0.0.0/0` |
| SG-Web (VM-03) | `22/tcp` | `0.0.0.0/0` |
| SG-App (VM-02) | `3000/tcp` | `10.0.4.219` (IP privado da VM-03) |
| SG-App (VM-02) | `22/tcp` | `0.0.0.0/0` |
| SG-DB (VM-01) | `3306/tcp` | `10.0.141.241` (IP privado da VM-02) |
| SG-DB (VM-01) | `22/tcp` | `0.0.0.0/0` |

### UFW

```bash
# VM-01
sudo ufw allow 22/tcp
sudo ufw allow from 10.0.141.241 to any port 3306 proto tcp

# VM-02
sudo ufw allow 22/tcp
sudo ufw allow from 10.0.4.219 to any port 3000 proto tcp

# VM-03
sudo ufw allow 22/tcp
sudo ufw allow 8443/tcp
```

## 7. Validação do ambiente

Do Windows (fora da AWS):

```powershell
curl.exe -sSI https://clinica-mais-sorriso.duckdns.org:8443/
curl.exe -s   https://clinica-mais-sorriso.duckdns.org:8443/api/health
```

Esperado: `HTTP/2 200` e `"status":"ok"` com `"database":"ok"`.

Provas de isolamento:

```powershell
# 22 e 8443 abertos; 80, 443, 3000 e 3306 filtrados
nmap -Pn -p 22,80,443,3000,3306,8443 clinica-mais-sorriso.duckdns.org
```

Dentro das VMs:

```bash
# VM-02: o Node escuta só no IP privado
sudo ss -tlnp | grep 3000        # 10.0.141.241:3000

# VM-01: o MySQL escuta só no IP privado
sudo ss -tlnp | grep 3306        # 10.0.129.111:3306
```

## 8. Rotina de atualização

No Windows:

```powershell
cd "C:\Users\Dev Marinho\clinica-mais-sorriso"
tar -czf app.tgz --exclude=node_modules --exclude=.env --exclude=.git .
scp -i "C:\caminho\CHAVE.pem" app.tgz ubuntu@IP_PUBLICO_VM02:/tmp/
```

Na VM-02:

```bash
tar -xzf /tmp/app.tgz -C /tmp/app && sudo cp -r /tmp/app/. /opt/clinica-sorriso/
sudo chown -R clinica:clinica /opt/clinica-sorriso
sudo -u clinica bash -c 'cd /opt/clinica-sorriso && npm ci --omit=dev'
sudo systemctl restart clinica
```

> Cuidado: `tar -xzf ... -C /tmp/app` exige a pasta criada antes
> (`mkdir -p /tmp/app`). O `.env` não vai no pacote — ele permanece em
> `/opt/clinica-sorriso/.env`.

## 9. Backup do banco

Na VM-01:

```bash
sudo mysqldump --single-transaction --routines clinica_odontologica \
  | gzip > /tmp/clinica-$(date +%F).sql.gz
```

Restauração:

```bash
gunzip -c /tmp/clinica-AAAA-MM-DD.sql.gz | sudo mysql clinica_odontologica
```

## 10. Diferenças em relação ao runbook genérico

| Item | Runbook (`PASSO-A-PASSO-VM.md`) | Ambiente real |
|---|---|---|
| IPs privados | `10.0.1.10/20/30` | `10.0.129.111`, `10.0.141.241`, `10.0.4.219` |
| Ordem das VMs | VM02 = Nginx, VM03 = Node | VM02 = Node, VM03 = Nginx |
| Node.js | 24 LTS | 22.22.1 (já presente, atende `>=20`) |
| Certificado | `certbot` | `acme.sh` com DNS-01 |
| Domínio | domínio próprio + Cloudflare | DuckDNS (`*.duckdns.org`) |
| Caminho do certificado | `/etc/letsencrypt/live/...` | `/etc/ssl/clinica/` |
| Banco | `clinica_odontologica` | `clinica_odontologica` (criado ao lado de `sistema_db`) |
| Usuário do banco | `clinica_app` | `app_user` (já existente na VM) |

## 11. Contas de demonstração

| Perfil | Login | Senha |
|---|---|---|
| Administrador | `admin` | `senha123` |
| Recepção | `marina.recep` | `senha123` |
| Dentista | `dra.ana` | `senha123` |
| Financeiro | `financeiro` | `senha123` |
| Paciente (portal) | CPF `123.456.789-09` | `paciente123` |

`SHOW_DEMO_CREDENTIALS=true` apenas durante a apresentação.
