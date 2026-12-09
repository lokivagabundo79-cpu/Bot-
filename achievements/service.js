const db =
  require("../../database");

const achievementDb =
  require("./database");

const achievements =
  require("./achievements");

const reputation =
  require(
    "../reputation/database"
  );


/*
==========================================================
                 VALOR DE UMA ESTATÍSTICA
==========================================================
*/

function getStat(
  guildId,
  userId,
  stat
) {

  /*
  ========================================================
                      PONTOS
  ========================================================
  */

  if (
    stat ===
    "school_points"
  ) {

    const user =
      db.getUser(
        guildId,
        userId
      );


    return Number(
      user?.points ||
      0
    );
  }


  /*
  ========================================================
                  DELINQUÊNCIA
  ========================================================
  */

  if (
    stat ===
    "delinquent_points"
  ) {

    const user =
      db.getUser(
        guildId,
        userId
      );


    return Number(

      user
        ?.delinquent_points ||

      0
    );
  }


  /*
  ========================================================
                   POSTS KUROGRAM
  ========================================================
  */

  if (
    stat ===
    "kurogram_posts"
  ) {

    if (
      typeof db.kurogramCountPosts !==
      "function"
    ) {

      return 0;
    }


    return Number(

      db.kurogramCountPosts(
        guildId,
        userId
      ) ||

      0
    );
  }


  /*
  ========================================================
                SEGUIDORES KUROGRAM
  ========================================================
  */

  if (
    stat ===
    "kurogram_followers"
  ) {

    if (
      typeof db.kurogramCountFollowers !==
      "function"
    ) {

      return 0;
    }


    return Number(

      db.kurogramCountFollowers(
        guildId,
        userId
      ) ||

      0
    );
  }


  /*
  ========================================================
                 LIKES RECEBIDOS
  ========================================================
  */

  if (
    stat ===
    "kurogram_likes"
  ) {

    if (
      typeof db.kurogramCountReceivedLikes !==
      "function"
    ) {

      return 0;
    }


    return Number(

      db.kurogramCountReceivedLikes(
        guildId,
        userId
      ) ||

      0
    );
  }


  /*
  ========================================================
                  REPUTAÇÃO ESCOLAR
  ========================================================
  */

  if (
    stat ===
    "school_reputation"
  ) {

    const data =
      reputation.getReputation(
        guildId,
        userId
      );


    return Number(
      data?.school ||
      0
    );
  }


  /*
  ========================================================
                 REPUTAÇÃO CRIMINAL
  ========================================================
  */

  if (
    stat ===
    "criminal_reputation"
  ) {

    const data =
      reputation.getReputation(
        guildId,
        userId
      );


    return Number(
      data?.criminal ||
      0
    );
  }


  /*
  ========================================================
                    POPULARIDADE
  ========================================================
  */

  if (
    stat ===
    "popularity_reputation"
  ) {

    const data =
      reputation.getReputation(
        guildId,
        userId
      );


    return Number(
      data?.popularity ||
      0
    );
  }


  return 0;
}


/*
==========================================================
            VERIFICAR NOVAS CONQUISTAS
==========================================================
*/

function syncAchievements(
  guildId,
  userId
) {

  const newlyUnlocked =
    [];


  for (
    const achievement
    of achievements
  ) {

    const current =
      getStat(
        guildId,
        userId,
        achievement.stat
      );


    if (
      current <
      achievement.goal
    ) {

      continue;
    }


    if (
      achievementDb.hasAchievement(
        guildId,
        userId,
        achievement.id
      )
    ) {

      continue;
    }


    const unlocked =
      achievementDb.unlockAchievement(

        guildId,

        userId,

        achievement.id
      );


    if (
      unlocked
    ) {

      newlyUnlocked.push(
        achievement
      );
    }
  }


  return newlyUnlocked;
}


/*
==========================================================
                   DADOS COMPLETOS
==========================================================
*/

function getAchievementStatus(
  guildId,
  userId
) {

  syncAchievements(
    guildId,
    userId
  );


  return achievements.map(

    achievement => {

      const current =
        getStat(

          guildId,

          userId,

          achievement.stat
        );


      const unlocked =
        achievementDb.hasAchievement(

          guildId,

          userId,

          achievement.id
        );


      return {

        ...achievement,

        current,

        unlocked
      };
    }
  );
}


/*
==========================================================
                    PEGAR TÍTULO
==========================================================
*/

function getUserTitle(
  guildId,
  userId
) {

  /*
  --------------------------------------------------------
                 TÍTULO PERSONALIZADO
  --------------------------------------------------------
  */

  const custom =
    achievementDb.getCustomTitle(
      guildId,
      userId
    );


  if (
    custom?.title
  ) {

    return {

      ...custom,

      emoji:
        custom.emoji ||
        "🏷️",

      source:
        "custom"
    };
  }


  /*
  --------------------------------------------------------
             COMPATIBILIDADE COM TÍTULO ANTIGO
  --------------------------------------------------------

  Isso mantém funcionando quem já tinha um título
  escolhido antes da criação do sistema personalizado.

  Novos títulos não dependem de conquista.
  */


  syncAchievements(
    guildId,
    userId
  );


  const selected =
    achievementDb.getSelectedTitle(
      guildId,
      userId
    );


  if (
    !selected?.achievement_id
  ) {

    return null;
  }


  const achievement =
    achievements.find(

      item =>
        item.id ===
        selected.achievement_id
    );


  if (
    !achievement ||
    !achievement.title
  ) {

    return null;
  }


  if (
    !achievementDb.hasAchievement(

      guildId,

      userId,

      achievement.id
    )
  ) {

    return null;
  }


  return {

    ...achievement,

    emoji:
      achievement.emoji ||
      "🏷️",

    source:
      "legacy"
  };
}


/*
==========================================================
                       EXPORTS
==========================================================
*/

module.exports = {

  getStat,

  syncAchievements,

  getAchievementStatus,

  getUserTitle
};