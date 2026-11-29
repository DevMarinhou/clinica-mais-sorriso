-- ============================================================
-- CLÍNICA SORRISO — Script 03 — Portal do paciente
-- Migração para bancos que já existiam antes do portal.
--
-- Execute uma única vez na VM01:
--   mysql -u root -p < 03_portal.sql
--
-- O script é idempotente: se a coluna já existir, apenas avisa.
-- Em instalações novas, o 01_schema.sql já cria a coluna.
-- ============================================================

USE clinica_odontologica;

SET @existe = (
    SELECT COUNT(*)
      FROM information_schema.columns
     WHERE table_schema = 'clinica_odontologica'
       AND table_name = 'pacientes'
       AND column_name = 'senha'
);

SET @sql = IF(
    @existe = 0,
    'ALTER TABLE pacientes ADD COLUMN senha VARCHAR(255) NULL AFTER endereco',
    'SELECT ''A coluna pacientes.senha já existe.'' AS aviso'
);

PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- Depois da migração, libere o acesso em:
--   Pacientes > abrir a ficha > Editar > Acesso do paciente ao portal
-- Ou defina um hash scrypt diretamente:
--   UPDATE pacientes SET senha = 'scrypt$...' WHERE cpf = '...';
