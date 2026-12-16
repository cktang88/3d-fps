# Team decisions

In team matches a bot can take a temporary job alongside its current patrol.
A volunteer chooses a side approach to a teammate’s recent visual report. Two
bots that hear the same event independently can split their investigation.
The volunteer checks both sides against the current map’s navigation mesh,
rejecting incomplete routes and routes that cross the reported spot. Only one
bot can volunteer per nearby report.

A teammate who has taken damage, gone into cover or started a reload may draw
one nearby guard. The guard can rejoin a separated ally, including the player,
leaving room for both characters to move. When two patrols travel in the same
direction the trailing bot can briefly check an open angle behind the leader.
The bot resumes its original route after the glance.

- Reactions use snapshots. A teammate's report never creates a target or
  bypasses personal sight checks. New sightings and urgent goals interrupt the job.
- A bot that witnesses a friendly loss avoids choosing nearby destinations for
  ten seconds. This short-term memory clears at respawn. There is no saved
  model or training between matches.
- In Control, bots needed on the point remain committed. Support can help
  teammates while their side owns the point. Free-for-all has no shared jobs.

## Replaying the checks

Run `node --test tools/qa/squad.test.mjs tools/qa/bot_decisions.mjs tools/qa/awareness_motion.mjs`.
The squad tests include a run with the shipped Depot collision shapes, player
visibility checks, and the actual navigation crowd. Smaller scenarios control
hearing samples, sighting age and blocked paths to isolate the decisions.
