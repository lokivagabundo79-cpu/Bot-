const {
  SlashCommandBuilder,
  EmbedBuilder,
  MessageFlags,
  PermissionFlagsBits,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle
} = require("discord.js");

const db =
  require("../database");

const plus =
  require(
    "../systems/kurogramplus/database"
  );

const next = require("../systems/kurogram-next/database");
const { canManageSocial } = require("../systems/kurogram-admin/service");


/*
==========================================================
                       CONFIG
==========================================================
*/

const COLOR =
  0xD946EF;


/*
==========================================================
                 PERMISSÃO ADMINISTRADOR
==========================================================
*/

function isAdministrator(
  interaction
) {

  return Boolean(
    interaction.memberPermissions
      ?.has(
        PermissionFlagsBits.Administrator
      )
  );
}


/*
==========================================================
                  TEXTO CURTO DO POST
==========================================================
*/

function shortCaption(
  caption,
  max = 120
) {

  const text =
    String(
      caption || ""
    ).trim();


  if (!text) {
    return "Sem legenda.";
  }


  if (
    text.length <=
    max
  ) {
    return text;
  }


  return (
    text.slice(
      0,
      max - 3
    ) +
    "..."
  );
}


/*
==========================================================
                   PEGAR USERNAME
==========================================================
*/

function getUsername(
  guildId,
  userId
) {

  if (
    typeof db.kurogramGetProfile !==
    "function"
  ) {
    return "usuario";
  }


  const profile =
    db.kurogramGetProfile(
      guildId,
      userId
    );


  return (
    profile?.username ||
    "usuario"
  );
}



function parseWhenInput(raw) {
  const value = String(raw || '').trim();
  const relative = value.match(/^(\d+)\s*([mhd])$/i);
  if (relative) {
    const amount = Number(relative[1]);
    const unit = relative[2].toLowerCase();
    const mult = unit === 'm' ? 60000 : unit === 'h' ? 3600000 : 86400000;
    return Date.now() + amount * mult;
  }
  const normalized = value.replace('T', ' ');
  const m = normalized.match(/^(\d{4})-(\d{2})-(\d{2})(?:\s+(\d{1,2}):(\d{2}))?$/);
  if (!m) return null;
  const date = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4] || 12), Number(m[5] || 0), 0, 0);
  const ts = date.getTime();
  return Number.isFinite(ts) ? ts : null;
}

function pollEmbed(guildId, poll) {
  const total = Math.max(0, Number(poll?.totalVotes || 0));
  const lines = (poll?.options || []).map((option, index) => {
    const votes = Number(option.votes || 0);
    const pct = total ? Math.round((votes / total) * 100) : 0;
    return `${index + 1}. **${option.label}** — ${votes} voto(s) • ${pct}%`;
  });
  return new EmbedBuilder()
    .setColor(COLOR)
    .setTitle(`📊 ${poll?.question || 'Enquete'}`)
    .setDescription(lines.join('\n') || 'Sem opções.')
    .setFooter({ text:`Enquete #${poll?.id || '?'} • ${total} voto(s)` })
    .setTimestamp();
}

function pollRows(poll) {
  const buttons = (poll?.options || []).slice(0, 4).map((option, index) =>
    new ButtonBuilder()
      .setCustomId(`kg2:poll:${poll.id}:${option.option_index}`)
      .setLabel(String(index + 1))
      .setEmoji(['1️⃣','2️⃣','3️⃣','4️⃣'][index])
      .setStyle(ButtonStyle.Secondary)
  );
  return buttons.length ? [new ActionRowBuilder().addComponents(...buttons)] : [];
}

function centralEmbed(guildId, userId) {
  const meta = next.getProfileMeta(guildId, userId);
  const analytics = next.profileAnalytics(guildId, userId, 30);
  const requests = next.getFollowRequests(guildId, userId, 20).length;
  const scheduled = next.listScheduled(guildId, userId, 20).filter(item => item.status === 'pending').length;
  return new EmbedBuilder()
    .setColor(COLOR)
    .setTitle('✦ Central Kurogram 3.0')
    .setDescription([
      `🔒 Perfil: **${meta.privacy === 'private' ? 'Privado' : 'Público'}**`,
      `📨 Pedidos para seguir: **${requests}**`,
      `🗓️ Agendados: **${scheduled}**`,
      `👁️ Visitas ao perfil (30d): **${analytics.profileViews}**`,
      `📈 Visualizações de posts (30d): **${analytics.postViews}**`,
      '',
      'Use os botões para acessar seus recursos. Convites de colaboração também estão em Instagram → convites.'
    ].join('\n'))
    .setFooter({text:'Kurogram 3.0 • Nexora'})
    .setTimestamp();
}

function centralRows() {
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('kg2:requests').setLabel('Pedidos').setEmoji('📨').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId('kg2:wrapped').setLabel('Wrapped').setEmoji('✨').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId('kg2:events').setLabel('Eventos').setEmoji('📅').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId('kg2:event_new').setLabel('Criar evento').setEmoji('➕').setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId('kg2:entities').setLabel('Clubes/Orgs').setEmoji('🏫').setStyle(ButtonStyle.Secondary)
    ),
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('kg2:collabs').setLabel('Colaborações').setEmoji('🤝').setStyle(ButtonStyle.Secondary)
    )
  ];
}

/*
==========================================================
                       COMANDO
==========================================================
*/

module.exports = {

  data:
    new SlashCommandBuilder()

      .setName(
        "kurogramplus"
      )

      .setDescription(
        "Recursos extras da rede social."
      )


      /*
      ======================================================
                         BUSCAR
      ======================================================
      */

      .addSubcommand(
        sub =>
          sub

            .setName(
              "buscar"
            )

            .setDescription(
              "Busca um perfil na rede social."
            )

            .addStringOption(
              option =>
                option

                  .setName(
                    "nome"
                  )

                  .setDescription(
                    "Nome ou @ do perfil."
                  )

                  .setRequired(
                    true
                  )

                  .setMaxLength(
                    50
                  )
            )
      )


      /*
      ======================================================
                        EM ALTA
      ======================================================
      */

      .addSubcommand(
        sub =>
          sub

            .setName(
              "em-alta"
            )

            .setDescription(
              "Mostra publicações populares."
            )
      )


      /*
      ======================================================
                         SALVAR
      ======================================================
      */

      .addSubcommand(
        sub =>
          sub

            .setName(
              "salvar"
            )

            .setDescription(
              "Salva uma publicação."
            )

            .addIntegerOption(
              option =>
                option

                  .setName(
                    "post"
                  )

                  .setDescription(
                    "ID da publicação."
                  )

                  .setRequired(
                    true
                  )

                  .setMinValue(
                    1
                  )
            )
      )


      /*
      ======================================================
                       DESSALVAR
      ======================================================
      */

      .addSubcommand(
        sub =>
          sub

            .setName(
              "dessalvar"
            )

            .setDescription(
              "Remove uma publicação dos salvos."
            )

            .addIntegerOption(
              option =>
                option

                  .setName(
                    "post"
                  )

                  .setDescription(
                    "ID da publicação."
                  )

                  .setRequired(
                    true
                  )

                  .setMinValue(
                    1
                  )
            )
      )


      /*
      ======================================================
                         SALVOS
      ======================================================
      */

      .addSubcommand(
        sub =>
          sub

            .setName(
              "salvos"
            )

            .setDescription(
              "Mostra suas publicações salvas."
            )
      )


      /*
      ======================================================
                     NOTIFICAÇÕES
      ======================================================
      */

      .addSubcommand(
        sub =>
          sub

            .setName(
              "notificacoes"
            )

            .setDescription(
              "Mostra suas notificações da rede social."
            )
      )


      /*
      ======================================================
                          STORY
      ======================================================
      */

      .addSubcommand(
        sub =>
          sub

            .setName(
              "story"
            )

            .setDescription(
              "Publica um Story por 24 horas."
            )

            .addAttachmentOption(
              option =>
                option

                  .setName(
                    "imagem"
                  )

                  .setDescription(
                    "Imagem do Story."
                  )

                  .setRequired(
                    true
                  )
            )

            .addStringOption(
              option =>
                option

                  .setName(
                    "legenda"
                  )

                  .setDescription(
                    "Legenda do Story."
                  )

                  .setRequired(
                    false
                  )

                  .setMaxLength(
                    500
                  )
            )
      )


      /*
      ======================================================
                         STORIES
      ======================================================
      */

      .addSubcommand(
        sub =>
          sub

            .setName(
              "stories"
            )

            .setDescription(
              "Mostra os Stories ativos."
            )
      )


      /*
      ======================================================
                        VERIFICAR
      ======================================================
      */

      .addSubcommand(
        sub =>
          sub

            .setName(
              "verificar"
            )

            .setDescription(
              "Verifica uma conta da rede social."
            )

            .addUserOption(
              option =>
                option

                  .setName(
                    "usuario"
                  )

                  .setDescription(
                    "Usuário."
                  )

                  .setRequired(
                    true
                  )
            )
      )


      /*
      ======================================================
                      DESVERIFICAR
      ======================================================
      */

      .addSubcommand(
        sub =>
          sub

            .setName(
              "desverificar"
            )

            .setDescription(
              "Remove a verificação de uma conta."
            )

            .addUserOption(
              option =>
                option

                  .setName(
                    "usuario"
                  )

                  .setDescription(
                    "Usuário."
                  )

                  .setRequired(
                    true
                  )
            )
      )


      /*
      ======================================================
                        HASHTAGS
      ======================================================
      */

      .addSubcommand(
        sub =>
          sub

            .setName(
              "hashtags"
            )

            .setDescription(
              "Mostra as hashtags em alta."
            )
      )


      /*
      ======================================================
                         HASHTAG
      ======================================================
      */

      .addSubcommand(
        sub =>
          sub

            .setName(
              "hashtag"
            )

            .setDescription(
              "Procura publicações por hashtag."
            )

            .addStringOption(
              option =>
                option

                  .setName(
                    "nome"
                  )

                  .setDescription(
                    "Exemplo: #gakuran"
                  )

                  .setRequired(
                    true
                  )

                  .setMaxLength(
                    50
                  )
            )
      )


      /*
      ======================================================
                    RANKING SEMANAL
      ======================================================
      */

      .addSubcommand(
        sub =>
          sub
            .setName("ranking-semanal")
            .setDescription("Mostra os posts mais populares da semana.")
      )

      .addSubcommand(sub => sub.setName("central").setDescription("Abre a Central Kurogram 3.0."))

      .addSubcommand(sub => sub.setName("explorar").setDescription("Descobre perfis e conteúdos fora do seu feed."))

      .addSubcommand(sub => sub.setName("nota").setDescription("Publica ou visualiza notas de 24h.")
        .addStringOption(o => o.setName("texto").setDescription("Sua nota (vazio = ver notas ativas).").setMaxLength(120).setRequired(false)))

      .addSubcommand(sub => sub.setName("privacidade").setDescription("Configura privacidade, comentários e mensagens.")
        .addStringOption(o => o.setName("perfil").setDescription("Privacidade do perfil.").addChoices({name:"Público",value:"public"},{name:"Privado",value:"private"}).setRequired(false))
        .addStringOption(o => o.setName("comentarios").setDescription("Quem pode comentar.").addChoices({name:"Todos",value:"everyone"},{name:"Quem sigo",value:"following"},{name:"Desativados",value:"off"}).setRequired(false))
        .addStringOption(o => o.setName("mensagens").setDescription("Quem pode enviar mensagens.").addChoices({name:"Todos",value:"everyone"},{name:"Quem sigo",value:"following"},{name:"Desativadas",value:"off"}).setRequired(false))
        .addStringOption(o => o.setName("pronomes").setDescription("Pronomes do perfil.").setMaxLength(40).setRequired(false))
        .addStringOption(o => o.setName("status").setDescription("Status curto do perfil.").setMaxLength(120).setRequired(false))
        .addStringOption(o => o.setName("localizacao").setDescription("Localização ON-RP opcional.").setMaxLength(80).setRequired(false))
        .addStringOption(o => o.setName("musica").setDescription("Link/nome da música do perfil.").setMaxLength(200).setRequired(false))
        .addStringOption(o => o.setName("tema").setDescription("Tema do perfil.").addChoices({name:"Padrão",value:"default"},{name:"Sakura",value:"sakura"},{name:"Dark",value:"dark"},{name:"Neon",value:"neon"},{name:"Minimal",value:"minimal"}).setRequired(false)))

      .addSubcommand(sub => sub.setName("bloquear").setDescription("Bloqueia, desbloqueia, silencia ou reativa um perfil.")
        .addUserOption(o => o.setName("usuario").setDescription("Perfil alvo.").setRequired(true))
        .addStringOption(o => o.setName("acao").setDescription("Ação.").setRequired(true).addChoices({name:"Bloquear",value:"block"},{name:"Desbloquear",value:"unblock"},{name:"Silenciar",value:"mute"},{name:"Dessilenciar",value:"unmute"})))

      .addSubcommand(sub => sub.setName("enquete").setDescription("Cria uma enquete no Kurogram.")
        .addStringOption(o => o.setName("pergunta").setDescription("Pergunta da enquete.").setMaxLength(250).setRequired(true))
        .addStringOption(o => o.setName("opcao1").setDescription("Opção 1.").setMaxLength(100).setRequired(true))
        .addStringOption(o => o.setName("opcao2").setDescription("Opção 2.").setMaxLength(100).setRequired(true))
        .addStringOption(o => o.setName("opcao3").setDescription("Opção 3.").setMaxLength(100).setRequired(false))
        .addStringOption(o => o.setName("opcao4").setDescription("Opção 4.").setMaxLength(100).setRequired(false))
        .addIntegerOption(o => o.setName("horas").setDescription("Duração em horas.").setMinValue(1).setMaxValue(168).setRequired(false)))

      .addSubcommand(sub => sub.setName("mensagens").setDescription("Inbox e mensagens privadas do Kurogram.")
        .addUserOption(o => o.setName("usuario").setDescription("Destinatário ou conversa.").setRequired(false))
        .addStringOption(o => o.setName("texto").setDescription("Mensagem; deixe vazio para consultar.").setMaxLength(1500).setRequired(false)))

      .addSubcommand(sub => sub.setName("caixinha").setDescription("Perguntas anônimas do Kurogram.")
        .addUserOption(o => o.setName("usuario").setDescription("Perfil que receberá a pergunta.").setRequired(false))
        .addStringOption(o => o.setName("pergunta").setDescription("Pergunta; vazio mostra sua caixa.").setMaxLength(500).setRequired(false))
        .addIntegerOption(o => o.setName("id").setDescription("ID da pergunta para responder.").setMinValue(1).setRequired(false))
        .addStringOption(o => o.setName("resposta").setDescription("Resposta para a pergunta informada.").setMaxLength(1000).setRequired(false))
        .addBooleanOption(o => o.setName("anonimo").setDescription("Enviar anonimamente? (padrão: sim)").setRequired(false)))

      .addSubcommand(sub => sub.setName("analytics").setDescription("Mostra analytics e Wrapped do seu perfil.")
        .addIntegerOption(o => o.setName("dias").setDescription("Período: 7 a 90 dias.").setMinValue(7).setMaxValue(90).setRequired(false)))

      .addSubcommand(sub => sub.setName("arquivar").setDescription("Arquiva, restaura ou fixa uma publicação sua.")
        .addIntegerOption(o => o.setName("post").setDescription("ID da publicação.").setMinValue(1).setRequired(true))
        .addStringOption(o => o.setName("acao").setDescription("Ação.").setRequired(true).addChoices({name:"Arquivar",value:"archive"},{name:"Restaurar",value:"restore"},{name:"Fixar/Desafixar",value:"pin"})))

      .addSubcommand(sub => sub.setName("agendar").setDescription("Agenda uma publicação para o futuro.")
        .addAttachmentOption(o => o.setName("midia").setDescription("Imagem a publicar.").setRequired(true))
        .addStringOption(o => o.setName("quando").setDescription("Ex.: 2h, 1d ou 2026-10-30 20:00").setRequired(true).setMaxLength(40))
        .addStringOption(o => o.setName("legenda").setDescription("Legenda.").setMaxLength(1000).setRequired(false)))

      .addSubcommand(sub => sub.setName("entidade").setDescription("Perfis de clubes e organizações no Kurogram.")
        .addStringOption(o => o.setName("acao").setDescription("Listar ou publicar.").setRequired(true).addChoices({name:"Listar perfis",value:"list"},{name:"Publicar como entidade",value:"post"}))
        .addIntegerOption(o => o.setName("id").setDescription("ID da entidade para publicar.").setMinValue(1).setRequired(false))
        .addAttachmentOption(o => o.setName("midia").setDescription("Imagem da publicação da entidade.").setRequired(false))
        .addStringOption(o => o.setName("legenda").setDescription("Legenda.").setMaxLength(1000).setRequired(false))),


  /*
  ========================================================
                       EXECUTE
  ========================================================
  */

  async execute(
    interaction
  ) {

    const sub =
      interaction.options
        .getSubcommand();


    /*
    ======================================================
                         BUSCAR
    ======================================================
    */

    if (
      sub ===
      "buscar"
    ) {

      const search =
        interaction.options
          .getString(
            "nome",
            true
          )
          .replace(
            /^@/,
            ""
          )
          .trim();


      const profiles =
        plus.searchProfiles(
          interaction.guildId,
          search,
          10
        );


      if (
        !profiles.length
      ) {

        return interaction.reply({

          content:
            "🔎 Nenhum perfil encontrado.",

          flags:
            MessageFlags.Ephemeral
        });
      }


      const text =
        profiles
          .map(
            (
              profile,
              index
            ) => {

              const verified =
                plus.isVerified(
                  interaction.guildId,
                  profile.user_id
                );


              return (
                `**${index + 1}.** ` +
                `${verified ? "☑️ " : ""}` +
                `**${profile.display_name || profile.username}**\n` +
                `└ @${profile.username} • <@${profile.user_id}>`
              );
            }
          )
          .join(
            "\n\n"
          );


      return interaction.reply({

        embeds: [

          new EmbedBuilder()

            .setColor(
              COLOR
            )

            .setTitle(
              "🔎 Busca • Kurogram"
            )

            .setDescription(
              text
            )

            .setFooter({
              text:
                `Busca por: ${search}`
            })

            .setTimestamp()
        ]
      });
    }


    /*
    ======================================================
                        EM ALTA
    ======================================================
    */

    if (
      sub ===
      "em-alta"
    ) {

      const posts =
        plus.getTrendingPosts(
          interaction.guildId,
          10
        );


      if (
        !posts.length
      ) {

        return interaction.reply({

          content:
            "🔥 Ainda não existem posts em alta.",

          flags:
            MessageFlags.Ephemeral
        });
      }


      const medals = [
        "🥇",
        "🥈",
        "🥉"
      ];


      const text =
        posts
          .map(
            (
              post,
              index
            ) => {

              const username =
                getUsername(
                  interaction.guildId,
                  post.user_id
                );


              return (
                `${medals[index] || "▫️"} ` +
                `**Post #${post.id}** • @${username}\n` +
                `💗 **${post.likes}** • ` +
                `👎 **${post.dislikes}**\n` +
                `> ${shortCaption(
                  post.caption,
                  100
                )}`
              );
            }
          )
          .join(
            "\n\n"
          );


      return interaction.reply({

        embeds: [

          new EmbedBuilder()

            .setColor(
              COLOR
            )

            .setTitle(
              "🔥 Em Alta • Kurogram"
            )

            .setDescription(
              text.slice(
                0,
                4000
              )
            )

            .setFooter({
              text:
                "Top 10 publicações"
            })

            .setTimestamp()
        ]
      });
    }


    /*
    ======================================================
                         SALVAR
    ======================================================
    */

    if (
      sub ===
      "salvar"
    ) {

      const postId =
        interaction.options
          .getInteger(
            "post",
            true
          );


      const post =
        db.kurogramGetPost(
          interaction.guildId,
          postId
        );


      if (!post) {

        return interaction.reply({

          content:
            "❌ Publicação não encontrada.",

          flags:
            MessageFlags.Ephemeral
        });
      }


      const saved =
        plus.savePost(
          interaction.guildId,
          interaction.user.id,
          postId
        );


      return interaction.reply({

        content:
          saved
            ?
              `💾 Post #${postId} salvo.`
            :
              `ℹ️ O Post #${postId} já estava salvo.`,

        flags:
          MessageFlags.Ephemeral
      });
    }


    /*
    ======================================================
                       DESSALVAR
    ======================================================
    */

    if (
      sub ===
      "dessalvar"
    ) {

      const postId =
        interaction.options
          .getInteger(
            "post",
            true
          );


      const removed =
        plus.unsavePost(
          interaction.guildId,
          interaction.user.id,
          postId
        );


      return interaction.reply({

        content:
          removed
            ?
              `🗑️ Post #${postId} removido dos salvos.`
            :
              "ℹ️ Essa publicação não estava salva.",

        flags:
          MessageFlags.Ephemeral
      });
    }


    /*
    ======================================================
                         SALVOS
    ======================================================
    */

    if (
      sub ===
      "salvos"
    ) {

      const posts =
        plus.getSavedPosts(
          interaction.guildId,
          interaction.user.id,
          20
        );


      if (
        !posts.length
      ) {

        return interaction.reply({

          content:
            "💾 Você ainda não salvou nenhuma publicação.",

          flags:
            MessageFlags.Ephemeral
        });
      }


      const text =
        posts
          .map(
            post =>
              `💾 **Post #${post.post_id}** • <@${post.author_id}>\n` +
              `> ${shortCaption(
                post.caption,
                120
              )}`
          )
          .join(
            "\n\n"
          );


      return interaction.reply({

        embeds: [

          new EmbedBuilder()

            .setColor(
              COLOR
            )

            .setTitle(
              "💾 Publicações Salvas"
            )

            .setDescription(
              text.slice(
                0,
                4000
              )
            )

            .setFooter({
              text:
                `${posts.length} publicação(ões) salva(s)`
            })
        ],

        flags:
          MessageFlags.Ephemeral
      });
    }


    /*
    ======================================================
                    NOTIFICAÇÕES
    ======================================================
    */

    if (
      sub ===
      "notificacoes"
    ) {

      if (
        typeof db.kurogramGetNotifications !==
        "function"
      ) {

        return interaction.reply({

          content:
            "🔔 Sistema de notificações indisponível.",

          flags:
            MessageFlags.Ephemeral
        });
      }


      const notifications =
        db.kurogramGetNotifications(
          interaction.guildId,
          interaction.user.id,
          15
        );


      if (
        !notifications.length
      ) {

        return interaction.reply({

          content:
            "🔔 Você não possui notificações.",

          flags:
            MessageFlags.Ephemeral
        });
      }


      const text =
        notifications
          .map(
            notification => {

              const read =
                notification.read
                  ?
                    "▫️"
                  :
                    "🔴";


              const actor =
                notification.actor_id
                  ?
                    `<@${notification.actor_id}>`
                  :
                    "Kurogram";


              return (
                `${read} ${actor}\n` +
                `${notification.content || notification.type}\n` +
                `<t:${Math.floor(
                  notification.created_at /
                  1000
                )}:R>`
              );
            }
          )
          .join(
            "\n\n"
          );


      if (
        typeof db.kurogramMarkAllNotificationsRead ===
        "function"
      ) {

        db.kurogramMarkAllNotificationsRead(
          interaction.guildId,
          interaction.user.id
        );
      }


      return interaction.reply({

        embeds: [

          new EmbedBuilder()

            .setColor(
              COLOR
            )

            .setTitle(
              "🔔 Notificações • Kurogram"
            )

            .setDescription(
              text.slice(
                0,
                4000
              )
            )

            .setFooter({
              text:
                "Notificações marcadas como lidas."
            })

            .setTimestamp()
        ],

        flags:
          MessageFlags.Ephemeral
      });
    }


    /*
    ======================================================
                          STORY
    ======================================================
    */

    if (
      sub ===
      "story"
    ) {

      const image =
        interaction.options
          .getAttachment(
            "imagem",
            true
          );


      const contentType =
        String(
          image.contentType ||
          ""
        );


      const imageName =
        String(
          image.name ||
          ""
        ).toLowerCase();


      const validImage =
        contentType.startsWith(
          "image/"
        ) ||
        /\.(png|jpg|jpeg|gif|webp)$/.test(
          imageName
        );


      if (
        !validImage
      ) {

        return interaction.reply({

          content:
            "❌ O Story precisa ser uma imagem.",

          flags:
            MessageFlags.Ephemeral
        });
      }


      const caption =
        interaction.options
          .getString(
            "legenda"
          ) ||
        "";


      const storyId =
        plus.createStory(
          interaction.guildId,
          interaction.user.id,
          image.url,
          caption
        );


      return interaction.reply({

        embeds: [

          new EmbedBuilder()

            .setColor(
              COLOR
            )

            .setAuthor({

              name:
                `${interaction.user.username} • Story`,

              iconURL:
                interaction.user
                  .displayAvatarURL({
                    size:
                      128
                  })
            })

            .setDescription(
              caption ||
              " "
            )

            .setImage(
              image.url
            )

            .setFooter({
              text:
                `Story #${storyId} • Expira em 24 horas`
            })

            .setTimestamp()
        ]
      });
    }


    /*
    ======================================================
                         STORIES
    ======================================================
    */

    if (
      sub ===
      "stories"
    ) {

      const stories =
        plus.getActiveStories(
          interaction.guildId,
          10
        );


      if (
        !stories.length
      ) {

        return interaction.reply({

          content:
            "📖 Nenhum Story ativo.",

          flags:
            MessageFlags.Ephemeral
        });
      }


      const embeds =
        stories.map(
          story => {

            const username =
              getUsername(
                interaction.guildId,
                story.user_id
              );


            const verified =
              plus.isVerified(
                interaction.guildId,
                story.user_id
              );


            return new EmbedBuilder()

              .setColor(
                COLOR
              )

              .setAuthor({
                name:
                  `Kurogram • ${verified ? "☑️ " : ""}@${username}`
              })

              .setDescription(
                `<@${story.user_id}>` +
                (
                  story.caption
                    ?
                      `\n\n${story.caption}`
                    :
                      ""
                )
              )

              .setImage(
                story.image_url
              )

              .setFooter({
                text:
                  `Story #${story.id} • expira em 24h`
              })

              .setTimestamp(
                new Date(
                  story.created_at
                )
              );
          }
        );


      return interaction.reply({

        embeds
      });
    }


    /*
    ======================================================
                       VERIFICAR
             SOMENTE ADMINISTRADOR
    ======================================================
    */

    if (
      sub ===
      "verificar"
    ) {

      if (
        !isAdministrator(
          interaction
        )
      ) {

        return interaction.reply({

          content:
            "⛔ Apenas usuários com a permissão **Administrador** podem verificar perfis do Kurogram.",

          flags:
            MessageFlags.Ephemeral
        });
      }


      const target =
        interaction.options
          .getUser(
            "usuario",
            true
          );


      const profile =
        typeof db.kurogramGetProfile ===
          "function"
          ?
            db.kurogramGetProfile(
              interaction.guildId,
              target.id
            )
          :
            null;


      if (!profile) {

        return interaction.reply({

          content:
            "❌ Esse usuário ainda não possui perfil no Kurogram.",

          flags:
            MessageFlags.Ephemeral
        });
      }


      if (
        plus.isVerified(
          interaction.guildId,
          target.id
        )
      ) {

        return interaction.reply({

          content:
            `ℹ️ ${target} já possui o selo de verificado.`,

          flags:
            MessageFlags.Ephemeral
        });
      }


      plus.verifyUser(
        interaction.guildId,
        target.id,
        interaction.user.id
      );


      return interaction.reply({

        content:
          `✅ ${target} agora possui uma conta verificada no Kurogram.`,

        flags:
          MessageFlags.Ephemeral
      });
    }


    /*
    ======================================================
                     DESVERIFICAR
             SOMENTE ADMINISTRADOR
    ======================================================
    */

    if (
      sub ===
      "desverificar"
    ) {

      if (
        !isAdministrator(
          interaction
        )
      ) {

        return interaction.reply({

          content:
            "⛔ Apenas usuários com a permissão **Administrador** podem remover verificações do Kurogram.",

          flags:
            MessageFlags.Ephemeral
        });
      }


      const target =
        interaction.options
          .getUser(
            "usuario",
            true
          );


      const removed =
        plus.unverifyUser(
          interaction.guildId,
          target.id
        );


      return interaction.reply({

        content:
          removed
            ?
              `✅ Verificação de ${target} removida.`
            :
              `ℹ️ ${target} não possui selo de verificado.`,

        flags:
          MessageFlags.Ephemeral
      });
    }


    /*
    ======================================================
                        HASHTAGS
    ======================================================
    */

    if (
      sub ===
      "hashtags"
    ) {

      const hashtags =
        plus.getTrendingHashtags(
          interaction.guildId,
          7,
          10
        );


      if (
        !hashtags.length
      ) {

        return interaction.reply({

          content:
            "#️⃣ Nenhuma hashtag em alta nesta semana.",

          flags:
            MessageFlags.Ephemeral
        });
      }


      const medals = [
        "🥇",
        "🥈",
        "🥉"
      ];


      const text =
        hashtags
          .map(
            (
              item,
              index
            ) =>
              `${medals[index] || "▫️"} ` +
              `**#${item.tag}** — ` +
              `**${item.uses}** publicação(ões)`
          )
          .join(
            "\n"
          );


      return interaction.reply({

        embeds: [

          new EmbedBuilder()

            .setColor(
              COLOR
            )

            .setTitle(
              "#️⃣ Hashtags em Alta"
            )

            .setDescription(
              text
            )

            .setFooter({
              text:
                "Kurogram • últimos 7 dias"
            })

            .setTimestamp()
        ]
      });
    }


    /*
    ======================================================
                         HASHTAG
    ======================================================
    */

    if (
      sub ===
      "hashtag"
    ) {

      const hashtag =
        interaction.options
          .getString(
            "nome",
            true
          )
          .replace(
            /^#/,
            ""
          )
          .trim();


      if (!hashtag) {

        return interaction.reply({

          content:
            "❌ Informe uma hashtag válida.",

          flags:
            MessageFlags.Ephemeral
        });
      }


      const posts =
        plus.getPostsForHashtag(
          interaction.guildId,
          hashtag,
          15
        );


      if (
        !posts.length
      ) {

        return interaction.reply({

          content:
            `#️⃣ Nenhuma publicação encontrada com **#${hashtag}**.`,

          flags:
            MessageFlags.Ephemeral
        });
      }


      const text =
        posts
          .map(
            post => {

              const username =
                getUsername(
                  interaction.guildId,
                  post.user_id
                );


              return (
                `📸 **Post #${post.id}** • @${username}\n` +
                `> ${shortCaption(
                  post.caption,
                  150
                )}`
              );
            }
          )
          .join(
            "\n\n"
          );


      return interaction.reply({

        embeds: [

          new EmbedBuilder()

            .setColor(
              COLOR
            )

            .setTitle(
              `#️⃣ #${hashtag}`
            )

            .setDescription(
              text.slice(
                0,
                4000
              )
            )

            .setFooter({
              text:
                `${posts.length} resultado(s) • Kurogram`
            })

            .setTimestamp()
        ]
      });
    }


    /*
    ======================================================
                    RANKING SEMANAL
    ======================================================
    */

    if (
      sub ===
      "ranking-semanal"
    ) {

      if (Number(next.getModerationSettings(interaction.guildId).rankings_enabled || 0) !== 1) return interaction.reply({ content:'ℹ️ Rankings sociais estão desativados neste servidor.', flags:MessageFlags.Ephemeral });
      const ranking =
        plus.getWeeklyRanking(
          interaction.guildId,
          10
        );


      if (
        !ranking.length
      ) {

        return interaction.reply({

          content:
            "🔥 Ainda não existem publicações para o ranking semanal.",

          flags:
            MessageFlags.Ephemeral
        });
      }


      const medals = [
        "🥇",
        "🥈",
        "🥉"
      ];


      const text =
        ranking
          .map(
            (
              post,
              index
            ) => {

              const username =
                getUsername(
                  interaction.guildId,
                  post.user_id
                );


              return (
                `${medals[index] || "▫️"} ` +
                `**Post #${post.id}** • @${username}\n` +
                `💗 ${post.likes} • ` +
                `🔁 ${post.reposts} • ` +
                `👎 ${post.dislikes}\n` +
                `🔥 Pontuação: **${post.score}**`
              );
            }
          )
          .join(
            "\n\n"
          );


      return interaction.reply({

        embeds: [

          new EmbedBuilder()

            .setColor(
              COLOR
            )

            .setTitle(
              "🔥 Ranking Semanal • Kurogram"
            )

            .setDescription(
              text.slice(
                0,
                4000
              )
            )

            .setFooter({
              text:
                "Últimos 7 dias • Like +3 • Repost +5 • Dislike -1"
            })

            .setTimestamp()
        ]
      });
    }

    /* =====================================================
       KUROGRAM 3.0 • CENTRAL
    ===================================================== */
    if (sub === 'central') {
      return interaction.reply({ embeds:[centralEmbed(interaction.guildId, interaction.user.id)], components:centralRows(), flags:MessageFlags.Ephemeral });
    }

    if (sub === 'explorar') {
      const profiles = next.exploreProfiles(interaction.guildId, interaction.user.id, 10);
      const posts = next.feed(interaction.guildId, interaction.user.id, 'trending', 5);
      const profileText = profiles.length ? profiles.map((p,i)=>`${i+1}. **${p.display_name || p.username}** • @${p.username}\n└ ${Number(p.mutuals||0)} em comum • ${Number(p.followers||0)} seguidores`).join('\n\n') : 'Nenhum perfil novo por enquanto.';
      const postText = posts.length ? posts.map(p=>`🔥 **Post #${p.id}** • @${getUsername(interaction.guildId,p.user_id)}\n> ${shortCaption(p.caption,90)}`).join('\n\n') : 'Nenhum post em alta.';
      return interaction.reply({ embeds:[new EmbedBuilder().setColor(COLOR).setTitle('🧭 Explorar • Kurogram').addFields({name:'Perfis para conhecer',value:profileText.slice(0,1900)},{name:'Em alta',value:postText.slice(0,1900)}).setTimestamp()], flags:MessageFlags.Ephemeral });
    }

    if (sub === 'nota') {
      const content = interaction.options.getString('texto', false);
      if (content) {
        next.createNote(interaction.guildId, interaction.user.id, content, 24);
        return interaction.reply({ content:`📝 Sua nota foi publicada por 24h:\n> ${content}`, flags:MessageFlags.Ephemeral });
      }
      const notes = next.getActiveNotes(interaction.guildId, 20);
      const text = notes.length ? notes.map(n=>`<@${n.user_id}> • <t:${Math.floor(n.expires_at/1000)}:R>\n> ${n.content}`).join('\n\n') : 'Nenhuma nota ativa.';
      return interaction.reply({ embeds:[new EmbedBuilder().setColor(COLOR).setTitle('📝 Notas • Kurogram').setDescription(text.slice(0,4000)).setTimestamp()], flags:MessageFlags.Ephemeral });
    }

    if (sub === 'privacidade') {
      const patch = {};
      const privacy = interaction.options.getString('perfil', false); if (privacy) patch.privacy = privacy;
      const comments = interaction.options.getString('comentarios', false); if (comments) patch.comments_mode = comments;
      const messages = interaction.options.getString('mensagens', false); if (messages) patch.messages_mode = messages;
      const pronouns = interaction.options.getString('pronomes', false); if (pronouns !== null) patch.pronouns = pronouns;
      const status = interaction.options.getString('status', false); if (status !== null) patch.status_text = status;
      const location = interaction.options.getString('localizacao', false); if (location !== null) patch.location_text = location;
      const music = interaction.options.getString('musica', false); if (music !== null) patch.music_url = music;
      const theme = interaction.options.getString('tema', false); if (theme) patch.theme = theme;
      const meta = Object.keys(patch).length ? next.updateProfileMeta(interaction.guildId, interaction.user.id, patch) : next.getProfileMeta(interaction.guildId, interaction.user.id);
      return interaction.reply({ embeds:[new EmbedBuilder().setColor(COLOR).setTitle('🔒 Privacidade • Kurogram').setDescription(`Perfil: **${meta.privacy}**\nComentários: **${meta.comments_mode}**\nMensagens: **${meta.messages_mode}**\nPronomes: **${meta.pronouns || '—'}**\nStatus: **${meta.status_text || '—'}**\nLocalização: **${meta.location_text || '—'}**\nMúsica: **${meta.music_url || '—'}**\nTema: **${meta.theme || 'default'}**`).setTimestamp()], flags:MessageFlags.Ephemeral });
    }

    if (sub === 'bloquear') {
      const target = interaction.options.getUser('usuario', true);
      const action = interaction.options.getString('acao', true);
      if (target.id === interaction.user.id) return interaction.reply({content:'❌ Você não pode aplicar essa ação em si mesmo.',flags:MessageFlags.Ephemeral});
      let ok=false, label='';
      if(action==='block'){ok=next.blockUser(interaction.guildId,interaction.user.id,target.id);label='bloqueado';}
      if(action==='unblock'){ok=next.unblockUser(interaction.guildId,interaction.user.id,target.id);label='desbloqueado';}
      if(action==='mute'){ok=next.muteUser(interaction.guildId,interaction.user.id,target.id);label='silenciado';}
      if(action==='unmute'){ok=next.unmuteUser(interaction.guildId,interaction.user.id,target.id);label='dessilenciado';}
      return interaction.reply({content:ok?`✅ ${target} foi **${label}** no Kurogram.`:`ℹ️ Nenhuma alteração necessária para ${target}.`,flags:MessageFlags.Ephemeral});
    }

    if (sub === 'enquete') {
      const options = ['opcao1','opcao2','opcao3','opcao4'].map(k=>interaction.options.getString(k,false)).filter(Boolean);
      const pollId = next.createPoll(interaction.guildId, interaction.user.id, interaction.options.getString('pergunta',true), options, interaction.options.getInteger('horas',false)||24);
      const poll = next.getPoll(interaction.guildId,pollId);
      return interaction.reply({embeds:[pollEmbed(interaction.guildId,poll)],components:pollRows(poll)});
    }

    if (sub === 'mensagens') {
      const target = interaction.options.getUser('usuario', false);
      const content = interaction.options.getString('texto', false);
      if (target && content) {
        if (target.bot || target.id === interaction.user.id) return interaction.reply({content:'❌ Escolha outro usuário.',flags:MessageFlags.Ephemeral});
        try { next.sendMessage(interaction.guildId,interaction.user.id,target.id,content); }
        catch(error){ return interaction.reply({content:`❌ ${error.message}`,flags:MessageFlags.Ephemeral}); }
        if(typeof db.kurogramCreateNotification==='function') db.kurogramCreateNotification(interaction.guildId,target.id,'dm',interaction.user.id,null,'Você recebeu uma mensagem privada no Kurogram.');
        return interaction.reply({content:`✉️ Mensagem enviada para ${target}.`,flags:MessageFlags.Ephemeral});
      }
      if (target) {
        const convo = next.conversation(interaction.guildId,interaction.user.id,target.id,20); next.markMessagesRead(interaction.guildId,interaction.user.id,target.id);
        const text = convo.length ? convo.map(m=>`${m.sender_id===interaction.user.id?'**Você**':`<@${m.sender_id}>`}: ${m.content}`).join('\n') : 'Nenhuma mensagem nessa conversa.';
        return interaction.reply({embeds:[new EmbedBuilder().setColor(COLOR).setTitle(`✉️ Conversa com ${target.username}`).setDescription(text.slice(-4000)).setTimestamp()],flags:MessageFlags.Ephemeral});
      }
      const items=next.inbox(interaction.guildId,interaction.user.id,20);
      const text=items.length?items.map(m=>`${m.read?'▫️':'🔴'} <@${m.sender_id}> • <t:${Math.floor(m.created_at/1000)}:R>\n> ${shortCaption(m.content,120)}`).join('\n\n'):'Sua caixa de entrada está vazia.';
      return interaction.reply({embeds:[new EmbedBuilder().setColor(COLOR).setTitle('✉️ Inbox • Kurogram').setDescription(text.slice(0,4000)).setTimestamp()],flags:MessageFlags.Ephemeral});
    }

    if (sub === 'caixinha') {
      const answerId = interaction.options.getInteger('id', false);
      const answer = interaction.options.getString('resposta', false);
      if(answerId && answer){
        const ok=next.answerQuestion(interaction.guildId,interaction.user.id,answerId,answer);
        return interaction.reply({content:ok?`✅ Pergunta #${answerId} respondida.`:'❌ Pergunta não encontrada na sua caixa.',flags:MessageFlags.Ephemeral});
      }
      const target=interaction.options.getUser('usuario',false);
      const question=interaction.options.getString('pergunta',false);
      if(target && question){
        const anonymous=interaction.options.getBoolean('anonimo',false)!==false;
        try{const id=next.askQuestion(interaction.guildId,target.id,interaction.user.id,question,anonymous); if(typeof db.kurogramCreateNotification==='function')db.kurogramCreateNotification(interaction.guildId,target.id,'question',anonymous?null:interaction.user.id,null,'Você recebeu uma pergunta na caixinha do Kurogram.'); return interaction.reply({content:`📮 Pergunta #${id} enviada para ${target}${anonymous?' anonimamente':''}.`,flags:MessageFlags.Ephemeral});}catch(error){return interaction.reply({content:`❌ ${error.message}`,flags:MessageFlags.Ephemeral});}
      }
      const questions=next.getQuestions(interaction.guildId,interaction.user.id,'pending',20);
      const text=questions.length?questions.map(q=>`**#${q.id}** • ${q.anonymous?'Anônimo':`<@${q.author_id}>`}\n> ${q.question}`).join('\n\n'):'Nenhuma pergunta pendente.';
      return interaction.reply({embeds:[new EmbedBuilder().setColor(COLOR).setTitle('📮 Sua Caixinha').setDescription(text.slice(0,4000)).setFooter({text:'Responda usando /kurogramplus caixinha id:... resposta:...'}).setTimestamp()],flags:MessageFlags.Ephemeral});
    }

    if (sub === 'analytics') {
      const days=interaction.options.getInteger('dias',false)||30;
      const a=next.profileAnalytics(interaction.guildId,interaction.user.id,days);
      const w=next.wrapped(interaction.guildId,interaction.user.id,days);
      return interaction.reply({embeds:[new EmbedBuilder().setColor(COLOR).setTitle(`📊 Analytics • ${days} dias`).setDescription(`👁️ Visitas ao perfil: **${a.profileViews}**\n📸 Visualizações dos posts: **${a.postViews}**\n💗 Likes recebidos: **${a.likes}**\n💬 Comentários recebidos: **${a.comments}**\n➕ Novos seguidores: **${a.newFollowers}**\n\n✨ **Wrapped**\n${w.topPost?`Post destaque: **#${w.topPost.id}** com **${w.topPost.likes}** likes.`:'Sem post destaque no período.'}\n${w.topInteraction?`Quem mais interagiu: <@${w.topInteraction.actor_id}> (**${w.topInteraction.total}x**)`:'Sem interação dominante.'}`).setTimestamp()],flags:MessageFlags.Ephemeral});
    }

    if (sub === 'arquivar') {
      const postId=interaction.options.getInteger('post',true); const action=interaction.options.getString('acao',true);
      const post=db.kurogramGetPost(interaction.guildId,postId);
      if(!post||post.user_id!==interaction.user.id)return interaction.reply({content:'❌ Essa publicação não é sua ou não existe.',flags:MessageFlags.Ephemeral});
      if(action==='archive')next.archivePost(interaction.guildId,postId,true);
      if(action==='restore')next.archivePost(interaction.guildId,postId,false);
      if(action==='pin')next.pinPost(interaction.guildId,interaction.user.id,postId);
      const state=next.getPostState(interaction.guildId,postId);
      return interaction.reply({content:`✅ Post #${postId}: ${state.archived?'📦 arquivado':'📸 ativo'}${state.pinned_order!=null?` • 📌 fixado #${state.pinned_order}`:''}.`,flags:MessageFlags.Ephemeral});
    }

    if (sub === 'agendar') {
      const media=interaction.options.getAttachment('midia',true); const at=parseWhenInput(interaction.options.getString('quando',true));
      if(!at||at<Date.now()+60000)return interaction.reply({content:'❌ Data inválida. Use `2h`, `1d` ou `AAAA-MM-DD HH:mm` (mínimo 1 minuto).',flags:MessageFlags.Ephemeral});
      const type=String(media.contentType||'').startsWith('video/')?'video':'image';
      const id=next.schedulePost(interaction.guildId,interaction.user.id,{mediaUrl:media.url,mediaType:type,caption:interaction.options.getString('legenda',false)||'',scheduledAt:at});
      return interaction.reply({content:`🗓️ Publicação #AG-${id} agendada para <t:${Math.floor(at/1000)}:F> (<t:${Math.floor(at/1000)}:R>).`,flags:MessageFlags.Ephemeral});
    }

    if (sub === 'entidade') {
      const action=interaction.options.getString('acao',true);
      if(action==='list'){
        const entities=next.listEntities(interaction.guildId,30);
        const text=entities.length?entities.map(e=>`**#${e.id} • ${e.name}** ${e.verified?'☑️':''}\n@${e.username} • ${e.entity_type}`).join('\n\n'):'Nenhum perfil de clube/organização sincronizado.';
        return interaction.reply({embeds:[new EmbedBuilder().setColor(COLOR).setTitle('🏫 Clubes e Organizações • Kurogram').setDescription(text.slice(0,4000)).setTimestamp()],flags:MessageFlags.Ephemeral});
      }
      const entityId=interaction.options.getInteger('id',false); const media=interaction.options.getAttachment('midia',false);
      if(!entityId||!media)return interaction.reply({content:'❌ Para publicar informe `id` e `midia`.',flags:MessageFlags.Ephemeral});
      const entity=next.getEntity(interaction.guildId,entityId); if(!entity)return interaction.reply({content:'❌ Entidade não encontrada.',flags:MessageFlags.Ephemeral});
      if(!next.canPostAsEntity(interaction.guildId,entityId,interaction.user.id)&&!canManageSocial(interaction.member,interaction.guildId))return interaction.reply({content:'⛔ Você não pode publicar por esse perfil.',flags:MessageFlags.Ephemeral});
      const main=require('./kurogram');
      if(typeof main?.helpers?.publishPost!=='function')return interaction.reply({content:'❌ Publicador do Kurogram indisponível.',flags:MessageFlags.Ephemeral});
      await interaction.deferReply({flags:MessageFlags.Ephemeral});
      try{
        const result=await main.helpers.publishPost(interaction,{owner:interaction.user,mediaUrl:media.url,mediaType:'image',caption:interaction.options.getString('legenda',false)||'',taggedUsers:[],imageSize:media.size,imageFileName:media.name,skipCooldown:true});
        next.linkPostEntity(interaction.guildId,result.post.id,entityId); await main.helpers.refreshPostById(interaction.client,interaction.guildId,result.post.id).catch(()=>false);
        return interaction.editReply({content:`✅ Publicado como **${entity.name}** • Post #${result.post.id}.`});
      }catch(error){return interaction.editReply({content:`❌ ${error.message||'Falha ao publicar.'}`});}
    }

  },

  async handleInteraction(interaction) {
    const id = String(interaction.customId || '');
    if (!id.startsWith('kg2:')) return false;

    if (id.startsWith('kg2:poll:')) {
      const [, , pollId, option] = id.split(':');
      try {
        const poll = next.votePoll(interaction.guildId, Number(pollId), interaction.user.id, Number(option));
        await interaction.update({embeds:[pollEmbed(interaction.guildId,poll)],components:pollRows(poll)});
      } catch (error) {
        await interaction.reply({content:`❌ ${error.message}`,flags:MessageFlags.Ephemeral});
      }
      return true;
    }

    if (id === 'kg2:requests') {
      const items = next.getFollowRequests(interaction.guildId, interaction.user.id, 5);
      if(!items.length){await interaction.reply({content:'📨 Você não possui pedidos para seguir.',flags:MessageFlags.Ephemeral});return true;}
      const rows=items.slice(0,2).map(item=>new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`kg2:req:accept:${item.requester_id}`).setLabel(`Aceitar ${item.requester_id.slice(-4)}`).setEmoji('✅').setStyle(ButtonStyle.Success),
        new ButtonBuilder().setCustomId(`kg2:req:reject:${item.requester_id}`).setLabel('Recusar').setEmoji('❌').setStyle(ButtonStyle.Danger)
      ));
      await interaction.reply({embeds:[new EmbedBuilder().setColor(COLOR).setTitle('📨 Pedidos para seguir').setDescription(items.map(i=>`<@${i.requester_id}> • <t:${Math.floor(i.created_at/1000)}:R>`).join('\n')).setTimestamp()],components:rows,flags:MessageFlags.Ephemeral});
      return true;
    }

    if (id.startsWith('kg2:req:')) {
      const [, , action, requester] = id.split(':');
      const ok=action==='accept'?next.acceptFollowRequest(interaction.guildId,interaction.user.id,requester):next.rejectFollowRequest(interaction.guildId,interaction.user.id,requester);
      if(ok&&action==='accept'&&typeof db.kurogramCreateNotification==='function')db.kurogramCreateNotification(interaction.guildId,requester,'follow_accepted',interaction.user.id,null,'Seu pedido para seguir foi aceito.');
      await interaction.reply({content:ok?(action==='accept'?`✅ <@${requester}> agora segue você.`:`❌ Pedido de <@${requester}> recusado.`):'ℹ️ Esse pedido não está mais pendente.',flags:MessageFlags.Ephemeral});
      return true;
    }

    if (id === 'kg2:wrapped') {
      const w=next.wrapped(interaction.guildId,interaction.user.id,30);
      await interaction.reply({embeds:[new EmbedBuilder().setColor(COLOR).setTitle('✨ Seu Kurogram Wrapped • 30 dias').setDescription(`👁️ Perfil: **${w.analytics.profileViews}** visitas\n📸 Posts: **${w.analytics.postViews}** visualizações\n💗 Likes: **${w.analytics.likes}**\n💬 Comentários: **${w.analytics.comments}**\n➕ Seguidores: **${w.analytics.newFollowers}**\n\n${w.topPost?`🏆 Post #${w.topPost.id}: **${w.topPost.likes}** likes`:'🏆 Sem post destaque'}\n${w.topInteraction?`🤝 Mais interação: <@${w.topInteraction.actor_id}>`:'🤝 Sem destaque de interação'}`).setTimestamp()],flags:MessageFlags.Ephemeral}); return true;
    }

    if (id === 'kg2:events') {
      const events=next.listEvents(interaction.guildId,5);
      if(!events.length){await interaction.reply({content:'📅 Nenhum evento futuro no Kurogram.',flags:MessageFlags.Ephemeral});return true;}
      const rows=events.slice(0,5).map(e=>new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId(`kg2:event_interest:${e.id}`).setLabel(`Tenho interesse • #${e.id}`).setEmoji('⭐').setStyle(ButtonStyle.Secondary)));
      await interaction.reply({embeds:[new EmbedBuilder().setColor(COLOR).setTitle('📅 Eventos • Kurogram').setDescription(events.map(e=>`**#${e.id} • ${e.title}**\n<t:${Math.floor(e.event_at/1000)}:F> • ⭐ ${e.interested}\n${e.description||''}`).join('\n\n').slice(0,4000)).setTimestamp()],components:rows,flags:MessageFlags.Ephemeral});return true;
    }

    if (id === 'kg2:event_new') {
      const modal=new ModalBuilder().setCustomId('kg2:event_modal').setTitle('Criar evento • Kurogram');
      modal.addComponents(
        new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('title').setLabel('Título').setStyle(TextInputStyle.Short).setMaxLength(120).setRequired(true)),
        new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('when').setLabel('Quando? Ex.: 2h ou 2026-10-30 20:00').setStyle(TextInputStyle.Short).setMaxLength(40).setRequired(true)),
        new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('description').setLabel('Descrição').setStyle(TextInputStyle.Paragraph).setMaxLength(600).setRequired(false))
      ); await interaction.showModal(modal); return true;
    }

    if (id === 'kg2:event_modal' && interaction.isModalSubmit?.()) {
      const at=parseWhenInput(interaction.fields.getTextInputValue('when')); if(!at||at<=Date.now()){await interaction.reply({content:'❌ Data inválida.',flags:MessageFlags.Ephemeral});return true;}
      const eventId=next.createEvent(interaction.guildId,interaction.user.id,interaction.fields.getTextInputValue('title'),interaction.fields.getTextInputValue('description')||'',at);
      await interaction.reply({content:`📅 Evento #${eventId} criado para <t:${Math.floor(at/1000)}:F>.`,flags:MessageFlags.Ephemeral});return true;
    }

    if (id.startsWith('kg2:event_interest:')) {
      const eventId=Number(id.split(':').pop()); const ok=next.setEventInterest(interaction.guildId,eventId,interaction.user.id,true); await interaction.reply({content:ok?'⭐ Interesse registrado.':'ℹ️ Você já marcou interesse.',flags:MessageFlags.Ephemeral});return true;
    }

    if (id === 'kg2:collabs') {
      const pending=next.db.prepare(`SELECT c.*,p.caption FROM kurogram_collaborators c INNER JOIN kurogram_posts p ON p.guild_id=c.guild_id AND p.id=c.post_id WHERE c.guild_id=? AND c.user_id=? AND c.accepted=0 ORDER BY c.created_at DESC LIMIT 5`).all(String(interaction.guildId),String(interaction.user.id));
      const accepted=next.db.prepare(`SELECT c.*,p.caption FROM kurogram_collaborators c INNER JOIN kurogram_posts p ON p.guild_id=c.guild_id AND p.id=c.post_id WHERE c.guild_id=? AND c.user_id=? AND c.accepted=1 ORDER BY c.created_at DESC LIMIT 5`).all(String(interaction.guildId),String(interaction.user.id));
      const rows=pending.slice(0,5).map(item=>new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId(`kg2:collab_accept:${item.post_id}`).setLabel(`Aceitar Post #${item.post_id}`).setEmoji('🤝').setStyle(ButtonStyle.Success)));
      const description=[pending.length?'**Pendentes**\n'+pending.map(i=>`• Post #${i.post_id} — ${shortCaption(i.caption||'Sem legenda',80)}`).join('\n'):'**Pendentes**\nNenhum convite.',accepted.length?'**Aceitas recentemente**\n'+accepted.map(i=>`• Post #${i.post_id}`).join('\n'):''].filter(Boolean).join('\n\n');
      await interaction.reply({embeds:[new EmbedBuilder().setColor(COLOR).setTitle('🤝 Colaborações • Kurogram').setDescription(description.slice(0,4000)).setTimestamp()],components:rows,flags:MessageFlags.Ephemeral});return true;
    }

    if (id.startsWith('kg2:collab_accept:')) {
      await interaction.deferReply({flags:MessageFlags.Ephemeral});
      try {
        const postId=Number(id.split(':').pop());
        const ok=Number.isSafeInteger(postId) && next.acceptCollaborator(interaction.guildId,postId,interaction.user.id);
        if(ok){
          try {
            const main=require('./kurogram');
            await main.helpers?.refreshPostById?.(interaction.client,interaction.guildId,postId);
          } catch(error) { console.warn(`[Kurogram] Colab #${postId} aceita, atualização do card falhou:`,error); }
        }
        await interaction.editReply({content:ok?`🤝 Colaboração no Post #${postId} aceita. Agora ele também aparece no seu perfil.`:'ℹ️ Esse convite não está mais pendente.'});
      } catch(error) {
        console.error('[Kurogram] Erro ao aceitar colaboração:',error);
        await interaction.editReply({content:'❌ Não consegui aceitar o convite. Confira os logs do Railway.'});
      }
      return true;
    }

    if (id === 'kg2:entities') {
      const entities=next.listEntities(interaction.guildId,30); const text=entities.length?entities.map(e=>`**#${e.id} • ${e.name}** ${e.verified?'☑️':''}\n@${e.username} • ${e.entity_type}`).join('\n\n'):'Nenhum perfil sincronizado.'; await interaction.reply({embeds:[new EmbedBuilder().setColor(COLOR).setTitle('🏫 Perfis de clubes e organizações').setDescription(text.slice(0,4000)).setTimestamp()],flags:MessageFlags.Ephemeral});return true;
    }

    return false;
  }
};