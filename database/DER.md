# Modelo de dados — Clínica Mais Sorriso

O banco `clinica_odontologica` mantém o modelo original de **5 tabelas** do projeto
Clínica Odontológica, com chaves estrangeiras, `DECIMAL(10,2)` para valores e
`ENUM` para o status da consulta. O acesso do paciente ao portal usa uma coluna
**opcional** `pacientes.senha` — não foi criada uma sexta tabela.

## Diagrama entidade-relacionamento

```mermaid
erDiagram
    USUARIOS {
        int id PK
        varchar nome_usuario UK
        varchar senha
        varchar nome_completo
        varchar perfil
        tinyint ativo
        datetime criado_em
    }

    PACIENTES {
        int id PK
        varchar nome
        varchar cpf UK
        date data_nascimento
        varchar telefone
        varchar email
        varchar endereco
        varchar senha
        datetime criado_em
    }

    DENTISTAS {
        int id PK
        varchar nome
        varchar cro UK
        varchar especialidade
        varchar telefone
        varchar email
        tinyint ativo
        datetime criado_em
    }

    PROCEDIMENTOS {
        int id PK
        varchar nome
        varchar descricao
        decimal preco
        int duracao_minutos
        datetime criado_em
    }

    CONSULTAS {
        int id PK
        int paciente_id FK
        int dentista_id FK
        int procedimento_id FK
        datetime data_hora
        enum status
        varchar observacoes
        datetime criado_em
    }

    PACIENTES ||--o{ CONSULTAS : "agenda"
    DENTISTAS ||--o{ CONSULTAS : "atende"
    PROCEDIMENTOS ||--o{ CONSULTAS : "realizado"
```

## Tabelas

### `usuarios`

Contas de acesso ao sistema. A senha **nunca** é gravada em texto puro: a coluna
`senha` guarda o hash scrypt no formato `scrypt$<salt>$<hash>`.

| Coluna | Tipo | Restrição |
|---|---|---|
| `id` | `INT` | PK, auto incremento |
| `nome_usuario` | `VARCHAR(50)` | NOT NULL, UNIQUE |
| `senha` | `VARCHAR(255)` | NOT NULL |
| `nome_completo` | `VARCHAR(100)` | NOT NULL |
| `perfil` | `VARCHAR(20)` | NOT NULL, padrão `recepcao` |
| `ativo` | `TINYINT(1)` | NOT NULL, padrão 1 |
| `criado_em` | `DATETIME` | NOT NULL, padrão `CURRENT_TIMESTAMP` |

Perfis usados pela aplicação: `admin`, `recepcao`, `dentista`, `financeiro`.

### `pacientes`

Cadastro de pacientes. O CPF é único e validado nos dígitos verificadores pela
aplicação, além da máscara `000.000.000-00`.

| Coluna | Tipo | Restrição |
|---|---|---|
| `id` | `INT` | PK |
| `nome` | `VARCHAR(100)` | NOT NULL |
| `cpf` | `VARCHAR(14)` | NOT NULL, UNIQUE |
| `data_nascimento` | `DATE` | NOT NULL |
| `telefone` | `VARCHAR(20)` | NULL |
| `email` | `VARCHAR(100)` | NULL |
| `endereco` | `VARCHAR(150)` | NULL |
| `senha` | `VARCHAR(255)` | NULL — hash scrypt do portal |
| `criado_em` | `DATETIME` | NOT NULL |

Quando `senha` é `NULL`, o paciente não consegue entrar no portal. A recepção
define, redefine ou remove esse acesso pela ficha do paciente.

### `dentistas`

Profissionais da clínica. O CRO é único. Dentistas com `ativo = 0` não recebem
novos agendamentos, mas continuam aparecendo no histórico.

| Coluna | Tipo | Restrição |
|---|---|---|
| `id` | `INT` | PK |
| `nome` | `VARCHAR(100)` | NOT NULL |
| `cro` | `VARCHAR(20)` | NOT NULL, UNIQUE |
| `especialidade` | `VARCHAR(60)` | NULL |
| `telefone` | `VARCHAR(20)` | NULL |
| `email` | `VARCHAR(100)` | NULL |
| `ativo` | `TINYINT(1)` | NOT NULL, padrão 1 |
| `criado_em` | `DATETIME` | NOT NULL |

### `procedimentos`

Catálogo de serviços. `preco` usa `DECIMAL(10,2)` para evitar erro de ponto
flutuante em dinheiro. `duracao_minutos` é usada na detecção de conflitos de
agenda e no cálculo do término previsto.

| Coluna | Tipo | Restrição |
|---|---|---|
| `id` | `INT` | PK |
| `nome` | `VARCHAR(80)` | NOT NULL |
| `descricao` | `VARCHAR(200)` | NULL |
| `preco` | `DECIMAL(10,2)` | NOT NULL |
| `duracao_minutos` | `INT` | NOT NULL, padrão 30 |
| `criado_em` | `DATETIME` | NOT NULL |

### `consultas`

Une paciente, dentista e procedimento em um horário. As três chaves estrangeiras
usam `ON DELETE RESTRICT`: um paciente ou dentista com histórico não pode ser
apagado, preservando a integridade dos relatórios.

| Coluna | Tipo | Restrição |
|---|---|---|
| `id` | `INT` | PK |
| `paciente_id` | `INT` | FK → `pacientes.id` |
| `dentista_id` | `INT` | FK → `dentistas.id` |
| `procedimento_id` | `INT` | FK → `procedimentos.id` |
| `data_hora` | `DATETIME` | NOT NULL |
| `status` | `ENUM` | `agendada`, `confirmada`, `em_andamento`, `concluida`, `cancelada` |
| `observacoes` | `VARCHAR(255)` | NULL |
| `criado_em` | `DATETIME` | NOT NULL |

## Regras de negócio

1. **CPF único e válido** — validação dos dois dígitos verificadores no servidor e
   máscara no navegador.
2. **CRO único** — impede cadastro duplicado do mesmo profissional.
3. **Preço em `DECIMAL(10,2)`** — valores monetários sem arredondamento binário.
4. **Conflito de agenda** — ao criar ou editar uma consulta, o sistema verifica
   sobreposição para o **dentista** e para o **paciente**, considerando a duração
   do procedimento novo e a duração de cada consulta existente.
5. **Status** — somente os cinco valores do `ENUM` são aceitos; a aplicação valida
   antes de gravar.
6. **Exclusão protegida** — paciente/dentista/procedimento com consultas vinculadas
   não é excluído (FK `RESTRICT` + mensagem amigável na interface).
7. **Dentista inativo** — não aparece como opção para novos agendamentos.
8. **Histórico** — consultas canceladas liberam o horário para um novo agendamento.
9. **Acesso do paciente** — o portal exige CPF válido e senha scrypt; toda consulta
   é filtrada por `paciente_id`, impedindo acesso ao histórico de outro paciente.
10. **Agendamento público** — cria ou reutiliza o paciente pelo CPF e grava a
    consulta como `agendada`, com a origem registrada em `observacoes`
    (`Solicitação pelo site.` ou `Solicitação pelo portal.`).

## Índices

| Índice | Tabela | Motivo |
|---|---|---|
| `idx_paciente_nome` | `pacientes` | busca por nome |
| `idx_dentista_ativo` | `dentistas` | filtro de profissionais ativos |
| `idx_procedimento_nome` | `procedimentos` | ordenação do catálogo |
| `idx_consulta_data` | `consultas` | agenda e relatórios por período |
| `idx_consulta_status` | `consultas` | filtros por status |
| `idx_consulta_dentista_data` | `consultas` | conflitos e agenda do dentista |
| `idx_consulta_paciente_data` | `consultas` | conflitos e histórico do paciente |
| `idx_usuario_perfil` | `usuarios` | filtros por perfil |
| `idx_usuario_ativo` | `usuarios` | login e listagem |

## Normalização

O modelo está em **3ª forma normal**:

- cada tabela tem chave primária simples;
- todos os atributos são atômicos (nome, telefone e endereço em colunas próprias);
- não há dependência transitiva: o preço e a duração ficam em `procedimentos`, e a
  consulta referencia o procedimento por FK;
- os dados de paciente, dentista e procedimento não são repetidos em `consultas`.

## Como recriar

```bash
mysql -u root -p < database/01_schema.sql
mysql -u root -p < database/00_usuario.sql
mysql -u root -p < database/02_seed.sql
```

Para um banco criado antes do portal do paciente, rode a migração idempotente:

```bash
mysql -u root -p clinica_odontologica < database/03_portal.sql
```

> Em produção, troque a senha de `clinica_app` no `00_usuario.sql` e no `.env` da
> aplicação. O script `01_schema.sql` recria o banco do zero (`DROP DATABASE`), use
> com cuidado em ambientes com dados reais.
