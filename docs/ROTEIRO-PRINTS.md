# Roteiro de prints — evidências da entrega

Checklist das capturas de tela que comprovam cada requisito do trabalho.
Marque conforme for tirando.

> Ambiente de referência: [`AMBIENTE-REAL.md`](AMBIENTE-REAL.md).

## AWS Console

- [ ] **1. EC2 → Instances** — as 3 VMs na mesma tela, com Name, Instance ID,
      State, Private IPv4 e Public IPv4 (só a VM-03 tem IP público).
      *Prova: três VMs rodando, duas sem exposição à internet.*
- [ ] **2. VPC → Subnets / Your VPCs** — as 3 instâncias na mesma VPC.
      *Prova: mesma VPC, conforme o enunciado.*
- [ ] **3. SG da VM-03 → Inbound rules** — `22` e `8443` de `0.0.0.0/0`.
      *Prova: apenas a 8443 publicada.*
- [ ] **4. SG da VM-02** — `3000` apenas de `10.0.4.219`.
      *Prova: aplicação inacessível de fora.*
- [ ] **5. SG da VM-01** — `3306` apenas de `10.0.141.241`.
      *Prova: banco inacessível de fora.*

## VM-01 (MySQL)

- [ ] **6.** `lsb_release -ds; hostname -I; sudo ss -tlnp | grep 3306`
      → Ubuntu 26.04 e `10.0.129.111:3306`.
- [ ] **7.** `sudo mysql -e "SHOW DATABASES; USE clinica_odontologica; SHOW TABLES; SELECT COUNT(*) FROM consultas;"`
      → banco, 5 tabelas e volume de dados.

## VM-02 (Node.js)

- [ ] **8.** `lsb_release -ds; node -v; sudo ss -tlnp | grep 3000`
      → `10.0.141.241:3000` (e **não** `0.0.0.0`).
- [ ] **9.** `systemctl status clinica --no-pager` → `active (running)`.
- [ ] **10.** `curl -s http://10.0.141.241:3000/api/health` → `"database":"ok"`.

## VM-03 (Nginx + TLS)

- [ ] **11.** `nginx -v; sudo nginx -t; sudo ss -tlnp | grep 8443`
      → Nginx instalado no SO, config válida, `:8443` escutando.
- [ ] **12.** `sudo ufw status verbose` → 22 e 8443 liberados, default deny.
- [ ] **13.** `~/.acme.sh/acme.sh --list`
      → domínio, CA `LetsEncrypt.org`, `Created` e `Renew`.

## Prova externa (Windows)

- [ ] **14.** `curl.exe -sSI https://clinica-mais-sorriso.duckdns.org:8443/`
      → `HTTP/2 200` com a linha de comando visível.
- [ ] **15.** `curl.exe -s https://clinica-mais-sorriso.duckdns.org:8443/api/health`
      → JSON com `"status":"ok"` e `"database":"ok"`.
- [ ] **16.** (opcional) `nmap -Pn -p 22,80,443,3000,3306,8443 clinica-mais-sorriso.duckdns.org`
      → somente 22 e 8443 abertos; o resto `filtered`.

## Navegador

- [ ] **17.** Cadeado → certificado: emitido por Let's Encrypt, datas válidas,
      com a URL `...:8443` visível.
- [ ] **18.** Site público: home, `/servicos`, `/equipe`, `/agendar` e a tela de
      confirmação do agendamento.
- [ ] **19.** Área staff: login, painel com KPIs, pacientes, agenda e o
      **download do CSV** de relatórios.
- [ ] **20.** Portal do paciente: login por CPF, painel, lista de consultas,
      detalhe e cancelamento.

## Sem containers

- [ ] **21.** `docker ps 2>&1 | head -1` → `command not found`; e
      `dpkg -l | grep -i docker` → vazio.

## Cuidados ao capturar

- Deixe o **prompt com o hostname** visível (`vm03-proxy`, etc.).
- Inclua a **linha de comando digitada**, não só a resposta.
- Não exponha: chave `.pem`, token do DuckDNS, senha do banco, `SESSION_SECRET`.
- Evite recortar a barra de endereço nos prints de navegador.
