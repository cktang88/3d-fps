// One performer per voice. Each id names /assets/audio/calls/<id>.ogg.
// See docs/VOICE_SOURCES.md for the original recordings and licences.
export const CALL_BANK = {
  spot: [
    { id: 'on-the-move', voice: 'lead', text: 'Enemy on the move.' },
    { id: 'hostiles', voice: 'lead', text: 'Hostiles inbound.' },
    { id: 'located', voice: 'scout', text: 'Target located.' },
    { id: 'right-there', voice: 'scout', text: 'Hold it right there!' },
    { id: 'engaged', voice: 'field', text: 'Target engaged!' },
  ],
  pressure: [
    { id: 'attack', voice: 'lead', text: "We're under attack!" },
    { id: 'watch-six', voice: 'lead', text: 'Watch your six.' },
    { id: 'cover', voice: 'field', text: 'Cover me!' },
    { id: 'back', voice: 'field', text: 'Watch my back!' },
    { id: 'backup', voice: 'field', text: 'Call for backup!' },
    { id: 'look-out', voice: 'field', text: 'Look out!' },
    { id: 'get-down', voice: 'field', text: 'Get down!' },
  ],
  push: [
    { id: 'perimeter', voice: 'lead', text: 'Secure the perimeter.' },
    { id: 'go', voice: 'field', text: 'Go, go, go, go!' },
    { id: 'hurry', voice: 'field', text: 'Hurry up!' },
  ],
  // Short and extended versions of the same request, each by a different actor.
  hold: [
    { id: 'position', voice: 'lead', text: 'Hold your position.' },
    { id: 'hold', voice: 'field', text: 'Hold!' },
  ],
  praise: [
    { id: 'good-work', voice: 'lead', text: 'Good work, soldier.' },
  ],
  secure: [
    { id: 'secured', voice: 'lead', text: 'Objective secured.' },
  ],
  loss: [
    { id: 'ground', voice: 'lead', text: "We're losing ground!" },
    { id: 'lost', voice: 'lead', text: 'Objective lost.' },
  ],
  reload: [
    { id: 'reloading', voice: 'field', text: 'Reloading!' },
  ],
  // 'Tango down' and 'Target down' are similar reports from different actors.
  down: [
    { id: 'tango', voice: 'lead', text: 'Tango down.' },
    { id: 'neutralized', voice: 'lead', text: 'Target neutralized.' },
    { id: 'target-down', voice: 'scout', text: 'Target down.' },
  ],
  heard: [
    { id: 'what-was-that', voice: 'scout', text: 'What was that?' },
    { id: 'hear-that', voice: 'scout', text: 'Do you hear that?' },
  ],
};
