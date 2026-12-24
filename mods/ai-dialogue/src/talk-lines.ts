import type { ModApi } from '@lifesim/engine';

export function registerTalkLines(api: ModApi): void {
  api.text('talk.greet.stranger', [
    '"Hi. Can I help you?"',
    '{Name} looks up. "Yes?"',
    '"Oh, hello." {They} wait{s} to see what you want.',
    '"Morning. Or afternoon. Whichever it is."',
    '{Name} glances over. "Sorry, do I know you?"',
    '"Hi there." A careful, friendly look.',
  ]);
  api.text('talk.greet.known', [
    '"Hey, you. What\'s up?"',
    '"Oh, hi again."',
    '"Hey. How are things?"',
    '"Oh, it\'s you! Hi."',
    '{Name} lifts a hand. "Hiya."',
    '"Look who it is."',
  ]);
  api.text('talk.greet.known.mood-high', ['"Hey! Isn\'t it a good day?"', '{Name} is grinning already. "Hi!"']);
  api.text('talk.greet.known.mood-low', ['"Oh. Hi." {They} sound{s} tired.', '{Name} manages a smile. "Hey. Long day."']);
  api.text('talk.greet.friend', [
    '"There you are! How are you doing?"',
    '"Hey! Good to see you."',
    '"Oh, perfect timing. Hi!"',
    '"Hey, you! I was hoping I\'d run into you."',
    '{Name} lights up. "Hi! Come here."',
    '"Finally, a friendly face."',
  ]);
  api.text('talk.greet.friend.stage-close', ['"There\'s my favourite person."', '{Name} hugs you hello.']);
  api.text('talk.greet.unsettled.meet', [
    '"Oh. You. I waited for you, you know."',
    '{Name} folds {their} arms. "So you didn\'t come. I waited."',
    '"I sat there for an hour, you know."',
    '{Name} doesn\'t smile. "You said you\'d come."',
    '"Did something happen? Because I waited."',
  ]);
  api.text('talk.greet.unsettled.repay', [
    '"Hey. About that money you owe me..."',
    '"So. Were you going to pay me back?"',
    '"Not to be awkward, but... the money?"',
    '{Name} clears {their} throat. "So, about what I lent you."',
    '"I could really use that money back, you know."',
  ]);
  api.text('talk.greet.unsettled.help', [
    '"I thought you were going to help me out. What happened?"',
    '"You said you\'d help. I ended up doing it on my own."',
    '{Name} gives you a long look. "I counted on you, you know."',
    '"So, the help you promised. Remember that?"',
    '"I kept a space for you. You never came."',
  ]);
  api.text('talk.greet.tense', [
    '"...What now?"',
    '"Oh. It\'s you."',
    '{Name} sighs. "Yes?"',
    '"What do you want?"',
    '{Name} barely looks up.',
    '"Make it quick."',
  ]);

  api.text('talk.suggest.ask', [
    'How long have you been around here?',
    "What do you do when you're not busy?",
    "What's good around here?",
    "What's the best thing about living here?",
    'Got any plans this week?',
    'Where would you go on a free afternoon?',
  ]);
  api.text('talk.suggest.chat', [
    'Nice place, this.',
    "How's your day going?",
    'Busy day?',
    "Quiet one today, isn't it?",
    'Good to see a familiar face.',
    'I needed a break. You?',
  ]);
  api.text('talk.suggest.joke', [
    "I'd tell you a joke about the weather, but it keeps changing.",
    'Is it me, or is this week a month long?',
    'My plants are doing better than I am. Barely.',
    "I've decided to be a morning person. Starting tomorrow. Probably.",
    'I tried to cook yesterday. The smoke alarm reviewed it.',
  ]);
  api.text('talk.suggest.apologize', [
    "About last time... I'm sorry.",
    'I think I owe you an apology.',
    "I've been thinking about what happened. Sorry.",
    "I didn't handle that well. I'm sorry.",
    'Can we start over?',
  ]);
  api.text('talk.suggest.comfort', [
    'You seem a bit down. Are you okay?',
    'Rough day?',
    'Want to talk about it?',
    'Is everything all right?',
    'You look like you could use a minute.',
  ]);

  api.text('talk.player.ask', [
    'So tell me about yourself.',
    'What keeps you busy these days?',
    'How did you end up here?',
    "What's the best thing that happened to you this week?",
    'Do you like it here?',
    'What would you be doing if you could do anything?',
  ]);
  api.text('talk.player.joke', [
    'You know what they say about this city? Neither do I. I just got here.',
    "I'm told I'm funny. The jury's still out.",
    "I'd tell you a chemistry joke, but I know I wouldn't get a reaction.",
    "I'm on a seafood diet. I see food, and then I panic about the price.",
    "My plants are thriving. I've never watered them. I'm scared to start now.",
  ]);
  api.text('talk.player.comfort', [
    "Hey. Whatever it is, you're handling it.",
    "If you want to talk about it, I'm listening.",
    "That sounds hard. I'm sorry.",
    "You don't have to be fine all the time, you know.",
    "Take your time. I'm not going anywhere.",
  ]);
  api.text('talk.player.apologize', [
    "I'm sorry about before.",
    'I was out of line. Sorry.',
    "I got that wrong. I'm sorry.",
    "I've been thinking about it, and I owe you an apology.",
    "That wasn't fair of me. Sorry.",
  ]);
  api.text('talk.player.promise', [
    "I'll be there next time, I promise.",
    "I won't forget. Promise.",
    'You can count on me this time.',
    "I'll make it up to you. I mean it.",
    "Next time, I'll be there. Early, even.",
  ]);
  api.text('talk.player.flirt', [
    "I have to say, you're the best part of this place.",
    'Is it just me, or is it easy talking to you?',
    "You've got a great laugh, you know that?",
    "I keep finding reasons to come back here. I think it's you.",
    'Is it warm in here, or is it just good company?',
  ]);
  api.text('talk.player.leave', [
    'I should get going. See you around.',
    "Anyway, I'll let you get on. Bye!",
    "I'd better be off. Good talking to you.",
    "Right, I'll leave you to it. Take care.",
    "I've kept you long enough. See you!",
    'I should make a move. This was nice.',
    "Okay, I'm off. Catch you later.",
    "Let's do this again. Bye for now.",
    "I'll get out of your way. See you soon.",
    'Time I was going. Take it easy.',
  ]);

  // The player bringing something up (see talk-topics.ts).
  api.text('talk.topic.ask', [
    "What's your view on {topic}?",
    'Do you ever think about {topic}?',
    'What do you make of {topic}?',
    'Can I ask what you think about {topic}?',
    "Where do you stand on {topic}? I'm curious.",
    'I wanted to ask you about {topic}.',
  ]);
  api.text('talk.topic.theirs', [
    "What's the latest with {topic}?",
    "You haven't told me much about {topic}.",
    'Tell me about {topic}.',
    'I wanted to ask about {topic}.',
    "I'd love to hear about {topic}.",
  ]);
  api.text('talk.topic.news', [
    'So, {topic}. Had you heard?',
    'Someone told me {topic}. Did you know?',
    'Have you heard {topic}?',
    'Did anyone tell you {topic}?',
    "I'm guessing you've heard {topic}?",
  ]);
  api.text('talk.topic.share', [
    'Funny how everything comes back to {topic} lately.',
    'I was just thinking about {topic} on the way here.',
    'I keep thinking about {topic}.',
    "I've had {topic} on my mind today.",
    'I could talk about {topic} for an hour, honestly.',
    "Don't get me started on {topic}. Actually, do.",
  ]);
  api.text('talk.topic.joke', [
    "I've decided to blame everything on {topic}.",
    "One day they'll make a film about {topic}. A slow one.",
    'If one more person mentions {topic}, I get a free coffee.',
    "I'm starting a support group for {topic}. You in?",
    "I'd tell you my joke about {topic}, but it needs work.",
  ]);
  api.text('talk.reply.topic.good', [
    '{Name} brightens. "I could go on about {topic} all day." {They} nearly do{es}.',
    '"I\'m glad you asked." {They} {has} a story about {topic}, and it\'s a good one.',
    '"Oh, {topic}? Right, so..." {They} {is} off, and you listen.',
    '{Name} has plenty to say about {topic}.',
    '"Funny, I was just thinking about that." {They} tell{s} you about {topic}.',
    '"Now you\'re talking." You spend a while on {topic}.',
  ]);
  api.text('talk.reply.topic.meh', [
    '"I suppose so."',
    '{Name} thinks for a second. "Not really my thing."',
    '"Could be. Hard to say."',
    '"Oh, that. I haven\'t given it much thought."',
    '"Mm. It is what it is."',
    '{Name} shrugs. "I don\'t really have a view."',
  ]);
  api.text('talk.reply.topic.bad', [
    '"Not now."',
    '{Name} looks past you. "Is that all you wanted?"',
    '"I don\'t have time for this."',
    '"Can we talk about something else?"',
    '"I\'d rather not get into that."',
    '{Name} lets the subject drop.',
  ]);

  api.text('talk.reply.chat.good', [
    '"Yeah, it\'s not bad at all."',
    '"Ha, I know what you mean."',
    '"Honestly, pretty good so far."',
    '"Can\'t complain. Well, I can, but I won\'t."',
    '{Name} smiles. "It\'s better now, anyway."',
    '"Ha. Same here, honestly."',
    '{They} get{s} going about {topic}, and you let {them}.',
    'Somehow you end up on {topic}. {Name} has a lot to say.',
  ]);
  api.text('talk.reply.chat.good.mood-high', ['"Honestly? Best day in ages."', '{Name} is practically humming. "Good, really good."']);
  api.text('talk.reply.chat.meh', ['"Mm-hm."', '"I guess."', '"Sure."', '"Yeah."', '{Name} nods, half listening.', '"Mm. Could be."']);
  api.text('talk.reply.chat.meh.mood-low', ['"Mm. Sorry, I\'m not much company today."', '{Name} rubs {their} eyes. "Yeah."']);
  api.text('talk.reply.chat.bad', [
    '"Right." {They} look{s} away.',
    '"If you say so."',
    '"Is there something you wanted?"',
    '{Name} checks the time.',
    '"Mm." Nothing more.',
  ]);
  api.text('talk.reply.ask.good', [
    '"Oh, where do I start?" {They} tell{s} you a little about {their} week.',
    '"Not much to tell, but okay..." {They} warm{s} up as {they} talk{s}.',
    '"You really want to know? All right." {They} talk{s} for a while, and you listen.',
    "{Name} thinks about it, then tells you something you didn't expect.",
    '"Funny you should ask." {They} tell{s} you about {their} plans.',
    '"Honestly? Busy, but the good kind."',
    '"Honestly?" {They} tell{s} you about {topic}.',
    '{Name} ends up telling you all about {topic}.',
  ]);
  api.text('talk.reply.ask.meh', [
    '"This and that."',
    '"Oh, you know. Things."',
    '"Same as ever."',
    '{Name} shrugs. "Nothing exciting."',
    '"Work, mostly. You know how it is."',
  ]);
  api.text('talk.reply.ask.bad', [
    '"That\'s a bit personal."',
    '"Why do you want to know?"',
    '"I don\'t really talk about that."',
    '{Name} changes the subject.',
    '"Let\'s not."',
  ]);
  api.text('talk.reply.joke.good', [
    '{Name} laughs. "Okay, that was good."',
    '"Ha! Where did that come from?"',
    '{Name} snorts, then looks annoyed at having snorted.',
    '"Stop it. I\'m supposed to be serious today."',
    '{Name} laughs properly, head back.',
  ]);
  api.text('talk.reply.joke.meh', ['A polite smile.', '"...Sure."', '"Heh."', '{Name} smiles, just about.', '"Okay, okay."']);
  api.text('talk.reply.joke.bad', [
    '"Was that supposed to be funny?"',
    "{Name} doesn't laugh.",
    '"Not really the time."',
    '{Name} gives you a flat look.',
    '"Right. Hilarious."',
  ]);
  api.text('talk.reply.comfort.good', [
    '"Thanks. I mean it."',
    '{Name} lets out a breath. "Yeah. Thanks for asking."',
    '"I didn\'t know I needed someone to ask. Thank you."',
    '{Name}\'s shoulders drop a little. "It helps, talking."',
    '"You\'re kind. It\'s been a week."',
  ]);
  api.text('talk.reply.comfort.meh', [
    '"I\'m fine. Really."',
    '"It\'s nothing."',
    '"Just tired, I think."',
    '{Name} shrugs it off. "I\'ll be okay."',
    '"Don\'t worry about me."',
  ]);
  api.text('talk.reply.comfort.bad', [
    '"I don\'t need a pep talk."',
    '"I\'d rather not get into it."',
    '"You don\'t know anything about it."',
    '{Name} stiffens. "I\'m fine."',
    '"Please don\'t."',
  ]);
  api.text('talk.reply.flirt.good', [
    '{Name} grins. "Smooth."',
    '"Oh? Go on, then."',
    '{Name} laughs and looks away, pleased.',
    '"Careful. I might start believing you."',
    '"You\'re not so bad yourself."',
  ]);
  api.text('talk.reply.flirt.meh', [
    '"Ha. Okay."',
    '{Name} raises an eyebrow and lets it pass.',
    '"Is that so?"',
    '{Name} smiles, unreadable.',
    '"Nice try."',
  ]);
  api.text('talk.reply.flirt.bad', [
    '"Let\'s keep it friendly."',
    '"Uh. No."',
    '{Name} takes a step back.',
    '"I\'m not interested. Sorry."',
    '"That\'s not how I see us."',
  ]);
  api.text('talk.reply.apologize.good', [
    '"Thanks. Let\'s forget it."',
    '"Okay. Apology accepted."',
    '"I appreciate that. Really."',
    '{Name} nods slowly. "Okay. We\'re good."',
    '"Thank you for saying it."',
  ]);
  api.text('talk.reply.apologize.meh', ['"Fine."', '"Okay."', '"Right."', '{Name} nods without much warmth.', '"Noted."']);
  api.text('talk.reply.apologize.bad', [
    '"Words are cheap."',
    '"We\'ll see."',
    '"Sorry doesn\'t fix it."',
    '{Name} shakes {their} head.',
    '"I\'m not ready to hear that."',
  ]);
  api.text('talk.reply.promise.good', [
    '"I\'ll hold you to that."',
    '"Okay. Deal."',
    '"Good. I\'d like that."',
    '{Name} smiles. "Don\'t make me wait."',
    '"All right. I believe you."',
  ]);
  api.text('talk.reply.promise.meh', [
    '"Sure you will."',
    '"We\'ll see."',
    '"Mm. We\'ll see."',
    "{Name} doesn't look convinced.",
    '"If you say so."',
  ]);
  api.text('talk.reply.promise.bad', [
    '"Don\'t make promises you can\'t keep."',
    '"You said that last time."',
    '{Name} laughs, not kindly. "Sure."',
    '"I\'ll believe it when I see it."',
    '"Promises are easy."',
  ]);
  api.text('talk.reply.rude.bad', [
    '"Wow. Okay."',
    '{Name} stares at you. "Excuse me?"',
    '"I don\'t have to listen to this."',
    '"There\'s no need for that."',
    '{Name} turns away from you.',
  ]);

  api.text('talk.bye.good', [
    '"See you around!"',
    '"Bye! Don\'t be a stranger."',
    '"Take care of yourself!"',
    '"That was nice. See you soon."',
    '{Name} waves. "Bye for now!"',
  ]);
  api.text('talk.bye.good.stage-close', ['"Text me later, yeah?"', '{Name} squeezes your arm. "See you soon."']);
  api.text('talk.bye.plain', [
    '"Bye."',
    '"Okay. See you."',
    '"Bye, then."',
    '{Name} nods. "See you."',
    '"Right. Bye."',
    '"See you around."',
    '{Name} lifts a hand. "Later."',
    '"Take care."',
    '"Mm. Bye."',
  ]);
}
