/* ==========================================================
        PARSER DE FICHA — SEM IA / SEM GEMINI
========================================================== */

/*
Aceita fichas com campos do tipo:

Nome:
Idade:
Personalidade:
História:
Contexto atual:
Habilidades:
Fraquezas:
Relacionamentos:
Clubes:
Objetivos:
Extra:

Também tenta reconhecer variações como:
Nome do personagem, Lore, História/Lore,
Afiliacoes, Grupos, Organizacoes, etc.
*/

/* ==========================================================
                         CAMPOS
========================================================== */

const FIELD_ALIASES = {
  character_name: [
    "nome",
    "nome do personagem",
    "personagem",
    "character",
    "character name"
  ],

  age: [
    "idade",
    "age"
  ],

  personality: [
    "personalidade",
    "personalidade do personagem",
    "jeito",
    "comportamento"
  ],

  history: [
    "historia",
    "história",
    "lore",
    "historia lore",
    "história lore",
    "historia / lore",
    "história / lore",
    "passado",
    "backstory"
  ],

  current_context: [
    "contexto atual",
    "situacao atual",
    "situação atual",
    "momento atual",
    "estado atual"
  ],

  skills: [
    "habilidades",
    "habilidade",
    "skills",
    "talentos",
    "aptidoes",
    "aptidões"
  ],

  weaknesses: [
    "fraquezas",
    "fraqueza",
    "weaknesses",
    "pontos fracos",
    "defeitos"
  ],

  relationships: [
    "relacionamentos",
    "relacoes",
    "relações",
    "amigos",
    "amizades",
    "rivalidades",
    "rivais",
    "familia",
    "família",
    "laços",
    "lacos"
  ],

  affiliations: [
    "afiliacoes",
    "afiliações",
    "afiliacao",
    "afiliação",
    "clubes",
    "clube",
    "grupos",
    "grupo",
    "organizacoes",
    "organizações",
    "organizacao",
    "organização",
    "faccoes",
    "facções",
    "faccao",
    "facção"
  ],

  goals: [
    "objetivos",
    "objetivo",
    "metas",
    "meta",
    "ambicoes",
    "ambições",
    "ambicao",
    "ambição"
  ],

  extra: [
    "extra",
    "extras",
    "observacoes",
    "observações",
    "informacoes extras",
    "informações extras",
    "outros"
  ]
};

const FIELD_LIMITS = {
  character_name: 100,
  age: 50,
  personality: 1000,
  history: 2000,
  current_context: 1500,
  skills: 1200,
  weaknesses: 1200,
  relationships: 1800,
  affiliations: 1200,
  goals: 1200,
  extra: 2000
};

/* ==========================================================
                         HELPERS
========================================================== */

function cleanText(
  value,
  max = 1000
) {
  return String(
    value ??
    ""
  )
    .replace(
      /\r/g,
      ""
    )
    .replace(
      /\u200b/g,
      ""
    )
    .trim()
    .slice(
      0,
      max
    );
}

function normalizeLabel(
  value
) {
  return String(
    value ??
    ""
  )
    .normalize(
      "NFD"
    )
    .replace(
      /[\u0300-\u036f]/g,
      ""
    )
    .toLowerCase()
    .replace(
      /[*_~`>#|[\](){}]/g,
      " "
    )
    .replace(
      /[^\p{L}\p{N}\s/+-]/gu,
      " "
    )
    .replace(
      /\s+/g,
      " "
    )
    .trim();
}

function aliasToField(
  label
) {
  const normalized =
    normalizeLabel(
      label
    );

  if (
    !normalized
  ) {
    return null;
  }

  for (
    const [
      field,
      aliases
    ]
    of Object.entries(
      FIELD_ALIASES
    )
  ) {
    if (
      aliases.some(
        alias =>
          normalizeLabel(
            alias
          ) ===
          normalized
      )
    ) {
      return field;
    }
  }

  return null;
}

function stripDecorations(
  line
) {
  return String(
    line ??
    ""
  )
    .replace(
      /^\s*[-•▪◦]\s*/,
      ""
    )
    .replace(
      /^\s*#{1,6}\s*/,
      ""
    )
    .replace(
      /^\s*>\s*/,
      ""
    )
    .replace(
      /^\s*[*_]{1,3}/,
      ""
    )
    .replace(
      /[*_]{1,3}\s*$/,
      ""
    )
    .trim();
}

function parseFieldLine(
  rawLine
) {
  const line =
    stripDecorations(
      rawLine
    );

  if (
    !line
  ) {
    return null;
  }

  /*
  Exemplo:
  Nome: Loki
  **Nome:** Loki
  Idade - 17
  */
  const separatorMatch =
    line.match(
      /^(.{1,80}?)(?:\s*[:：]\s*|\s+-\s+)(.*)$/
    );

  if (
    separatorMatch
  ) {
    const field =
      aliasToField(
        separatorMatch[1]
      );

    if (
      field
    ) {
      return {
        field,
        inlineValue:
          separatorMatch[2]?.trim() ||
          ""
      };
    }
  }

  /*
  Exemplo:
  ### Personalidade
  Personalidade
  */
  const field =
    aliasToField(
      line
    );

  if (
    field
  ) {
    return {
      field,
      inlineValue:
        ""
    };
  }

  return null;
}

function fallbackCharacterName(
  threadName,
  authorName
) {
  let name =
    cleanText(
      threadName,
      100
    );

  /*
  Remove alguns prefixos comuns de título de fórum.
  */
  name =
    name
      .replace(
        /^\s*[🎭👤📋📝]+\s*/u,
        ""
      )
      .replace(
        /^\s*(ficha|personagem)\s*[-:•|]\s*/i,
        ""
      )
      .trim();

  if (
    name
  ) {
    return name;
  }

  return cleanText(
    authorName,
    100
  );
}

/* ==========================================================
                    EXTRAÇÃO DOS CAMPOS
========================================================== */

function extractFields(
  raw
) {
  const lines =
    String(
      raw ||
      ""
    )
      .replace(
        /\r/g,
        ""
      )
      .split(
        "\n"
      );

  const result = {
    character_name:
      "",
    age:
      "",
    personality:
      "",
    history:
      "",
    current_context:
      "",
    skills:
      "",
    weaknesses:
      "",
    relationships:
      "",
    affiliations:
      "",
    goals:
      "",
    extra:
      ""
  };

  let currentField =
    null;

  const buffers = {};

  for (
    const field
    of Object.keys(
      result
    )
  ) {
    buffers[field] = [];
  }

  for (
    const rawLine
    of lines
  ) {
    const detected =
      parseFieldLine(
        rawLine
      );

    if (
      detected
    ) {
      currentField =
        detected.field;

      if (
        detected.inlineValue
      ) {
        buffers[
          currentField
        ].push(
          detected.inlineValue
        );
      }

      continue;
    }

    if (
      !currentField
    ) {
      continue;
    }

    /*
    Ignora linhas puramente decorativas.
    */
    const trimmed =
      String(
        rawLine ||
        ""
      ).trim();

    if (
      /^[-_=━─—•·]{3,}$/.test(
        trimmed
      )
    ) {
      continue;
    }

    buffers[
      currentField
    ].push(
      rawLine
    );
  }

  for (
    const field
    of Object.keys(
      result
    )
  ) {
    const joined =
      buffers[
        field
      ]
        .join(
          "\n"
        )
        .replace(
          /^\s+|\s+$/g,
          ""
        )
        .replace(
          /\n{3,}/g,
          "\n\n"
        );

    result[field] =
      cleanText(
        joined,
        FIELD_LIMITS[
          field
        ] ||
        1000
      );
  }

  return result;
}

/* ==========================================================
                 NORMALIZAÇÃO DE RESULTADO
========================================================== */

function normalizeProfile(
  parsed,
  {
    threadName =
      "",
    authorName =
      ""
  } = {}
) {
  const fallbackName =
    fallbackCharacterName(
      threadName,
      authorName
    );

  return {
    character_name:
      cleanText(
        parsed?.character_name ||
        fallbackName ||
        "Personagem sem nome informado",
        FIELD_LIMITS
          .character_name
      ),

    age:
      cleanText(
        parsed?.age,
        FIELD_LIMITS.age
      ),

    personality:
      cleanText(
        parsed?.personality,
        FIELD_LIMITS
          .personality
      ),

    history:
      cleanText(
        parsed?.history,
        FIELD_LIMITS.history
      ),

    current_context:
      cleanText(
        parsed?.current_context,
        FIELD_LIMITS
          .current_context
      ),

    skills:
      cleanText(
        parsed?.skills,
        FIELD_LIMITS.skills
      ),

    weaknesses:
      cleanText(
        parsed?.weaknesses,
        FIELD_LIMITS
          .weaknesses
      ),

    relationships:
      cleanText(
        parsed?.relationships,
        FIELD_LIMITS
          .relationships
      ),

    affiliations:
      cleanText(
        parsed?.affiliations,
        FIELD_LIMITS
          .affiliations
      ),

    goals:
      cleanText(
        parsed?.goals,
        FIELD_LIMITS.goals
      ),

    extra:
      cleanText(
        parsed?.extra,
        FIELD_LIMITS.extra
      )
  };
}

/* ==========================================================
                  PARSER PRINCIPAL
========================================================== */

async function parseCharacterSheet({
  rawText = "",
  text = "",
  threadName = "",
  authorName = ""
} = {}) {
  const raw =
    cleanText(
      rawText ||
      text,
      30000
    );

  if (
    !raw
  ) {
    throw new Error(
      "A ficha não possui texto para analisar."
    );
  }

  const parsed =
    extractFields(
      raw
    );

  return normalizeProfile(
    parsed,
    {
      threadName,
      authorName
    }
  );
}

/* ==========================================================
                         EXPORTS
========================================================== */

module.exports = {
  FIELD_ALIASES,
  parseCharacterSheet,
  normalizeProfile
};
