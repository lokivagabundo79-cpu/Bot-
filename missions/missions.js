/*
==========================================================
                  CATÁLOGO DE MISSÕES
==========================================================
*/

module.exports = [

  {
    id:
      "aluno_exemplar",

    name:
      "Aluno Exemplar",

    emoji:
      "🎓",

    description:
      "Consiga 50 pontos escolares.",

    stat:
      "school_points",

    goal:
      50,

    reward: {
      type:
        "escolar",

      amount:
        15
    }
  },


  {
    id:
      "encrenqueiro",

    name:
      "Encrenqueiro",

    emoji:
      "💀",

    description:
      "Consiga 30 pontos de delinquente.",

    stat:
      "delinquent_points",

    goal:
      30,

    reward: {
      type:
        "criminal",

      amount:
        15
    }
  },


  {
    id:
      "criador",

    name:
      "Criador",

    emoji:
      "📸",

    description:
      "Faça 5 publicações no Kurogram.",

    stat:
      "kurogram_posts",

    goal:
      5,

    reward: {
      type:
        "popularidade",

      amount:
        10
    }
  },


  {
    id:
      "influencer",

    name:
      "Influencer",

    emoji:
      "🔥",

    description:
      "Consiga 25 seguidores no Kurogram.",

    stat:
      "kurogram_followers",

    goal:
      25,

    reward: {
      type:
        "popularidade",

      amount:
        15
    }
  },


  {
    id:
      "viralizou",

    name:
      "Viralizou",

    emoji:
      "💗",

    description:
      "Consiga 50 likes recebidos no Kurogram.",

    stat:
      "kurogram_likes",

    goal:
      50,

    reward: {
      type:
        "popularidade",

      amount:
        20
    }
  }

];