// One score per trigger pull. A later, closer shot can arrive before an
// earlier miss expires, so settle streaks in the order the shots were taken.
export class PracticeSession {
  constructor(gallery, input) {
    this.gallery = gallery;
    this.resetKey = (input.bindings?.interact?.[0] ?? 'KeyF').replace(/^Key/, '');
    this.points = this.combo = this.best = this.moving = this.bullseyes = 0;
    this.pending = [];
    gallery.reset();
    gallery.setActive(true);
  }

  begin(pellets) {
    const shot = { pending: pellets, hit: false };
    this.pending.push(shot);
    return shot;
  }

  contact(game, shot, target) {
    if (shot.hit || !this.gallery.hit(target.id, target.point)) return;
    shot.hit = true;
    game.matchStats.hits++;
    const { bullseye, moving } = target;
    if (bullseye) this.bullseyes++;
    if (moving) this.moving++;
    const points = (bullseye ? 100 : 50) * (moving ? 2 : 1);
    this.points += points;
    game.hud.hitmarker(bullseye ? 'head' : 'hit');
    game.hud.score((moving ? 'MOVING ' : '') + (bullseye ? 'BULLSEYE' : 'TARGET HIT'), points);
    game.audio.ui(bullseye ? 'headshot' : 'hit');
  }

  finish(shot) {
    shot.pending--;
    while (this.pending.length && (this.pending[0].hit || !this.pending[0].pending)) {
      this.combo = this.pending.shift().hit ? this.combo + 1 : 0;
      this.best = Math.max(this.best, this.combo);
    }
  }
}
