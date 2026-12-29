// What it is like in there, in words. Any setting can add its own under the same keys.
export const LINES: Readonly<Record<string, readonly string[]>> = {
  'jail.meal': [
    'A hatch opens. {food}. The hatch closes.',
    'Footsteps, keys, and {food}. Nobody asks how you like it.',
    'They bring you {food}, still nearly warm.',
  ],
  'jail.fed': [
    'Somebody holds up {food} so you can reach it. You take what you can get.',
    'A boy is sent across with {food}, and is told not to laugh. He tries.',
  ],
  'jail.eaten': [
    'It isn’t good, but there is enough of it.',
    'You eat slowly. There is nothing to hurry for.',
    'You finish every bit, and are surprised at yourself.',
  ],
  'jail.slept': [
    'You sleep in pieces, with a door closing somewhere in each of them.',
    'It is harder than your own bed and quieter than your own head. You sleep.',
    'You wake up and have to work out where you are. Then you know.',
  ],
  'jail.washed': ['Cold water, a sliver of soap. You feel more like somebody.', 'You wash as well as you can with what there is, which is not much.'],
  'jail.trained': [
    'Twenty press-ups, then ten, then five, then a while of lying there.',
    'Four steps, turn, four steps, turn. You lose count and start again.',
  ],
  'jail.marked': [
    'You scratch another line into the wall, next to the others.',
    'One more line. It takes longer than you would think.',
    'You work at the wall for a bit. It says that you were here.',
  ],
  'jail.keeper': [
    '{name} leans against the wall outside, and you talk about nothing much. It helps.',
    '“Quiet tonight,” says {name}. You agree that it is quiet.',
    '{name} tells you about the worst one they ever had in here. It wasn’t you.',
    'You ask {name} the time. {name} tells you, and then stays a while.',
  ],
  'jail.keeper.warm': [
    '{name} brings a second cup without saying anything about it.',
    '“You don’t belong in here,” says {name}, and looks as if they mean it.',
  ],
  'jail.passed': [
    'You let the time go. It goes slowly, and then it has gone.',
    'You look at the ceiling until you know it by heart.',
    'Nothing happens, and then it is later.',
  ],
  'jail.crowd.kind': [
    'An old woman stops, wipes your face with her sleeve and says nothing about it to anybody.',
    'Somebody holds a cup of water for you until you have finished it.',
    'A man you don’t know keeps you company for a while. He has been in here himself, he says.',
  ],
  'jail.crowd.unkind': [
    'A cabbage leaf. It could have been worse; it could have been the cabbage.',
    'Three children make up a song about you. It has a second verse.',
    'Somebody laughs, and then somebody else does. You look at your feet.',
  ],
  'jail.worked': [
    'You work without anybody watching. That makes it harder to stop, somehow.',
    'By the end your back aches and it looks better than it did.',
    'Somebody you wronged walks past, sees you at it, and nods.',
  ],
  'jail.worked.done': [
    'That was the last of it. You put the tools away, and that is that.',
    '“That’ll do,” somebody says. “That’s it settled, then.”',
  ],
};
