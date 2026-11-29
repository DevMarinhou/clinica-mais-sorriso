'use strict';

const db = require('./db');

/**
 * Verifica se o horário escolhido sobrepõe outra consulta ativa.
 * Leva em conta a duração do procedimento novo e a duração de cada
 * consulta já existente. Consultas canceladas liberam o horário.
 */
async function verificarConflitos({ dentistaId, pacienteId, dataHora, procedimentoId, ignorarId = 0 }) {
  const procedimento = await db.queryOne(
    'SELECT id, nome, duracao_minutos, preco FROM procedimentos WHERE id = ? LIMIT 1',
    [procedimentoId]
  );

  if (!procedimento) {
    return { procedimento: null, dentista: [], paciente: [] };
  }

  const duracao = Number(procedimento.duracao_minutos);

  const sql = `
    SELECT c.id, c.data_hora, c.status,
           p.nome AS paciente, d.nome AS dentista, pr.nome AS procedimento,
           pr.duracao_minutos
      FROM consultas c
      JOIN pacientes p ON p.id = c.paciente_id
      JOIN dentistas d ON d.id = c.dentista_id
      JOIN procedimentos pr ON pr.id = c.procedimento_id
     WHERE c.status <> 'cancelada'
       AND c.id <> ?
       AND c.dentista_id = ?
       AND c.data_hora < DATE_ADD(?, INTERVAL ? MINUTE)
       AND DATE_ADD(c.data_hora, INTERVAL pr.duracao_minutos MINUTE) > ?
     ORDER BY c.data_hora
     LIMIT 5`;

  const sqlPaciente = `
    SELECT c.id, c.data_hora, c.status,
           p.nome AS paciente, d.nome AS dentista, pr.nome AS procedimento,
           pr.duracao_minutos
      FROM consultas c
      JOIN pacientes p ON p.id = c.paciente_id
      JOIN dentistas d ON d.id = c.dentista_id
      JOIN procedimentos pr ON pr.id = c.procedimento_id
     WHERE c.status <> 'cancelada'
       AND c.id <> ?
       AND c.paciente_id = ?
       AND c.data_hora < DATE_ADD(?, INTERVAL ? MINUTE)
       AND DATE_ADD(c.data_hora, INTERVAL pr.duracao_minutos MINUTE) > ?
     ORDER BY c.data_hora
     LIMIT 5`;

  const [dentista, paciente] = await Promise.all([
    db.query(sql, [ignorarId, dentistaId, dataHora, duracao, dataHora]),
    db.query(sqlPaciente, [ignorarId, pacienteId, dataHora, duracao, dataHora])
  ]);

  return { procedimento, dentista, paciente };
}

module.exports = { verificarConflitos };
