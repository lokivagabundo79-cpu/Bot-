const {
  SlashCommandBuilder,
  EmbedBuilder,
  MessageFlags
} = require("discord.js");

const crypto = require("node:crypto");

const {
  getRoleId
} = require("../utils/guild-customization");

/* ==========================================================
                       CONFIGURAÇÃO
========================================================== */

const BENCA_ROLE_ID = null;
const SAKURA_COLOR = 0xFCD1D7;

const BENCA_IMAGE_URL =
  "https://i.pinimg.com/736x/66/db/43/66db4377588997fe8951d78d26c7065c.jpg";

/* ==========================================================
                        BÊNÇÃOS
========================================================== */

const BENCAOS = [
  {
    emoji: "🫵",
    titulo: "O UNIVERSO TE DEVE UMA",
    efeitoEmoji: "💫",
    efeito:
      "Que toda vez que a vida te der uma sequência absurda de azar, um acontecimento aleatório compense exatamente 1% do prejuízo.",
    nivel: "🟠 Bênção considerável",
    duracao: "até você perceber que ainda está ferrado"
  },

  {
    emoji: "🥱",
    titulo: "ENERGIA DE PROTAGONISTA",
    efeitoEmoji: "⚡",
    efeito:
      "Que você acorde cinco minutos antes do despertador e se sinta superior por isso.",
    nivel: "🟠 Bênção moderada",
    duracao: "até o despertador tocar"
  },

  {
    emoji: "🧍‍♂️",
    titulo: "NÃO ERA VOCÊ",
    efeitoEmoji: "💀",
    efeito:
      'Que toda vez que alguém disser "quem fez isso?", você esteja completamente inocente.',
    nivel: "🟣 Bênção rara",
    duracao: "até descobrirem"
  },

  {
    emoji: "🥶",
    titulo: "AR-CONDICIONADO DIVINO",
    efeitoEmoji: "❄️",
    efeito:
      "Que você sempre encontre o lado gelado do travesseiro.",
    nivel: "🔵 Bênção considerável",
    duracao: "até virar de lado"
  },

  {
    emoji: "👀",
    titulo: "VISUALIZADO E RESPONDIDO",
    efeitoEmoji: "📱",
    efeito:
      "Que toda mensagem enviada por você seja respondida antes de você começar a criar 17 teorias sobre o motivo do vácuo.",
    nivel: "🔴 Bênção lendária",
    duracao: 'até aparecer "visualizado"'
  },

  {
    emoji: "🧼",
    titulo: "FOI POUPADO PELO SABONETE",
    efeitoEmoji: "🧼",
    efeito:
      "Que o sabonete nunca caia no chão quando você estiver usando banheiro público.",
    nivel: "🔴 Bênção suprema",
    duracao: "até o sabonete ficar pequeno demais"
  },

  {
    emoji: "🪙",
    titulo: "PIX CELESTIAL",
    efeitoEmoji: "💸",
    efeito:
      "Que você encontre R$5 na sua própria roupa toda vez que estiver precisando muito.",
    nivel: "🔵 Bênção considerável",
    duracao: "até você gastar R$6"
  },

  {
    emoji: "🗣️",
    titulo: "ARGUMENTO VENCEDOR",
    efeitoEmoji: "🧠",
    efeito:
      "Que três horas depois da discussão, você finalmente pense na resposta perfeita.",
    nivel: "🟢 Bênção inútil",
    duracao: "permanente, infelizmente"
  },

  {
    emoji: "🎧",
    titulo: "FOI PROTEGIDO PELO BLUETOOTH",
    efeitoEmoji: "🎧",
    efeito:
      "Que seu fone conecte de primeira, sem você precisar desligar, ligar, rezar ou ameaçar jogar no chão.",
    nivel: "🔴 Bênção lendária",
    duracao: "até o Bluetooth decidir ter personalidade"
  },

  {
    emoji: "📱",
    titulo: "FOI ABENÇOADO PELO 1%",
    efeitoEmoji: "🔋",
    efeito:
      "Que seu celular sempre dure exatamente o suficiente para você terminar o que está fazendo antes de morrer.",
    nivel: "🔵 Bênção considerável",
    duracao: 'até você falar "tem carregador aí?"'
  },

  {
    emoji: "💗",
    titulo: "FOI TOCADO PELO AMOR",
    efeitoEmoji: "💗",
    efeito:
      "Que toda pessoa que você encontrar veja primeiro o seu melhor lado.",
    nivel: "🔵 Bênção considerável",
    duracao: "até alguém se apaixonar"
  },

  {
    emoji: "🎲",
    titulo: "FOI ABENÇOADO PELO ACASO",
    efeitoEmoji: "🎲",
    efeito:
      "Que toda vez que você depender da sorte, o universo trapaceie discretamente a seu favor.",
    nivel: "🟣 Bênção rara",
    duracao: "até tirar o pior resultado possível"
  },

  {
    emoji: "✨",
    titulo: "FOI FAVORECIDO",
    efeitoEmoji: "🪽",
    efeito:
      "Que quando tudo parecer perdido, uma oportunidade apareça exatamente onde você menos esperava.",
    nivel: "🔵 Bênção considerável",
    duracao: "até a próxima grande oportunidade"
  },

  {
    emoji: "✨",
    titulo: "FOI ABENÇOADO",
    efeitoEmoji: "🍀",
    efeito:
      'Que toda vez que você pensar "isso vai dar merda", alguma coisa inexplicavelmente dê certo.',
    nivel: "🟢 Bênção leve",
    duracao: 'até você dizer "não é possível"'
  },

  {
    emoji: "💗",
    titulo: "FOI TOCADO PELO AMOR",
    efeitoEmoji: "💗",
    efeito:
      "Que por onde você passar, alguém sempre ache você minimamente interessante.",
    nivel: "🟣 Bênção romântica",
    duracao: 'até você mandar "oi" e estragar tudo'
  },

  {
    emoji: "💞",
    titulo: "FOI ESCOLHIDO PELO CUPIDO",
    efeitoEmoji: "💘",
    efeito:
      "Que aquela pessoa que você acha bonita olhe para você por pelo menos 2 segundos.",
    nivel: "🟢 Bênção questionável",
    duracao: "2 segundos"
  },

  {
    emoji: "🌹",
    titulo: "FOI LEMBRADO COM CARINHO",
    efeitoEmoji: "🌹",
    efeito:
      "Que alguém pense em você sem você precisar mandar mensagem primeiro.",
    nivel: "🔵 Bênção considerável",
    duracao: "até a pessoa lembrar que você existe"
  },

  {
    emoji: "🥔",
    titulo: "FOI ABENÇOADO PELA BATATA",
    efeitoEmoji: "🥔",
    efeito:
      "Que você sempre encontre uma batata frita solitária no fundo da embalagem.",
    nivel: "🟢 Absolutamente inútil",
    duracao: "até alguém pedir"
  },

  {
    emoji: "🧿",
    titulo: "VOCÊ NÃO FOI PANELADO",
    efeitoEmoji: "🧿",
    efeito:
      "Que você seja convidado, incluído e lembrado, mesmo quando claramente existe uma panelinha acontecendo.",
    nivel: "🔴 Bênção lendária",
    duracao: "até criarem outra panelinha"
  },

  {
    emoji: "🧴",
    titulo: "FOI ABENÇOADO PELO SHAMPOO",
    efeitoEmoji: "🧴",
    efeito:
      "Que você nunca mais aperte o frasco achando que acabou e descubra que ainda tinha 73% lá dentro.",
    nivel: "🟢 Bênção questionável",
    duracao: "até o frasco realmente acabar"
  },

  {
    emoji: "🗣️",
    titulo: 'FOI ABENÇOADO PELO "KKKK"',
    efeitoEmoji: "🗣️",
    efeito:
      "Que pelo menos uma pessoa finja que sua piada foi engraçada.",
    nivel: "🟢 Bênção de misericórdia",
    duracao: "uma piada"
  },

  {
    emoji: "🧠",
    titulo: "FOI ABENÇOADO PELA MEMÓRIA",
    efeitoEmoji: "🧠",
    efeito:
      "Que você lembre por que entrou em um cômodo... 30% das vezes.",
    nivel: "🟢 Bênção parcial",
    duracao: "enquanto lembrar"
  }
];

/* ==========================================================
                         HELPERS
========================================================== */

function bencaRoleId(guildId) {
  return getRoleId(
    guildId,
    "blessing_manager",
    BENCA_ROLE_ID
  );
}

function hasBencaRole(member) {
  const roleId = bencaRoleId(
    member?.guild?.id
  );

  return Boolean(
    roleId &&
    member?.roles?.cache?.has(
      roleId
    )
  );
}

function randomBencao() {
  const index =
    crypto.randomInt(
      0,
      BENCAOS.length
    );

  return BENCAOS[index];
}

/* ==========================================================
                         COMANDO
========================================================== */

const data =
  new SlashCommandBuilder()
    .setName("bença")
    .setDescription(
      "Concede uma BENÇA aleatória para alguém."
    )

    .addUserOption(
      option =>
        option
          .setName("usuario")
          .setDescription(
            "Pessoa que receberá a bênção."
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

  if (
    !hasBencaRole(
      interaction.member
    )
  ) {
    return interaction.reply({
      content:
        `❌ Apenas quem possui o cargo <@&${bencaRoleId(interaction.guildId)}> pode conceder bênçãos.`,
      flags:
        MessageFlags.Ephemeral,
      allowedMentions: {
        parse: []
      }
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
        "❌ Bots não podem receber bênçãos.",
      flags:
        MessageFlags.Ephemeral
    });
  }

  const bencao =
    randomBencao();

  const embed =
    new EmbedBuilder()
      .setColor(
        SAKURA_COLOR
      )
      .setTitle(
        `${bencao.emoji}・${user.username.toUpperCase()} ${bencao.titulo}`
      )
      .setDescription(
        [
          `${bencao.efeitoEmoji} ${bencao.efeito}`,
          "",
          "━━━━━━━━━━━━━━━━━━━━",
          `🧿 **Nível da bênção:** ${bencao.nivel}`,
          `⌛ **Duração:** ${bencao.duracao}`
        ].join("\n")
      )
      .setImage(
        BENCA_IMAGE_URL
      )
      .setFooter({
        text:
          `GAKURAN RP: IMPACT BR • Bênção concedida por ${interaction.user.username}`
      })
      .setTimestamp();

  return interaction.reply({
    content:
      `${bencao.emoji} ${user}`,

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
