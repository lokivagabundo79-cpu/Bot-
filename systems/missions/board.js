require("dotenv").config({ quiet: true });

const Database =
  require("better-sqlite3");

const fs =
  require("node:fs");

const path =
  require("node:path");

const missionDb =
  require("./database");


/*
==========================================================
                         BANCO
==========================================================
*/

const dataDir =
  path.join(
    __dirname,
    "..",
    "..",
    "data"
  );


if (
  !fs.existsSync(
    dataDir
  )
) {
  fs.mkdirSync(
    dataDir,
    {
      recursive:
        true
    }
  );
}


const dbPath =
  process.env.DATABASE_PATH
    ?
      path.resolve(
        process.env.DATABASE_PATH
      )
    :
      path.join(
        dataDir,
        "pontos.db"
      );


const db =
  new Database(
    dbPath
  );


db.pragma(
  "journal_mode = WAL"
);

db.pragma(
  "busy_timeout = 5000"
);


/*
==========================================================
                    MIGRAÇÃO SEGURA
==========================================================
*/

function ensureColumn(
  tableName,
  columnName,
  definition
) {

  const columns =
    db.prepare(
      `PRAGMA table_info(${tableName})`
    ).all();


  if (
    columns.some(
      column =>
        column.name ===
        columnName
    )
  ) {
    return;
  }


  db.exec(
    `ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${definition}`
  );
}


ensureColumn(
  "manual_missions",
  "difficulty",
  "TEXT NOT NULL DEFAULT 'normal'"
);


ensureColumn(
  "manual_missions",
  "source",
  "TEXT NOT NULL DEFAULT 'manual'"
);


ensureColumn(
  "manual_missions",
  "board_template_id",
  "TEXT"
);


/*
==========================================================
                      CATEGORIAS
==========================================================
*/

const CATEGORIES = {

  estudante: {
    id:
      "estudante",

    name:
      "Estudante",

    emoji:
      "🎓",

    description:
      "Missões ligadas à escola, Grêmio, clubes e vida estudantil."
  },


  crime: {
    id:
      "crime",

    name:
      "Crime",

    emoji:
      "💀",

    description:
      "Missões ligadas ao submundo, contatos e reputação criminal."
  },


  popularidade: {
    id:
      "popularidade",

    name:
      "Popularidade",

    emoji:
      "🔥",

    description:
      "Missões sociais para fazer seu nome circular pela Kurogane."
  }
};


/*
==========================================================
                  QUADRO DE MISSÕES
==========================================================
*/

const MISSIONS = [

  /*
  ========================================================
                         ESTUDANTE
  ========================================================
  */

  {
    id:
      "est_primeiros_passos",

    category:
      "estudante",

    difficulty:
      "easy",

    title:
      "Primeiros Passos",

    description:
      [
        "Ajude um aluno que ainda não conhece bem a escola.",
        "",
        "Apresente pelo menos **dois locais importantes** da Kurogane e ajude essa pessoa a criar uma nova conexão durante o RP."
      ].join("\n"),

    rewardType:
      "escolar",

    rewardAmount:
      5,

    deadlineDays:
      5
  },


  {
    id:
      "est_vida_de_clube",

    category:
      "estudante",

    difficulty:
      "easy",

    title:
      "Vida de Clube",

    description:
      [
        "Visite ou participe da atividade de algum clube da escola.",
        "",
        "Interaja com pelo menos **dois integrantes** e descubra o que aquele clube representa dentro da Kurogane."
      ].join("\n"),

    rewardType:
      "escolar",

    rewardAmount:
      6,

    deadlineDays:
      5
  },


  {
    id:
      "est_olhos_do_gremio",

    category:
      "estudante",

    difficulty:
      "medium",

    title:
      "Olhos do Grêmio",

    description:
      [
        "Descubra algo relevante acontecendo entre os alunos.",
        "",
        "Consiga pelo menos **três informações úteis** através de RP e leve o que descobriu até alguém ligado ao Grêmio."
      ].join("\n"),

    rewardType:
      "escolar",

    rewardAmount:
      10,

    deadlineDays:
      7
  },


  {
    id:
      "est_orgulho_kurogane",

    category:
      "estudante",

    difficulty:
      "hard",

    title:
      "Orgulho da Kurogane",

    description:
      [
        "Crie uma iniciativa que movimente a escola.",
        "",
        "A ação precisa envolver **um clube ou grupo** e pelo menos **quatro outros alunos** durante o RP."
      ].join("\n"),

    rewardType:
      "escolar",

    rewardAmount:
      15,

    deadlineDays:
      7
  },


  /*
  ========================================================
                            CRIME
  ========================================================
  */

  {
    id:
      "crime_primeiro_contato",

    category:
      "crime",

    difficulty:
      "easy",

    title:
      "Primeiro Contato",

    description:
      [
        "Estabeleça contato com alguém que tenha alguma ligação com o submundo.",
        "",
        "O objetivo é conseguir **uma conexão útil** sem simplesmente pedir para entrar no crime."
      ].join("\n"),

    rewardType:
      "criminal",

    rewardAmount:
      5,

    deadlineDays:
      5
  },


  {
    id:
      "crime_entrega",

    category:
      "crime",

    difficulty:
      "medium",

    title:
      "Entrega Sem Perguntas",

    description:
      [
        "Faça uma entrega ou transporte uma informação dentro do RP.",
        "",
        "Você precisa completar a tarefa sem revelar desnecessariamente quem está por trás do pedido."
      ].join("\n"),

    rewardType:
      "criminal",

    rewardAmount:
      8,

    deadlineDays:
      5
  },


  {
    id:
      "crime_divida_de_rua",

    category:
      "crime",

    difficulty:
      "medium",

    title:
      "Dívida de Rua",

    description:
      [
        "Encontre alguém que esteja devendo um favor, informação ou compromisso.",
        "",
        "Resolva a situação através de RP e consiga algo útil em troca."
      ].join("\n"),

    rewardType:
      "criminal",

    rewardAmount:
      10,

    deadlineDays:
      7
  },


  {
    id:
      "crime_nome_submundo",

    category:
      "crime",

    difficulty:
      "hard",

    title:
      "Nome no Submundo",

    description:
      [
        "Construa uma conexão importante com alguém ligado ao mundo criminal.",
        "",
        "Ao final, você precisa ter conseguido **uma informação relevante, um contato ou um favor futuro**."
      ].join("\n"),

    rewardType:
      "criminal",

    rewardAmount:
      15,

    deadlineDays:
      7
  },


  /*
  ========================================================
                       POPULARIDADE
  ========================================================
  */

  {
    id:
      "pop_todo_mundo_viu",

    category:
      "popularidade",

    difficulty:
      "easy",

    title:
      "Todo Mundo Te Viu",

    description:
      [
        "Entre em uma cena social com outros alunos e faça sua presença ser percebida.",
        "",
        "Interaja com pelo menos **três pessoas diferentes** durante o RP."
      ].join("\n"),

    rewardType:
      "popularidade",

    rewardAmount:
      5,

    deadlineDays:
      5
  },


  {
    id:
      "pop_assunto_corredor",

    category:
      "popularidade",

    difficulty:
      "medium",

    title:
      "Assunto do Corredor",

    description:
      [
        "Faça alguma coisa que dê motivo para outras pessoas comentarem sobre você.",
        "",
        "A situação precisa nascer dentro do RP e envolver pelo menos **três personagens**."
      ].join("\n"),

    rewardType:
      "popularidade",

    rewardAmount:
      8,

    deadlineDays:
      5
  },


  {
    id:
      "pop_conexoes",

    category:
      "popularidade",

    difficulty:
      "medium",

    title:
      "Conexões",

    description:
      [
        "Expanda seu círculo social.",
        "",
        "Interaja com pessoas de pelo menos **dois clubes, grupos ou círculos sociais diferentes**."
      ].join("\n"),

    rewardType:
      "popularidade",

    rewardAmount:
      10,

    deadlineDays:
      7
  },


  {
    id:
      "pop_centro_atencoes",

    category:
      "popularidade",

    difficulty:
      "hard",

    title:
      "Centro das Atenções",

    description:
      [
        "Organize ou lidere uma situação social relevante dentro da escola.",
        "",
        "A cena precisa envolver pelo menos **cinco outros personagens** e gerar repercussão dentro do RP."
      ].join("\n"),

    rewardType:
      "popularidade",

    rewardAmount:
      15,

    deadlineDays:
      7
  }

];


/*
==========================================================
                     DIFICULDADES
==========================================================
*/

const DIFFICULTIES = {

  easy: {
    emoji:
      "🟢",

    name:
      "Fácil"
  },

  medium: {
    emoji:
      "🟡",

    name:
      "Média"
  },

  hard: {
    emoji:
      "🔴",

    name:
      "Difícil"
  }
};


/*
==========================================================
                    PEGAR CATEGORIA
==========================================================
*/

function getCategory(
  category
) {

  return (
    CATEGORIES[
      String(
        category ||
        ""
      )
        .toLowerCase()
    ] ||
    null
  );
}


/*
==========================================================
                LISTAR MISSÕES DO QUADRO
==========================================================
*/

function listMissions(
  category =
    null
) {

  if (
    !category
  ) {
    return [
      ...MISSIONS
    ];
  }


  const normalized =
    String(
      category
    )
      .toLowerCase();


  return MISSIONS.filter(
    mission =>
      mission.category ===
      normalized
  );
}


/*
==========================================================
                    PEGAR TEMPLATE
==========================================================
*/

function getMissionTemplate(
  templateId
) {

  return (
    MISSIONS.find(
      mission =>
        mission.id ===
        String(
          templateId
        )
    ) ||
    null
  );
}


/*
==========================================================
                  LABEL DIFICULDADE
==========================================================
*/

function difficultyText(
  difficulty
) {

  const data =
    DIFFICULTIES[
      difficulty
    ] ||
    {
      emoji:
        "⚪",

      name:
        "Normal"
    };


  return (
    `${data.emoji} ${data.name}`
  );
}


/*
==========================================================
           JÁ POSSUI ESSA MISSÃO ATIVA?
==========================================================
*/

function hasActiveBoardMission(
  guildId,
  userId,
  templateId
) {

  const row =
    db.prepare(`
      SELECT id

      FROM manual_missions

      WHERE guild_id = ?
        AND user_id = ?
        AND board_template_id = ?
        AND source = 'board'
        AND status IN (
          'active',
          'pending'
        )

      LIMIT 1
    `).get(

      String(
        guildId
      ),

      String(
        userId
      ),

      String(
        templateId
      )
    );


  return row ||
    null;
}


/*
==========================================================
                     PEGAR MISSÃO
==========================================================
*/

function claimMission({
  guildId,
  userId,
  templateId
}) {

  const template =
    getMissionTemplate(
      templateId
    );


  if (
    !template
  ) {

    return {
      ok:
        false,

      reason:
        "not_found"
    };
  }


  /*
  --------------------------------------------------------
      Não deixa pegar a MESMA missão duas vezes ativa.
  --------------------------------------------------------
  */

  const existing =
    hasActiveBoardMission(
      guildId,
      userId,
      template.id
    );


  if (
    existing
  ) {

    return {
      ok:
        false,

      reason:
        "already_active",

      missionId:
        existing.id
    };
  }


  /*
  --------------------------------------------------------
                        PRAZO
  --------------------------------------------------------
  */

  const dueAt =
    template.deadlineDays
      ?
        Date.now() +
        (
          Number(
            template.deadlineDays
          ) *
          24 *
          60 *
          60 *
          1000
        )
      :
        null;


  /*
  --------------------------------------------------------
                      CRIAR ATIVA
  --------------------------------------------------------
  */

  const mission =
    missionDb.createMission({

      guildId,

      userId,

      title:
        template.title,

      description:
        template.description,

      rewardType:
        template.rewardType,

      rewardAmount:
        template.rewardAmount,

      /*
      O campo é obrigatório no banco.
      Como a missão foi escolhida pelo próprio jogador,
      usamos o próprio usuário como referência interna.
      O visual do quadro não mostrará "passada por".
      */

      assignedBy:
        userId,

      dueAt
    });


  /*
  --------------------------------------------------------
                   MARCAR COMO QUADRO
  --------------------------------------------------------
  */

  db.prepare(`
    UPDATE manual_missions

    SET
      difficulty = ?,
      source = 'board',
      board_template_id = ?,
      accepted_at = ?

    WHERE guild_id = ?
      AND id = ?
  `).run(

    template.difficulty,

    template.id,

    Date.now(),

    String(
      guildId
    ),

    Number(
      mission.id
    )
  );


  return {

    ok:
      true,

    template,

    mission:
      missionDb.getMission(
        guildId,
        mission.id
      )
  };
}


/*
==========================================================
                       EXPORT
==========================================================
*/

module.exports = {

  CATEGORIES,

  DIFFICULTIES,

  getCategory,

  listMissions,

  getMissionTemplate,

  difficultyText,

  hasActiveBoardMission,

  claimMission
};