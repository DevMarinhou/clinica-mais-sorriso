-- ============================================================
-- CLÍNICA SORRISO — Script 01 — Banco e tabelas
-- Projeto final de Redes II — MySQL 8.x (VM01)
--
-- Executar no servidor do banco:
--   mysql -u root -p < 01_schema.sql
--
-- Mantém o modelo original de 5 tabelas:
--   usuarios, pacientes, dentistas, procedimentos, consultas
-- ============================================================

DROP DATABASE IF EXISTS clinica_odontologica;

CREATE DATABASE clinica_odontologica
    CHARACTER SET utf8mb4
    COLLATE utf8mb4_general_ci;

USE clinica_odontologica;

-- ------------------------------------------------------------
-- TABELA 1: usuarios
-- Armazena o login e o HASH scrypt da senha (nunca texto puro).
-- ------------------------------------------------------------
CREATE TABLE usuarios (
    id            INT AUTO_INCREMENT PRIMARY KEY,
    nome_usuario  VARCHAR(50)  NOT NULL UNIQUE,
    senha         VARCHAR(255) NOT NULL,
    nome_completo VARCHAR(100) NOT NULL,
    perfil        VARCHAR(20)  NOT NULL DEFAULT 'recepcao',
    ativo         TINYINT(1)   NOT NULL DEFAULT 1,
    criado_em     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,

    INDEX idx_usuario_perfil (perfil),
    INDEX idx_usuario_ativo (ativo)
) ENGINE=InnoDB;

-- ------------------------------------------------------------
-- TABELA 2: pacientes
-- CPF único e validado também pela aplicação (dígitos verificadores).
-- A coluna senha guarda o HASH scrypt do acesso ao portal do paciente;
-- NULL significa que o paciente ainda não tem acesso liberado.
-- ------------------------------------------------------------
CREATE TABLE pacientes (
    id              INT AUTO_INCREMENT PRIMARY KEY,
    nome            VARCHAR(100) NOT NULL,
    cpf             VARCHAR(14)  NOT NULL UNIQUE,
    data_nascimento DATE         NOT NULL,
    telefone        VARCHAR(20)  NULL,
    email           VARCHAR(100) NULL,
    endereco        VARCHAR(150) NULL,
    senha           VARCHAR(255) NULL,
    criado_em       DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,

    INDEX idx_paciente_nome (nome)
) ENGINE=InnoDB;

-- ------------------------------------------------------------
-- TABELA 3: dentistas
-- CRO único; dentistas inativos não recebem novos agendamentos.
-- ------------------------------------------------------------
CREATE TABLE dentistas (
    id            INT AUTO_INCREMENT PRIMARY KEY,
    nome          VARCHAR(100) NOT NULL,
    cro           VARCHAR(20)  NOT NULL UNIQUE,
    especialidade VARCHAR(60)  NULL,
    telefone      VARCHAR(20)  NULL,
    email         VARCHAR(100) NULL,
    ativo         TINYINT(1)   NOT NULL DEFAULT 1,
    criado_em     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,

    INDEX idx_dentista_ativo (ativo)
) ENGINE=InnoDB;

-- ------------------------------------------------------------
-- TABELA 4: procedimentos
-- DECIMAL(10,2) para dinheiro; duração usada na detecção de conflitos.
-- ------------------------------------------------------------
CREATE TABLE procedimentos (
    id              INT AUTO_INCREMENT PRIMARY KEY,
    nome            VARCHAR(80)   NOT NULL,
    descricao       VARCHAR(200)  NULL,
    preco           DECIMAL(10,2) NOT NULL,
    duracao_minutos INT           NOT NULL DEFAULT 30,
    criado_em       DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,

    INDEX idx_procedimento_nome (nome)
) ENGINE=InnoDB;

-- ------------------------------------------------------------
-- TABELA 5: consultas
-- Liga paciente + dentista + procedimento. As FKs impedem excluir
-- registros que ainda têm histórico (ON DELETE RESTRICT).
-- ------------------------------------------------------------
CREATE TABLE consultas (
    id              INT AUTO_INCREMENT PRIMARY KEY,
    paciente_id     INT NOT NULL,
    dentista_id     INT NOT NULL,
    procedimento_id INT NOT NULL,
    data_hora       DATETIME NOT NULL,
    status          ENUM('agendada','confirmada','em_andamento',
                         'concluida','cancelada')
                    NOT NULL DEFAULT 'agendada',
    observacoes     VARCHAR(255) NULL,
    criado_em       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_consulta_paciente
        FOREIGN KEY (paciente_id) REFERENCES pacientes(id)
        ON UPDATE CASCADE ON DELETE RESTRICT,
    CONSTRAINT fk_consulta_dentista
        FOREIGN KEY (dentista_id) REFERENCES dentistas(id)
        ON UPDATE CASCADE ON DELETE RESTRICT,
    CONSTRAINT fk_consulta_procedimento
        FOREIGN KEY (procedimento_id) REFERENCES procedimentos(id)
        ON UPDATE CASCADE ON DELETE RESTRICT,

    INDEX idx_consulta_data (data_hora),
    INDEX idx_consulta_status (status),
    INDEX idx_consulta_dentista_data (dentista_id, data_hora),
    INDEX idx_consulta_paciente_data (paciente_id, data_hora)
) ENGINE=InnoDB;

SELECT 'Banco clinica_odontologica e 5 tabelas criados com sucesso.' AS resultado;
