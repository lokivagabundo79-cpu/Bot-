const {
  SlashCommandBuilder,
  EmbedBuilder,
  MessageFlags
} = require("discord.js");

const Database =
  require("better-sqlite3");

const fs =
  require("node:fs");

const path =
  require("node:path");


/*
==========================================================
                       CONFIG
==========================================================
*/

const COLOR =
  0xED4245;

const LIMIT =
  10;


/*
==========================================================
                       BANCO
==========================================================
*/

const dataDir =
  path.join(
    __dirname,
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


const rankDb =
  new Database(
    dbPath
  );


rankDb.pragma(
  "busy_timeout = 5000"
);


/*
==========================================================
                  VERIFICAR TABELA
==========================================================
*/

function hasTable(
  name
) {

  return Boolean(

    rankDb.prepare(`
      SELECT 1

      FROM sqlite_master

      WHERE type = 'table'

      AND name = ?

      LIMIT 1
    `).get(
      name
    )
  );
}


function hasKurogramDislikes() {

  return (

    hasTable(
      "kurogram_posts"
    ) &&

    hasTable(
      "kurogram_dislikes"
    ) &&

    hasTable(
      "kurogram_profiles"
    )
  );
}


/*
==========================================================
               RANKING POR USUÁRIOS
==========================================================
*/

function getTopUsers(
  guildId,
  limit = LIMIT
) {

  return rankDb.prepare(`
    SELECT

      p.user_id,

      COALESCE(
        pr.username,
        p.user_id
      ) AS username,

      COALESCE(
        pr.display_name,
        pr.username,
        p.user_id
      ) AS display_name,

      COUNT(
        d.id
      ) AS dislikes,

      COUNT(
        DISTINCT p.id
      ) AS posts

    FROM kurogram_posts p

    LEFT JOIN kurogram_dislikes d

      ON d.guild_id =
        p.guild_id

      AND d.post_id =
        p.id

    LEFT JOIN kurogram_profiles pr

      ON pr.guild_id =
        p.guild_id

      AND pr.user_id =
        p.user_id

    WHERE p.guild_id = ?

    GROUP BY

      p.user_id,

      pr.username,

      pr.display_name

    HAVING COUNT(
      d.id
    ) > 0

    ORDER BY

      dislikes DESC,

      username
        COLLATE NOCASE ASC

    LIMIT ?
  `).all(
    guildId,
    limit
  );
}


/*
==========================================================
                   RANKING POSTS
==========================================================
*/

function getTopPosts(
  guildId,
  limit = LIMIT
) {

  return rankDb.prepare(`
    SELECT

      p.id,

      p.user_id,

      p.caption,

      p.media_type,

      p.channel_id,

      p.message_id,

      COALESCE(
        pr.username,
        p.user_id
      ) AS username,

      COUNT(
        d.id
      ) AS dislikes

    FROM kurogram_posts p

    INNER JOIN kurogram_dislikes d

      ON d.guild_id =
        p.guild_id

      AND d.post_id =
        p.id

    LEFT JOIN kurogram_profiles pr

      ON pr.guild_id =
        p.guild_id

      AND pr.user_id =
        p.user_id

    WHERE p.guild_id = ?

    GROUP BY

      p.id,

      p.user_id,

      p.caption,

      p.media_type,

      p.channel_id,

      p.message_id,

      pr.username

    ORDER BY

      dislikes DESC,

      p.id DESC

    LIMIT ?
  `).all(
    guildId,
    limit
  );
}


/*
==========================================================
                 ESTATÍSTICA USUÁRIO
==========================================================
*/

function getUserStats(
  guildId,
  userId
) {

  return rankDb.prepare(`
    SELECT

      COUNT(
        DISTINCT p.id
      ) AS posts,

      COUNT(
        d.id
      ) AS dislikes

    FROM kurogram_posts p

    LEFT JOIN kurogram_dislikes d

      ON d.guild_id =
        p.guild_id

      AND d.post_id =
        p.id

    WHERE p.guild_id = ?

    AND p.user_id = ?
  `).get(
    guildId,
    userId
  );
}


/*
==========================================================
              POST MAIS DISLIKEADO DO USER
==========================================================
*/

function getUserTopPost(
  guildId,
  userId
) {

  return rankDb.prepare(`
    SELECT

      p.id,

      p.caption,

      p.channel_id,

      p.message_id,

      COUNT(
        d.id
      ) AS dislikes

    FROM kurogram_posts p

    LEFT JOIN kurogram_dislikes d

      ON d.guild_id =
        p.guild_id

      AND d.post_id =
        p.id

    WHERE p.guild_id = ?

    AND p.user_id = ?

    GROUP BY

      p.id,

      p.caption,

      p.channel_id,

      p.message_id

    ORDER BY

      dislikes DESC,

      p.id DESC

    LIMIT 1
  `).get(
    guildId,
    userId
  );
}


/*
==========================================================
                     MEDALHAS
==========================================================
*/

function medal(
  index
) {

  return (
    [
      "🥇",
      "🥈",
      "🥉"
    ][index] ||
    "▫️"
  );
}


/*
==========================================================
                    TEXTO CURTO
==========================================================
*/

function shortText(
  value,
  max = 90
) {

  const text =
    String(
      value ||
      ""
    )

      .replace(
        /\s+/g,
        " "
      )

      .trim();


  if (
    !text
  ) {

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
                     LINK DO POST
==========================================================
*/

function postLink(
  guildId,
  post
) {

  if (

    !post.channel_id ||

    !post.message_id

  ) {

    return null;
  }


  return (

    `https://discord.com/channels/` +

    `${guildId}/` +

    `${post.channel_id}/` +

    `${post.message_id}`
  );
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
        "ranking-dislikes"
      )

      .setDescription(
        "Ranking de dislikes do Kurogram."
      )


      /*
      ====================================================
                       USUÁRIOS
      ====================================================
      */

      .addSubcommand(
        sub =>
          sub

            .setName(
              "usuarios"
            )

            .setDescription(
              "Mostra quem mais recebeu dislikes."
            )
      )


      /*
      ====================================================
                         POSTS
      ====================================================
      */

      .addSubcommand(
        sub =>
          sub

            .setName(
              "posts"
            )

            .setDescription(
              "Mostra os posts mais dislikeados."
            )
      )


      /*
      ====================================================
                           VER
      ====================================================
      */

      .addSubcommand(
        sub =>
          sub

            .setName(
              "ver"
            )

            .setDescription(
              "Mostra os dislikes de um usuário."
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
                    false
                  )
            )
      ),


  /*
  ========================================================
                       EXECUTE
  ========================================================
  */

  async execute(
    interaction
  ) {

    /*
    ------------------------------------------------------
    CONFERIR BANCO
    ------------------------------------------------------
    */

    if (
      !hasKurogramDislikes()
    ) {

      return interaction.reply({

        content:
          "❌ O banco de dislikes do Kurogram não foi encontrado.",

        flags:
          MessageFlags.Ephemeral
      });
    }


    const sub =
      interaction.options
        .getSubcommand();


    /*
    ======================================================
                       USUÁRIOS
    ======================================================
    */

    if (
      sub ===
      "usuarios"
    ) {

      const ranking =
        getTopUsers(
          interaction.guildId,
          LIMIT
        );


      if (
        !ranking.length
      ) {

        return interaction.reply({

          content:
            "👎 Ainda não existem dislikes suficientes para montar o ranking.",

          flags:
            MessageFlags.Ephemeral
        });
      }


      const text =
        ranking

          .map(
            (
              row,
              index
            ) =>

              `${medal(index)} ` +

              `**${index + 1}º • @${row.username}**\n` +

              `👎 **${Number(
                row.dislikes
              )}** dislikes recebidos\n` +

              `📸 **${Number(
                row.posts
              )}** publicação(ões) • ` +

              `<@${row.user_id}>`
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
              "👎・RANKING DE DISLIKES"
            )

            .setDescription(
              text
            )

            .setFooter({
              text:
                "Kurogram • Top 10 usuários mais dislikeados"
            })

            .setTimestamp()
        ]
      });
    }


    /*
    ======================================================
                         POSTS
    ======================================================
    */

    if (
      sub ===
      "posts"
    ) {

      const ranking =
        getTopPosts(
          interaction.guildId,
          LIMIT
        );


      if (
        !ranking.length
      ) {

        return interaction.reply({

          content:
            "👎 Nenhuma publicação recebeu dislike ainda.",

          flags:
            MessageFlags.Ephemeral
        });
      }


      const text =
        ranking

          .map(
            (
              post,
              index
            ) => {

              const link =
                postLink(
                  interaction.guildId,
                  post
                );


              return (

                `${medal(index)} ` +

                `**${index + 1}º • Post #${post.id}**\n` +

                `👤 @${post.username} • ` +

                `<@${post.user_id}>\n` +

                `👎 **${Number(
                  post.dislikes
                )}** dislikes\n` +

                `> ${shortText(
                  post.caption
                )}` +

                (
                  link
                    ?
                      `\n🔗 [Abrir publicação](${link})`
                    :
                      ""
                )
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
              "💥・POSTS MAIS DISLIKEADOS"
            )

            .setDescription(
              text.slice(
                0,
                4000
              )
            )

            .setFooter({
              text:
                "Kurogram • Top 10 publicações"
            })

            .setTimestamp()
        ]
      });
    }


    /*
    ======================================================
                           VER
    ======================================================
    */

    if (
      sub ===
      "ver"
    ) {

      const target =
        interaction.options
          .getUser(
            "usuario"
          ) ||
        interaction.user;


      const stats =
        getUserStats(
          interaction.guildId,
          target.id
        );


      const posts =
        Number(
          stats?.posts ||
          0
        );


      const dislikes =
        Number(
          stats?.dislikes ||
          0
        );


      const average =
        posts > 0
          ?
            (
              dislikes /
              posts
            ).toFixed(
              1
            )
          :
            "0.0";


      const topPost =
        getUserTopPost(
          interaction.guildId,
          target.id
        );


      let topPostText =
        "Nenhuma publicação.";


      if (
        topPost
      ) {

        const link =
          postLink(
            interaction.guildId,
            topPost
          );


        topPostText =

          `**Post #${topPost.id}** ` +

          `• 👎 **${Number(
            topPost.dislikes
          )}**` +

          (
            link
              ?
                `\n[🔗 Abrir publicação](${link})`
              :
                ""
          );
      }


      return interaction.reply({

        embeds: [

          new EmbedBuilder()

            .setColor(
              COLOR
            )

            .setTitle(
              "👎・DISLIKES DO KUROGRAM"
            )

            .setThumbnail(
              target.displayAvatarURL({
                size:
                  256
              })
            )

            .setDescription(

              `### ${target}\n` +

              `👎 **${dislikes}** dislikes recebidos\n` +

              `📸 **${posts}** publicações\n` +

              `📊 **${average}** dislikes por publicação`
            )

            .addFields({

              name:
                "💥 Post mais dislikeado",

              value:
                topPostText
            })

            .setFooter({
              text:
                "Kurogram • Estatísticas de dislikes"
            })

            .setTimestamp()
        ]
      });
    }
  }
};