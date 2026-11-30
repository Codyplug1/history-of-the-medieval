// The 20 abilities, shared by server and browser. Each life you get 4 random ones on keys 1-4.
export const ABILITIES = [
  { name: 'Dash', icon: '💨', cd: 4, desc: 'Burst forward' },
  { name: 'Whirlwind', icon: '🌀', cd: 7, desc: 'Spin attack around you' },
  { name: 'Shockwave', icon: '💥', cd: 9, desc: 'Blast enemies away' },
  { name: 'Heal', icon: '❤️', cd: 12, desc: 'Restore 40 HP' },
  { name: 'Shield', icon: '🛡️', cd: 12, desc: 'Take half damage for 4 s' },
  { name: 'Sprint', icon: '⚡', cd: 10, desc: 'Run 70% faster for 4 s' },
  { name: 'Leap Slam', icon: '🦘', cd: 9, desc: 'Jump forward and smash' },
  { name: 'Fireball', icon: '🔥', cd: 5, desc: 'Throw a fireball' },
  { name: 'Ice Bolt', icon: '❄️', cd: 6, desc: 'Damages and slows' },
  { name: 'Lightning', icon: '🌩️', cd: 10, desc: 'Strike the enemy in front' },
  { name: 'Vanish', icon: '👻', cd: 14, desc: 'Turn invisible for 4 s' },
  { name: 'Rage', icon: '😡', cd: 14, desc: '+50% damage for 5 s' },
  { name: 'Vampire', icon: '🧛', cd: 14, desc: 'Heal from your hits for 6 s' },
  { name: 'Ground Spikes', icon: '🗡️', cd: 8, desc: 'Spikes burst in a line' },
  { name: 'Teleport', icon: '✨', cd: 8, desc: 'Blink forward' },
  { name: 'Freeze Nova', icon: '🧊', cd: 13, desc: 'Freeze nearby enemies' },
  { name: 'Meteor', icon: '☄️', cd: 14, desc: 'Call down a meteor' },
  { name: 'Thorns', icon: '🌵', cd: 13, desc: 'Reflect half the damage' },
  { name: 'Chain Hook', icon: '🪝', cd: 9, desc: 'Pull an enemy to you' },
  { name: 'Giant', icon: '🗿', cd: 18, desc: 'Grow huge for 6 s' },
];

// status effects sent as a bitmask
export const ST = { shield: 1, sprint: 2, rage: 4, vampire: 8, invis: 16, frozen: 32, slow: 64, thorns: 128, giant: 256, air: 512,
  block: 1024, stagger: 2048, fin: 4096 };
