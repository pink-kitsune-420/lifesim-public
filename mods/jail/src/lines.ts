// What it is like in there, in words. Any setting can add its own under the same keys.
export const LINES: Readonly<Record<string, readonly string[]>> = {
  'jail.bailed': [
    'You sign your name twice and leave {sum} on the table. The door opens. It is only for now, they say.',
    '{sum} goes into an envelope with your name on it. “Don’t make us come and find you,” somebody says.',
  ],
  'jail.bailed.by': [
    '{name} counts out {sum} without looking at you, and then does look at you. The door opens. It is only for now.',
    '{sum}, in {name}’s own handwriting. You walk out into the light together.',
  ],
  'jail.court.up': [
    'They fetch you up. The room is higher than you remember rooms being. Everybody stands for {judge}, and then sits, except you.',
    'Keys, stairs, a door held open. {judge} already there, reading something about you.',
  ],
  'jail.court.taken': [
    'They walk you to a van with small windows. Streets go by in slices. Then stairs, a door, and {judge}, already reading.',
    'Out through the gate, for the first time in a while. At {place} everybody stands for {judge}, and then sits, except you.',
  ],
  'jail.court.back': [
    'The same way back, with the streets going by the other way round.',
    'Back through the gate. Somebody ticks you off on a list.',
  ],
  'jail.visit.table': [
    'They fetch you to the room by the gate. A table, two chairs, and {name} on one of them.',
    'A door, a corridor, another door. {name} gets up from a small table when you come in.',
  ],
  'jail.plead.sorry': [
    'You say that you are sorry. It comes out smaller than you meant it, and truer.',
    'You don’t dress it up. You did it, and you wish you hadn’t.',
  ],
  'jail.plead.explain': [
    'You tell it from the beginning, the way it looked from where you were standing.',
    'You say that it wasn’t like that, and then you say what it was like.',
  ],
  'jail.plead.friend': [
    '{name} stands up, holding on to the bench in front, and says who you are when nobody is looking.',
    'You had not expected {name} to be this good at it. Somebody at the back nods.',
  ],
  'jail.plead.quiet': ['You say nothing. It is written down that you said nothing.', 'You look at the floor. The clock gets louder.'],
  'jail.ruled.cleared': [
    'A page is turned over, and then the folder is shut. You can go.',
    '“That is not what was described to me,” is the answer. And then: “Go home.”',
  ],
  'jail.ruled.less': ['There is a long look, and a shorter sentence.', '“Not nothing,” comes the answer. “But not all of it, either.”'],
  'jail.ruled.same': [
    'Nothing changes in the face across from you, and nothing changes on the paper.',
    '“It stands,” is all that is said, and they are already reading the next one.',
  ],
  'jail.over.cleared': ['Nobody walks beside you on the way out. It feels strange.', 'You keep waiting for somebody to call you back. Nobody does.'],
  'jail.sent': [
    'You write a few lines to {name}, and cross most of them out. Somebody takes the note.',
    'Somebody going that way will tell {name}. You try to imagine the face.',
  ],
  'jail.friend.no': [
    'Word comes back from {name}: not today. It is a kind note, and it is a no.',
    '{name} can’t come, somebody tells you. They don’t say why, and you don’t ask.',
  ],
  'jail.friend.pays': [
    '{name} is standing on the other side with a purse out. “How much?” Then, to you: “Don’t say anything.”',
    '“{sum},” says {name}. “I’ve had worse days.” It is clear that there were not many.',
  ],
  'jail.friend.speaks': [
    '{name} comes, and holds on to a bar with one hand while you talk. “I’ll tell them what you’re like,” says {name}.',
    '“I haven’t got that sort of money,” says {name}. “But I can stand up and say something.”',
  ],
  'jail.chored': [
    'It is dull, and the hour goes faster than any other hour in here.',
    'Your hands know what to do after a while, and leave you alone with your thoughts.',
    'Somebody checks it, grunts, and makes a mark next to your name.',
  ],
  'jail.loosened': [
    'You stop whenever there are footsteps. By the end {weak} moves, if you know where to push.',
    'An hour for the width of a fingernail. You brush the dust under the blanket.',
    'A little more. You press it all back so that nobody would see.',
  ],
  'jail.loosen.heard': [
    'A light in your face. They look at {weak}, and then at you, for a long time.',
    '“What’s that noise?” It was you, and now it isn’t. Somebody comes with tools and mends it.',
  ],
  'jail.escape.caught': [
    'You get as far as the corridor, and there somebody is, with a cup in one hand.',
    'It gives, all at once, and makes a noise like the end of the world.',
  ],
  'jail.escape.out': [
    'It gives. You wait for a shout, and there isn’t one. Then you are outside, in what you are wearing. Everything else is still in {kept}.',
    'Nobody looks up. You walk, you do not run, until the corner. Your things are still in {kept}, and by the morning they will be looking for you.',
  ],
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
  'jail.next': [
    'Somebody coughs on the other side of the wall. “{name},” says the voice. “In for {what}. You?”',
    'You are not alone in here. {name} is in the next cell, for {what}, and has already worked out who you are.',
  ],
  'jail.next.new': [
    'Keys, boots, a door. They have brought in {name}, for {what}.',
    'There is somebody in the next cell now: {name}. It was {what}, says whoever has the keys.',
  ],
  'jail.wall': [
    'You talk to {name} through the wall. It is easier than talking to a face.',
    '{name} tells you about {what}. In this version it was nearly somebody else’s fault.',
    '“What’s the first thing you’ll do?” asks {name}. You both take a long time over the answer.',
    '{name} knows a game that you can play by knocking on the wall. You lose twice.',
  ],
  'jail.wall.close': [
    '{name} says something so quietly that you have to put your ear to the wall. You are glad you did.',
    '“When we’re out of here,” says {name}, “I’ll buy you a proper dinner.” You think that is meant.',
    'You and {name} say nothing for a while, one on each side of the wall. It is good company.',
  ],
  'jail.shared': [
    'You push half of it through to {name}. For a moment there is no answer at all, and then: “Thank you.”',
    '{name} takes it, and gives you back the better piece.',
  ],
  'jail.visit.comes': [
    'Somebody says your name, and it is {name}, standing at the bars in a good coat.',
    '{name} has come to see you, and looks at everything in here except you, and then at you.',
  ],
  'jail.visit.brings': [
    '{name} has come, with something wrapped in a cloth. “Eat it while it’s warm.”',
    '{name} is at the bars, and has cooked. They have looked it over for files and found only onions.',
  ],
  'jail.visit.talk': [
    '{name} tells you everything that has happened out there. It is not much, and you want to hear all of it.',
    'You talk about nothing for a while, the two of you, as if there were a table between you and not a door.',
    '“You look all right,” says {name}. You both know what that is worth, and it still helps.',
  ],
  'jail.visit.comes.table': [
    '{name} looks at everything in the room except you, and then at you.',
    'For a while neither of you knows how to start. Then {name} tells you about the weather.',
  ],
  'jail.visit.brings.table': [
    '{name} pushes something wrapped in a cloth across the table. “Eat it while it’s warm.”',
    '{name} has cooked. They looked it over for files at the gate, and found only onions.',
  ],
  'jail.visit.over.table': [
    '“Time,” somebody says. {name} holds your hand across the table a moment longer, and goes.',
    'Two chairs scrape. You go out by one door and {name} by the other.',
  ],
  'jail.friend.speaks.table': [
    '{name} leans over the table. “I’ll tell them what you’re like.”',
    '“I haven’t got that sort of money,” says {name}. “But I can stand up and say something.”',
  ],
  'jail.visit.over': [
    '“Time,” somebody says. {name} puts a hand flat on the bars for a moment, and goes.',
    '{name} has to go. You listen to the footsteps for as long as there are any.',
  ],
  'jail.see': [
    '{name} gets up when it is you. “For {what},” says {name}, before you can ask. “{left} to go.”',
    '“You came,” says {name}. You talk about small things. There are still {left} to go.',
    '{name} makes a joke about the food, and then doesn’t. {left} more, for {what}.',
  ],
  'jail.fed.them': [
    '{name} eats half of it before saying anything, and then says thank you.',
    'You pass it through the bars. {name} holds it for a bit first, just to hold it.',
  ],
  'jail.bought': [
    'You count out {sum}. A door opens somewhere, and there is {name}, blinking. “You didn’t have to do that.”',
    '{sum}, a signature, a key. {name} walks out next to you and doesn’t let go of your sleeve until the street.',
  ],
  'jail.yard.out': [
    'A door you had not noticed is opened, and there is air behind it.',
    '“An hour,” somebody says. You stand in the light until your eyes have got used to it.',
  ],
  'jail.yard.in': ['“That’s your hour.” The door again, the corridor, your own four walls.', 'In you go. It is darker than it was before.'],
  'jail.keeper.kind': [
    '{name} asks whether you are warm enough, and waits for the answer.',
    '{name} has been thinking about you, it turns out, and has found you a second blanket.',
  ],
  'jail.keeper.strict': [
    '“Hands where I can see them,” says {name}. After a while: “Did you sleep?” It is asked like a rule.',
    '{name} answers what you ask, and nothing else, and is never late with anything.',
  ],
  'jail.keeper.greedy': [
    '{name} mentions, to nobody, that keys are heavy and wages are light.',
    '“Everything can be had,” says {name}, looking at the ceiling. “I’m only saying.”',
  ],
  'jail.keeper.easy': [
    '{name} has a chair out in the corridor, and tells you a story with no end to it.',
    '“You’re no trouble,” says {name}, and gives you half of a newspaper. It is the half with the puzzles.',
  ],
  'jail.favour.no': [
    '“No,” says {name}. It doesn’t sound unkind. It doesn’t sound like it will change, either.',
    '{name} thinks about it for longer than you expected. “Ask me when I know you better.”',
  ],
  'jail.favour.greedy': [
    'It is gone before you have quite let go of it. {name} remembers something that needs doing at the other end of the building. That may take three hours.',
  ],
  'jail.favour.yes': [
    '{name} comes back with a hot drink, a heel of cake and something to read. “You didn’t get that from me.”',
    '“Go on, then,” says {name}. You get a second helping, and somebody to eat it with.',
  ],
};
