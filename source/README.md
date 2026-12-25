# Bumper Buddies

A 90 second bumper car party game for 2 to 8 players, made for phones and good on a PC. Hold to charge, let go to
ram, knock everybody else off, and try not to go over the edge yourself.

## Try it

```bash
npm start
```

This prints two addresses: one for this computer and one for phones on the same Wi-Fi. Nothing has to be installed
first. (Playing online between devices needs `https` or `localhost`, so over the Wi-Fi address only the other modes work.)

## Put it on the web

```bash
npm install
npm run build
```

`dist/` then holds the whole game: a page, one script, one style sheet, the fonts and the icons, about 400 KB to
download. Any static web host will do. There is no server to run. The link of an
invitation carries the room: whoever opens it is in. Devices find each other through public message brokers and then
play directly from phone to phone.

Chat apps show a picture next to a link only when they know its full address, so build with the address it will have:

```bash
SITE=https://example.com/bumper-buddies/ npm run build
```

## Change it

- `js/sim/config.js` holds every number that decides how the game feels: speed, boost, bumps, lives, power-ups.
- `js/sim/arenas.js` holds the shapes and the rules of the four arenas.
- `js/sim/` is the game itself, without any graphics. The same moves always give the same round, which online play relies on.
- `js/view/` draws it, `js/view/arenas/` has one file for each arena.
- `js/ui/` and `css/` are the menus and what lies over the picture during a round.
- `js/audio/` makes all sounds and music while you play. There are no sound files.
- `js/net/` is online play. `online.js` is all the menus know of it.
- `web/` holds the icons and the picture for links, which only the web version needs.

`npm test` checks the rules and the online part, with pretend phones that lose their connection, fall asleep and leave.
