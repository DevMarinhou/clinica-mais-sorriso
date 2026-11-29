-- ============================================================
-- CLÍNICA SORRISO — Script 00 — Usuário da aplicação
-- Executar como root NO SERVIDOR DO MYSQL (VM01), depois do schema:
--   mysql -u root -p < 00_usuario.sql
--
-- A aplicação roda na VM03 (10.0.1.30) e conecta no MySQL pela
-- rede privada. Por isso o usuário é criado para a faixa 10.0.1.%.
-- Troque a senha abaixo e use a mesma em DB_PASSWORD no .env.
-- ============================================================

CREATE USER IF NOT EXISTS 'clinica_app'@'10.0.1.%'
    IDENTIFIED BY 'ClinicaSorriso@2026';

-- Permissões apenas de dados (DML). O schema é criado pelo root.
GRANT SELECT, INSERT, UPDATE, DELETE
    ON clinica_odontologica.*
    TO 'clinica_app'@'10.0.1.%';

-- Permite testar a aplicação diretamente na VM01, se necessário.
CREATE USER IF NOT EXISTS 'clinica_app'@'localhost'
    IDENTIFIED BY 'ClinicaSorriso@2026';

GRANT SELECT, INSERT, UPDATE, DELETE
    ON clinica_odontologica.*
    TO 'clinica_app'@'localhost';

-- Permite rodar o projeto localmente (Windows/Linux) via TCP em 127.0.0.1.
CREATE USER IF NOT EXISTS 'clinica_app'@'127.0.0.1'
    IDENTIFIED BY 'ClinicaSorriso@2026';

GRANT SELECT, INSERT, UPDATE, DELETE
    ON clinica_odontologica.*
    TO 'clinica_app'@'127.0.0.1';

FLUSH PRIVILEGES;

SELECT 'Usuário clinica_app criado. Ajuste a senha no .env da aplicação.' AS resultado;
