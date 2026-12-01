//  EDIT THIS FILE to change buddy pictures, names, growth stages or messages.
//  Each buddy needs 12 pictures: 3 moods x 4 growth stages: sleepy, happy, upset
//  Pictures live in buddies/<id>
//  To add a buddy: copy the cat entry, change id/name/paths, add the pictures.
//  It will show up in the "Select your buddy" window automatically.

const BUDDY_CONFIG = {
  defaultBuddy: 'cat',

  buddies: [
    {
      id: 'cat',
      name: 'Cat',
      icon: 'buddies/cat/icon.png',

      // Growth stages
      stages: [
        { name: 'Baby Cat', at: 0 },
        { name: 'Little Cat', at: 100 },
        { name: 'Study Cat', at: 300 },
        { name: 'Scholar Cat', at: 600 }
      ],

      // One picture per stage
      sprites: {
        sleepy: [1, 2, 3, 4].map((n) => `buddies/cat/sleepy-${n}.png`),
        happy: [1, 2, 3, 4].map((n) => `buddies/cat/happy-${n}.png`),
        upset: [1, 2, 3, 4].map((n) => `buddies/cat/upset-${n}.png`)
      }
    }
  ],

  // What buddy can say
  messages: {
    sleepy: 'Zzz...',
    focus: ['You’ve got this!', 'Keep going!', 'Focus time!'],
    break: ['Break time!', 'Take a breather.'],
    idle: ['Hey… where did you go?', 'Psst… back to studying!'],
    quit: ['...', 'Quitting early?'],
    hungry: ['I could use some care…', 'Feed me? Play with me?'],
    celebrate: ['Yay!', 'Great job!', 'You did it!'],
    grew: ['I grew up!', 'Im getting smarter', 'Adding wrinkles to my brain'],
    love: ['Purr…', 'Thanks for the kisses! Mwah', '*blushes*', 'Big kiss!'],
    feed: ['Yum!', 'Tasty', 'Thanks I needed that'],
    play: ['Wheee!', 'So fun', 'Yipee!']
  },

  // Pet care
  care: {
    onlyOutsideFocus: true, // false = the buttons also work during focus sessions
    decayPerHour: 5,        // how fast the three meters drop (points per hour)
    lowThreshold: 25,       // below this the buddy looks upset
    gains: { love: 15, feed: 20, play: 15 }
  }
};

if (typeof module !== 'undefined') module.exports = BUDDY_CONFIG;