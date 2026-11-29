-- ============================================================
-- CLÍNICA SORRISO — Script 02 — Dados de demonstração
-- Executar depois do 01_schema.sql:
--   mysql -u root -p < 02_seed.sql
--
-- Todos os usuários usam a senha: senha123
-- (hashes scrypt gerados pela aplicação Node.js)
--
-- As datas são relativas a NOW()/CURDATE() para que o painel
-- sempre tenha consultas de hoje, futuras e dos últimos meses.
-- ============================================================

USE clinica_odontologica;
SET time_zone = '-03:00';

SET FOREIGN_KEY_CHECKS = 0;
TRUNCATE TABLE consultas;
TRUNCATE TABLE usuarios;
TRUNCATE TABLE pacientes;
TRUNCATE TABLE dentistas;
TRUNCATE TABLE procedimentos;
SET FOREIGN_KEY_CHECKS = 1;

-- ------------------------------------------------------------
-- USUÁRIOS (5) — senha: senha123
-- ------------------------------------------------------------
INSERT INTO usuarios (nome_usuario, senha, nome_completo, perfil, ativo) VALUES
('admin',        'scrypt$9db327d71b9e0c57968c48d3218a8648$a26bb11b150e83917b6d2d7149d7f673dbe05651861946b40eb65fb5239e2434279a5241a069b103225fe5a0b4c975418a8f5fa2c813a522d4512f052b4505a4', 'Administrador do Sistema', 'admin',      1),
('marina.recep', 'scrypt$a1c151ded00a65dd7bea987c8331fe6b$662cbf0ae2139a0cf9e8445cc8c4d2715cb9d89bedc8a555b4076ec4f33f457909e361b4cd40449ba0abffb73598e2a2c3a99e0b740e8a375883c6c4adbb2526', 'Marina Souza',             'recepcao',   1),
('carlos.recep', 'scrypt$7f730eb1bd0a4b59726c35eb35defaaa$36876fa2fbd412b9a6061d1e31031898b08b39327a9c7e1c61173cb1c7717a6b795c6a8f8b78daa79bbc861dce5272078ae7326438c6ba6b6d11ac5d2e2c8dc7', 'Carlos Lima',              'recepcao',   1),
('dra.ana',      'scrypt$cf1f055e0e35d707a7001fdda77a2ad1$aa191059e3d6f192807d4e2211e8dff515c555eea4294a6ae00bcae2f02fecbb935ed3e0e0eacb13d78ca5c13058917245d4ddb1abab54b5f1edeec1b18eba73', 'Ana Paula Ferreira',       'dentista',   1),
('financeiro',   'scrypt$251d310501e716fc6d2ab42be61a0d8c$d8499effd0c57004ebf7cbc2eca810de5cc0b2ea382772ab9cb298e40ee36536c67b4f721e08f897f76d0b9ad87bd87219fb3fc2f90f4a76acc307855aa0145e', 'João Pedro Alves',         'financeiro', 1);

-- ------------------------------------------------------------
-- PACIENTES (6) — todos os CPFs são válidos
-- ------------------------------------------------------------
INSERT INTO pacientes (nome, cpf, data_nascimento, telefone, email, endereco, criado_em) VALUES
('Maria Silva',     '123.456.789-09', '1990-05-12', '(11) 98888-1010', 'maria.silva@email.com',     'Rua das Flores, 123 - São Paulo/SP',     DATE_SUB(NOW(), INTERVAL 180 DAY)),
('João Oliveira',   '987.654.321-00', '1985-11-30', '(11) 97777-2020', 'joao.oliveira@email.com',   'Avenida Brasil, 456 - São Paulo/SP',     DATE_SUB(NOW(), INTERVAL 120 DAY)),
('Ana Costa',       '456.789.012-49', '2000-03-25', '(11) 96666-3030', 'ana.costa@email.com',       'Rua Aurora, 789 - São Paulo/SP',         DATE_SUB(NOW(), INTERVAL 75 DAY)),
('Pedro Santos',    '234.567.890-92', '1978-07-15', '(11) 95555-4040', 'pedro.santos@email.com',    'Rua do Sol, 321 - São Paulo/SP',         DATE_SUB(NOW(), INTERVAL 40 DAY)),
('Carla Rodrigues', '770.123.456-08', '1995-01-08', '(11) 94444-5050', 'carla.rodrigues@email.com', 'Avenida Paulista, 1000 - São Paulo/SP',  DATE_SUB(NOW(), INTERVAL 12 DAY)),
('Lucas Ferreira',  '102.030.405-70', '2010-09-20', '(11) 93333-6060', 'lucas.ferreira@email.com',  'Rua Verde, 55 - São Paulo/SP',           DATE_SUB(NOW(), INTERVAL 3 DAY));

-- ------------------------------------------------------------
-- DENTISTAS (5)
-- ------------------------------------------------------------
INSERT INTO dentistas (nome, cro, especialidade, telefone, email, ativo) VALUES
('Ana Paula Ferreira', 'CRO-SP 12345', 'Ortodontia',       '(11) 98888-1111', 'ana.ferreira@clinicasorriso.com',    1),
('Roberto Almeida',    'CRO-SP 23456', 'Endodontia',       '(11) 98888-2222', 'roberto.almeida@clinicasorriso.com', 1),
('Camila Nunes',       'CRO-SP 34567', 'Odontopediatria',  '(11) 98888-3333', 'camila.nunes@clinicasorriso.com',    1),
('Fernando Dias',      'CRO-SP 45678', 'Periodontia',      '(11) 98888-4444', 'fernando.dias@clinicasorriso.com',   1),
('Juliana Prado',      'CRO-SP 56789', 'Prótese Dentária', '(11) 98888-5555', 'juliana.prado@clinicasorriso.com',   1);

-- ------------------------------------------------------------
-- PROCEDIMENTOS (6)
-- ------------------------------------------------------------
INSERT INTO procedimentos (nome, descricao, preco, duracao_minutos) VALUES
('Profilaxia (Limpeza)',  'Remoção de placa e cálculo + aplicação de flúor', 150.00, 30),
('Restauração',           'Restauração em resina composta (dente com cárie)', 200.00, 45),
('Tratamento de Canal',   'Endodontia com instrumentação mecanizada',         650.00, 90),
('Extração',              'Remoção simples de dente',                          350.00, 40),
('Clareamento',           'Clareamento dental a laser',                        800.00, 60),
('Aplicação de Flúor',    'Aplicação tópica de flúor (prevenção)',             120.00, 20);

-- ------------------------------------------------------------
-- CONSULTAS (16)
-- Histórico, hoje, próximas e uma cancelada.
-- ------------------------------------------------------------
INSERT INTO consultas (paciente_id, dentista_id, procedimento_id, data_hora, status, observacoes) VALUES
-- Histórico (últimos meses, para o gráfico de receita)
(1, 1, 1, DATE_SUB(NOW(), INTERVAL 95 DAY), 'concluida', 'Paciente sem queixas.'),
(2, 2, 3, DATE_SUB(NOW(), INTERVAL 70 DAY), 'concluida', 'Canal do dente 36 finalizado.'),
(3, 3, 6, DATE_SUB(NOW(), INTERVAL 45 DAY), 'concluida', 'Aplicação sem intercorrências.'),
(4, 4, 4, DATE_SUB(NOW(), INTERVAL 30 DAY), 'concluida', 'Extração do dente 48.'),
(5, 1, 5, DATE_SUB(NOW(), INTERVAL 18 DAY), 'concluida', 'Avaliação prévia do clareamento.'),
(6, 3, 1, DATE_SUB(NOW(), INTERVAL 9 DAY),  'concluida', 'Retorno preventivo.'),

-- Cancelada
(1, 5, 2, DATE_SUB(NOW(), INTERVAL 12 DAY), 'cancelada', 'Paciente desmarcou por telefone.'),

-- Hoje
(2, 4, 2, TIMESTAMP(CURDATE(), '08:30:00'), 'concluida', 'Restauração do dente 26.'),
(3, 2, 3, TIMESTAMP(CURDATE(), '10:00:00'), 'confirmada', 'Paciente confirmou por telefone.'),
(4, 1, 1, TIMESTAMP(CURDATE(), '14:00:00'), 'agendada',   'Limpeza de rotina.'),
(5, 3, 6, TIMESTAMP(CURDATE(), '16:30:00'), 'agendada',   'Aplicação de flúor.'),

-- Próximas
(6, 5, 2, DATE_ADD(TIMESTAMP(CURDATE(), '09:00:00'), INTERVAL 1 DAY),  'agendada',   'Restauração do dente 11.'),
(1, 1, 5, DATE_ADD(TIMESTAMP(CURDATE(), '14:30:00'), INTERVAL 2 DAY),  'confirmada', 'Segunda sessão de clareamento.'),
(2, 2, 3, DATE_ADD(TIMESTAMP(CURDATE(), '11:00:00'), INTERVAL 4 DAY),  'agendada',   'Início do tratamento de canal.'),
(3, 4, 4, DATE_ADD(TIMESTAMP(CURDATE(), '15:00:00'), INTERVAL 7 DAY),  'agendada',   'Avaliação para extração.'),
(4, 5, 2, DATE_ADD(TIMESTAMP(CURDATE(), '10:30:00'), INTERVAL 10 DAY), 'agendada',   'Restauração do dente 37.');

SELECT 'Dados de demonstração inseridos. Login: admin / senha123' AS resultado;
