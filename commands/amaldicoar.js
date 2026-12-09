const {
  SlashCommandBuilder,
  EmbedBuilder,
  MessageFlags
} = require("discord.js");

const crypto = require("node:crypto");

/* ==========================================================
                       CONFIGURAÇÃO
========================================================== */

const MALDICAO_COLOR = 0xFCD1D7;

const MALDICAO_IMAGE_URL =
  "https://i.pinimg.com/736x/e2/7d/d8/e27dd8ea2729e072132a2438d54c29f1.jpg";

/* ==========================================================
                        MALDIÇÕES
========================================================== */

const MALDICOES = [
  {
    emoji: "🫵",
    titulo: "TE PANELARAM",
    efeitoEmoji: "🍳",
    efeito:
      "Que toda vez que você tentar entrar numa conversa, o assunto mude exatamente quando você chegar.",
    nivel: "🔴 Panelagem severa",
    duracao: "até criarem outro grupo sem você."
  },

  {
    emoji: "📱",
    titulo: "VISUALIZADO E IGNORADO",
    efeitoEmoji: "👁️",
    efeito:
      "Que suas mensagens sejam vistas em 3 segundos e respondidas somente 7 horas depois com um “kkkk”.",
    nivel: "🟠 Humilhação moderada",
    duracao: "até você parar de mandar “??”."
  },

  {
    emoji: "💔",
    titulo: "VAI SE APAIXONAR PRIMEIRO",
    efeitoEmoji: "🥀",
    efeito:
      "Que você encontre alguém perfeito, crie expectativa, imagine casamento… e a pessoa te chame de “mano”.",
    nivel: "🔴 Dano emocional crítico",
    duracao: "até superar (não vai)."
  },

  {
    emoji: "🧍",
    titulo: "SOBROU NO GRUPO",
    efeitoEmoji: "👥",
    efeito:
      "Que toda atividade em dupla tenha número ímpar e adivinha quem vai ficar sozinho.",
    nivel: "🟠 Exclusão social",
    duracao: "até alguém sentir pena."
  },

  {
    emoji: "🗣️",
    titulo: "PIADA SEM RISADA",
    efeitoEmoji: "🦗",
    efeito:
      "Que toda piada sua seja seguida por exatamente 4 segundos de silêncio constrangedor.",
    nivel: "🟡 Vergonha pública",
    duracao: "até você aprender a ficar quieto."
  },

  {
    emoji: "🍕",
    titulo: "CHEGOU TARDE",
    efeitoEmoji: "📦",
    efeito:
      "Que toda vez que tiver comida grátis, sobremesa ou evento bom, você chegue exatamente quando acabar.",
    nivel: "🟠 Fome espiritual",
    duracao: "indeterminada."
  },

  {
    emoji: "😴",
    titulo: "SONO DESREGULADO",
    efeitoEmoji: "🌙",
    efeito:
      "Que você fique com sono o dia inteiro e, quando finalmente deitar, lembre de todas as vergonhas que passou desde 2017.",
    nivel: "🔴 Insônia lendária",
    duracao: "até 04:37."
  },

  {
    emoji: "🎧",
    titulo: "FONE SEM BATERIA",
    efeitoEmoji: "🔋",
    efeito:
      "Que seu fone descarregue exatamente na melhor parte da música.",
    nivel: "🟡 Inconveniência absurda",
    duracao: "enquanto estiver longe do carregador."
  },

  {
    emoji: "💸",
    titulo: "DINHEIRO EVAPORANDO",
    efeitoEmoji: "🧾",
    efeito:
      "Que sempre que cair dinheiro na sua conta apareça uma despesa misteriosa cinco minutos depois.",
    nivel: "🔴 CLT ancestral",
    duracao: "até o próximo pagamento."
  },

  {
    emoji: "❤️",
    titulo: "ELA É SÓ SIMPÁTICA",
    efeitoEmoji: "🤡",
    efeito:
      "Que você confunda educação com flerte e descubra tarde demais que ela trata todo mundo assim.",
    nivel: "🔴 Ilusão máxima",
    duracao: "até apagar as conversas."
  },

  {
    emoji: "📸",
    titulo: "SAIU FEIO NA FOTO",
    efeitoEmoji: "🤳",
    efeito:
      "Que na única foto boa do grupo você esteja piscando, olhando pro lado ou parecendo procurado pela polícia.",
    nivel: "🟠 Crime estético",
    duracao: "até trocarem a foto do grupo."
  },

  {
    emoji: "🎮",
    titulo: "O LAG ESCOLHEU VOCÊ",
    efeitoEmoji: "📶",
    efeito:
      "Que sua internet fique perfeita o dia inteiro e comece a travar exatamente quando você entrar em combate.",
    nivel: "🔴 Rage garantido",
    duracao: "até você culpar o servidor."
  },

  {
    emoji: "👑",
    titulo: "VAI TER UM DIA DE PRINCESA COM O LOKI",
    efeitoEmoji: "💅",
    efeito:
      "Você foi amaldiçoado a passar um dia inteiro sendo tratado como princesa pelo Loki. Vai ter mimo, atenção, elogio, passeio e provavelmente alguma situação extremamente vergonhosa no meio.",
    nivel: "💗 Perigosamente fofo",
    duracao: "24 horas de pura humilhação romântica",
    colateral: "risco de gostar e pedir outro dia."
  },

  {
    emoji: "🌿",
    titulo: "SESSÃO DO ZARKOV",
    efeitoEmoji: "💨",
    efeito:
      "Você foi amaldiçoado a passar uma sessão com o Zarkov, e ele vai chegar preparado pra transformar a conversa em puro caos.",
    nivel: "🟢 Confusão coletiva",
    duracao: "até alguém esquecer qual era o assunto",
    colateral: "fome absurda e risada sem motivo."
  },

  {
    emoji: "🗣️",
    titulo: "NATSU NÃO VAI CALAR A BOCA",
    efeitoEmoji: "📢",
    efeito:
      "Você foi amaldiçoado a passar 24 horas inteiras com o Natsu falando sem parar com você. Não importa se você responder, ignorar, dormir ou fingir desmaio: ele vai continuar.",
    nivel: "🔴 Tortura auditiva extrema",
    duracao: "24 horas exatas",
    colateral:
      "você começa a ouvir a voz dele mesmo quando ele finalmente fica quieto."
  },

  {
    emoji: "😈",
    titulo: "A KEYRA VAI ACABAR COM SEU SOSSEGO",
    efeitoEmoji: "💀",
    efeito:
      "Você foi amaldiçoado a passar 24 horas na mira da Keyra. Ela vai te perseguir, te provocar, te constranger e não vai deixar você ter um minuto de sossego.",
    nivel: "🔴 Perseguição insuportável",
    duracao: "24 horas",
    colateral:
      "vontade de bloquear a Keyra em todas as dimensões."
  },

  {
    emoji: "🔪",
    titulo: "A YANDERE DA AYA VAI TE PEGAR",
    efeitoEmoji: "🌸",
    efeito:
      "Você foi amaldiçoado a chamar a atenção da yandere da Aya. Agora ela vai aparecer do nada, te seguir pelos corredores e agir como se vocês tivessem uma história de amor que só existe na cabeça dela.",
    nivel: "🔴 Obsessão preocupante",
    duracao: "até a Aya perder o interesse",
    colateral: "olhar pra trás a cada 5 segundos."
  },

  {
    emoji: "😈",
    titulo: "O YAMA VAI ACABAR COM VOCÊ",
    efeitoEmoji: "💀",
    efeito:
      "Você foi amaldiçoado a cair na mira do Yama. Ele vai te atormentar, te provocar e fazer da sua vida um inferno particular por 24 horas.",
    nivel: "🔴 Perigo máximo",
    duracao: "24 horas",
    colateral: "medo de ouvir “Yama quer falar com você”."
  }
];

/* ==========================================================
                         HELPERS
========================================================== */

function randomMaldicao() {
  const index =
    crypto.randomInt(
      0,
      MALDICOES.length
    );

  return MALDICOES[index];
}

/* ==========================================================
                         COMANDO
========================================================== */

const data =
  new SlashCommandBuilder()
    .setName("amaldicoar")
    .setDescription(
      "Amaldiçoa alguém com uma maldição aleatória."
    )

    .addUserOption(
      option =>
        option
          .setName("usuario")
          .setDescription(
            "Pessoa que receberá a maldição."
          )
          .setRequired(true)
    );

/* ==========================================================
                         EXECUTE
========================================================== */

async function execute(interaction) {
  if (!interaction.guild) {
    return interaction.reply({
      content:
        "❌ Use este comando dentro do servidor.",
      flags:
        MessageFlags.Ephemeral
    });
  }

  const user =
    interaction.options.getUser(
      "usuario",
      true
    );

  if (user.bot) {
    return interaction.reply({
      content:
        "❌ Bots não podem ser amaldiçoados.",
      flags:
        MessageFlags.Ephemeral
    });
  }

  const maldicao =
    randomMaldicao();

  const linhas = [
    `${maldicao.efeitoEmoji} ${maldicao.efeito}`,
    "",
    "━━━━━━━━━━━━━━━━━━━━",
    `☠️ **Nível da maldição:** ${maldicao.nivel}`,
    `⌛ **Duração:** ${maldicao.duracao}`
  ];

  if (maldicao.colateral) {
    linhas.push(
      `⚠️ **Efeito colateral:** ${maldicao.colateral}`
    );
  }

  const embed =
    new EmbedBuilder()
      .setColor(
        MALDICAO_COLOR
      )
      .setTitle(
        `${maldicao.emoji}・${user.username.toUpperCase()} ${maldicao.titulo}`
      )
      .setDescription(
        linhas.join("\n")
      )
      .setImage(
        MALDICAO_IMAGE_URL
      )
      .setFooter({
        text:
          `GAKURAN RP: IMPACT BR • Maldição lançada por ${interaction.user.username}`
      })
      .setTimestamp();

  return interaction.reply({
    content:
      `${maldicao.emoji} ${user}`,

    embeds: [
      embed
    ],

    allowedMentions: {
      users: [
        user.id
      ]
    }
  });
}

module.exports = {
  data,
  execute
};
