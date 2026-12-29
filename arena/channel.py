"""Tumblora: 3 Shorts a day, rotating the arena games. Each Short is uploaded ~2 h early as 'scheduled' so YouTube
publishes it exactly at 11:00 AM, 4:00 PM and 8:00 PM IST. Title/description/tags per game, best-moment thumbnail.
  python -m arena.channel [--dry] [--game race]"""
import argparse
import datetime as dt
import importlib
import json
import logging
import os
import random
import re
import time
from pathlib import Path

log = logging.getLogger("tumblora")
ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "out" / "tumblora"
HISTORY = ROOT / "data" / "tumblora.json"
# 16 games, 3 a day: every game once per cycle (~5 days) before any repeats. "lv_" = the older Levelora games
# (rendered fresh, never re-uploads); battle/plinko/rings/paint have newer arena versions, so those are left out.
# 24 Nov: the "lv_" games are gone from Tumblora (the same games run on Levelora = duplicate content across channels).
ORDER = ["race", "3d_obstacle", "battle", "plinko", "rings", "colorwar", "spintop", "hexagon", "funnel", "tower", "lava",
         # crash tests removed from the rotation (23 Nov: the user stopped them; code kept in arena3d/games/crash.js)
         "3d_sumo", "3d_paint", "3d_plinko3d", "3d_marble", "3d_tilefall",
         "3d_dinorace", "3d_zombie", "3d_heroes", "3d_bridge", "3d_kinghill", "3d_tugwar", "3d_dodgeball", "3d_penalty",
         "3d_skydrop", "3d_hideseek",
         # 6 Dec: cute kawaii animal games (arena3d/games/cute.js)
         "3d_chairs", "3d_snowball", "3d_eat", "3d_tramp", "3d_pillow", "3d_pool", "3d_cake",
         # 20 Dec: HD Blender physics videos (rendered in the public repo blender-sims, see arena/blender_fetch.py)
         "3d_bl_soft", "3d_bl_press", "3d_bl_marbles", "3d_bl_drape"]
SLOTS_UTC = [(5, 30), (11, 30), (14, 30)]  # 11:00 AM, 5:00 PM, 8:00 PM IST (24 Nov: 3 better Shorts beat 4)

TITLES_3D = {"obstacle": ["Which Runner Wins? 3D Obstacle Run", "Pick Your Runner! Only 1 Can Win 🏃",
                          "8 Runners vs Crazy Obstacles 😱", "Photo Finish? 3D Obstacle Race"]}
TITLES_3D.update({
    "crash:speeds": ["50 vs 800 KM/H Crash Test 😱 Will The Driver Survive?", "Car Hits A Wall At 800 KM/H 💥",
                     "At What Speed Is It Too Late? Crash Test", "Crash Test: 50 → 800 KM/H 😳"],
    "crash:vehicles": ["Which Vehicle Survives The Crash? 💥", "Go-Kart vs Truck vs Train: Crash Test 😱",
                       "Same Speed, 5 Vehicles... Who Survives?", "Crash Test: Which One Would You Drive? 🚗"],
    "crash:launch": ["5 Vehicles vs Wall At 1000 KM/H 💥", "1000 KM/H Crash Test 😱 Anyone Survive?",
                     "What Happens At 1000 KM/H? 🚀", "Train vs Wall At 1000 KM/H 😳"],
    "crash:crush": ["10 Ton Drop Crash Test 😱 Who Survives?", "10 Ton Slab vs 5 Vehicles 💥",
                    "Which Car Survives The Crush? 💥", "Crush Test: Small Car vs Truck 📦"],
    "crash:train": ["Train vs Car Crash Test 🚆 Will The Driver Survive?", "40 vs 300 KM/H Train Crash Test 😱",
                    "Never Stop On Train Tracks... 🚆💥", "Train Hits 5 Cars: Who Survives?"],
})
TITLES_3D.update({
    "sumo": ["Sumo Push: Last One Standing Wins 🏆", "Pick Your Fighter! Who Stays On The Ring? 😱",
             "8 Players, 1 Shrinking Ring 🔥", "Don't Fall In The Water! Sumo Push"],
    "paint": ["Paint War 3D: Which Color Takes Over? 🎨", "Pick A Color! 4 Teams Paint The Floor 🖌️",
              "The Closest Paint War Ever 😱", "Red vs Blue vs Yellow vs Green 🎨"],
    "plinko3d": ["Which Ball Hits The x10 Jackpot? 🎯", "Plinko Drop 3D: Pick A Ball!",
                 "8 Balls, 1 Jackpot 😱 Plinko", "Wait For The Last Ball... 🎯"],
    "marble": ["Marble Race 3D: Pick Your Marble! 🏁", "8 Marbles Down A Crazy Tower 😱",
               "Photo Finish Marble Race 🏆", "Which Marble Wins? 🔮"],
    "tilefall": ["Tile Fall: Last One Standing Wins 😱", "Every Tile You Touch Falls... 🟪",
                 "Pick Your Player! The Floor Is Falling 😳", "8 Players, 2 Floors, 1 Winner 🏆"],
})
TITLES_3D.update({
    "dinorace": ["Dino Rampage: Which Dinosaur Wins The Race? 🦖", "T-Rex vs Raptor vs Long Neck: Jungle Race 🦕",
                 "6 Dinosaurs, 1 Meteor Shower 😱", "Pick Your Dino Before The Meteors Hit! ☄️"],
    "zombie": ["Zombie Escape: Who Reaches The Chopper? 🧟", "8 People vs A Zombie Horde 😱",
               "Only A Few Escape The Zombies... 🚁", "Bitten = Zombie! Who Survives? 🧟"],
    "heroes": ["Hero Clash: Which Power Wins? ⚡🔥", "8 Superheroes, 1 Rooftop, 1 Winner 🦸",
               "Fire vs Ice vs Lightning: Hero Battle 😱", "Pick Your Hero! Last One Standing 🏆"],
    "bridge": ["Bridge of Doom: T-Rex Chase! 🦖", "Run Across The Breaking Bridge! 😱",
               "Who Makes It Across? The T-Rex Is Coming 🦖", "The Bridge Is Falling Apart... 😳"],
    "kinghill": ["Dino King of the Hill 👑 Who Rules The Volcano?", "6 Dinosaurs Fight For The Crown 🦖",
                 "The Lava Is Rising! King Of The Hill 🌋", "Which Dino Becomes King? 👑"],
    "tugwar": ["Animal Tug of War: Who Is Strongest? 🐴", "Horse vs Wolf vs Zebra: Tug of War 😱",
               "Who Gets Dragged Into The Mud?", "Animal Tug of War Tournament 🏆"],
    "dodgeball": ["Dodgeball Showdown: Red or Blue? 🔴🔵", "The Craziest Dodgeball Game 😱",
                  "Catch It Or You're Out! Dodgeball", "5 vs 5 Dodgeball: Who Wins? 🏆"],
    "penalty": ["Penalty Shootout vs A T-Rex Goalkeeper 🦖⚽", "Can Anyone Score On The Dino Keeper? 😱",
                "T-Rex In Goal! Penalty Shootout ⚽", "Goal Or Save? Dino Keeper Penalties"],
    "skydrop": ["Sky Drop: Who Lands On The Bullseye? 🪂", "8 Skydivers, 1 Tiny Island 😱",
                "Parachute Challenge: Hit The Target! 🎯", "Don't Miss The Island! Sky Drop 🌊"],
    "hideseek": ["Hide And Seek With A T-Rex 🦖", "Where Would You Hide From A T-Rex? 😱",
                 "The T-Rex Is Counting... Hide! 🦖", "Who Hides Best From The Dinosaur?"],
})
TITLES_3D.update({
    "chairs": ["Musical Chairs With Cute Animals 🎵🪑", "The Music Stops... Who Gets A Seat? 😱",
               "Cutest Musical Chairs Ever 🐼🐸", "Pick Your Animal! Musical Chairs 🎶"],
    "snowball": ["Snowball Fight: Red Team vs Blue Team ❄️", "Cute Animals Snowball Battle ☃️",
                 "3 Hits And You're FROZEN! 🧊", "Pick A Team! Snowball Fight ❄️"],
    "eat": ["Donut Eating Contest 🍩 Who Eats 12 First?", "Cute Animals vs 12 Donuts 😋",
            "Their Bellies Got SO Big 🍩😂", "Pick Your Animal! Donut Contest 🍩"],
    "tramp": ["Trampoline To The Stars ⭐ Who Bounces Highest?", "Every Bounce Goes Higher... 😱",
              "Cute Animals Jump To The Sky ☁️", "Pick One! Who Touches The Star? ⭐"],
    "pillow": ["Midnight Pillow Fight 🛏️ Last One On The Bed Wins", "Cute Animals Pillow Fight 😂",
               "Don't Fall Off The Bed! Pillow Fight 🛏️", "Pick Your Fighter! Pillow Battle ☁️"],
    "pool": ["Pool Float Race 🏊 Pick A Swimmer!", "Cute Animals Rubber Ring Race 🛟",
             "Oh No, The Ring Popped! 😱 Pool Race", "Who Wins The Pool Party Race? 🏆"],
    "cake": ["Cake Tower Bake-Off 🎂 Who Gets The Cherry?", "Stack The Perfect Cake! 🍰",
             "Cute Animals Cake Stacking Challenge 🎂", "So Satisfying... Cake Tower 🍒"],
})
_CRASH = ["crash test", "car crash", "crash simulation", "3d crash", "survival test", "physics simulation"]
BL_TITLES = {
    "bl_soft": ["0% vs 100% Soft 😳 Watch It Change", "How Soft Can It Get? 🍮", "Hard vs Soft vs Jelly... Satisfying 😌",
                "Which Softness Gets Through The Hole? 🤔"],
    "bl_press": ["Jelly vs Hydraulic Press 😌 So Satisfying", "Pressing A Giant Jelly 🍮 Wait For It",
                 "Jelly Under Pressure... Does It Survive? 😳", "Most Satisfying Jelly Squish 😌"],
    "bl_marbles": ["1000 Marbles vs One Jar 🫙 Will It Fill?", "Pouring 1000 Marbles... So Satisfying 😌",
                   "Marble Waterfall Into A Glass Jar ✨", "Can This Jar Hold 1000 Marbles? 🤔"],
    "bl_drape": ["What's Under The Silk? 👀 Guess The Shapes", "Silk Falls On Hidden Shapes... Can You Guess? 🤔",
                 "Satisfying Silk Drop 😌 Guess What's Under", "Only 1% Can Guess The Hidden Shapes 👀"],
}
BL_TAGS = ["satisfying", "blender", "physics simulation", "3d animation", "oddly satisfying", "soft body", "asmr"]
TAGS_3D = {"obstacle": ["obstacle course", "3d race", "obstacle run", "which one wins", "race game"],
           "crash:speeds": _CRASH + ["high speed crash"], "crash:vehicles": _CRASH + ["vehicle crash test"],
           "crash:launch": _CRASH + ["1000 kmh"], "crash:crush": _CRASH + ["crush test"],
           "crash:train": _CRASH + ["train vs car", "train crash"],
           "sumo": ["sumo game", "push game", "last one standing", "battle royale", "3d game"],
           "paint": ["paint war", "color war", "territory game", "which color wins", "3d game"],
           "plinko3d": ["plinko", "plinko 3d", "jackpot", "plinko balls", "3d game"],
           "marble": ["marble race", "marble run", "3d race", "which one wins", "race game"],
           "tilefall": ["tile fall", "floor is falling", "last one standing", "elimination game", "3d game"],
           "dinorace": ["dinosaur race", "t rex", "dinosaurs", "jurassic race", "dino game"],
           "zombie": ["zombie escape", "zombies", "zombie apocalypse", "survival game", "3d game"],
           "heroes": ["superhero battle", "superpowers", "hero battle", "last one standing", "3d game"],
           "bridge": ["t rex chase", "breaking bridge", "dinosaur", "escape game", "3d game"],
           "kinghill": ["king of the hill", "dinosaurs", "volcano", "lava", "dino game"],
           "tugwar": ["tug of war", "animals", "strongest animal", "animal battle", "3d game"],
           "dodgeball": ["dodgeball", "red vs blue", "team battle", "sports game", "3d game"],
           "penalty": ["penalty shootout", "football", "soccer", "t rex goalkeeper", "dino game"],
           "skydrop": ["skydiving", "parachute", "bullseye", "sky challenge", "3d game"],
           "hideseek": ["hide and seek", "t rex", "dinosaur", "hiding game", "3d game"],
           "chairs": ["musical chairs", "cute animals", "party game", "kawaii", "3d game"],
           "snowball": ["snowball fight", "red vs blue", "cute animals", "winter", "3d game"],
           "eat": ["eating contest", "donuts", "cute animals", "food challenge", "3d game"],
           "tramp": ["trampoline", "jump challenge", "cute animals", "satisfying", "3d game"],
           "pillow": ["pillow fight", "sleepover", "cute animals", "last one standing", "3d game"],
           "pool": ["pool race", "swimming", "cute animals", "summer", "3d game"],
           "cake": ["cake stacking", "satisfying", "cute animals", "baking", "3d game"]}
TITLES = {
    "spintop": ["Spin Top Battle: Last One Spinning Wins 🌀", "8 Spinning Tops, 1 Winner 😱 Pick One!", "Which Spin Top Survives? 🌀", "The Closest Spin Top Battle Ever 😳"],
    "hexagon": ["Last One Inside The Hexagon Wins 😱", "The Walls Are Breaking... Who Survives? 🔷", "Pick One Before The Hexagon Breaks!", "8 Balls vs A Breaking Hexagon 😳"],
    "funnel": ["180 Balls + 8 Racers Down A Crazy Machine 😱", "Which Fruit Reaches The Bottom First? 🍉", "Funnel Rush: Pick Your Racer! 🏁", "The Most Satisfying Ball Race 😍"],
    "tower": ["Last One On The Tower Wins 🏗️", "Wrecking Ball vs 8 Monsters 😱 Who Stays Up?", "Tower Topple: Pick Who Survives! 💥", "The Tower Is Falling... 😳"],
    "lava": ["The Floor Is Lava! Who Survives? 🌋", "8 Animals vs Rising Lava 😱", "Climb Or Burn! Floor Is Lava 🔥", "Pick One! The Lava Is Coming 🌋"],
    "race": ["Which Critter Wins The Race? 🏁", "Pick Your Racer Before It Starts! 🐷🐸🐱",
             "Photo Finish Race 😱", "8 Critters, 1 Winner 🏆 Race"],
    "battle": ["Robot Battle Royale 🤖 Who Survives?", "Pick Your Robot! Last One Standing ⚔️",
               "{N} Robots Enter, 1 Wins 🏆", "The Comeback Is Crazy 😱 Robot Battle"],
    "plinko": ["Which Fruit Hits The x10 Jackpot? 🍎", "Fruit Plinko Party 🎯 Pick One!",
               "Only 1 Fruit Gets x10... 😱", "Plinko Drop: Who Wins? 🍉"],
    "rings": ["Can The Monster Escape {R} Rings? 👾", "This Is SO Satisfying... Ring Escape",
              "{R} Spinning Rings vs 1 Monster 😱", "Wait For The Last Ring... 🌀"],
    "colorwar": ["Which Candy Colour Takes Over? 🍬", "Colour War: Pick A Colour NOW! 🎨",
                 "The Closest Colour Battle Ever 😱", "4 Colours, 1 Winner 🏆 Colour War"],
}
TAGS = {
    "spintop": ["spinning tops", "spin top battle", "top battle", "last one standing"],
    "hexagon": ["hexagon", "bouncing balls", "last one standing", "satisfying physics"],
    "funnel": ["marble race", "ball machine", "funnel", "satisfying balls"],
    "tower": ["tower collapse", "wrecking ball", "physics destruction", "last one standing"],
    "lava": ["floor is lava", "lava escape", "platform jump", "survival game"],
    "race": ["marble race", "critter race", "race game", "which one wins"],
    "battle": ["robot battle", "ball battle", "battle royale", "last one standing"],
    "plinko": ["plinko", "fruit game", "plinko balls", "jackpot"],
    "rings": ["ring escape", "bouncing ball", "escape the rings", "satisfying"],
    "colorwar": ["color war", "territory war", "color battle", "paint war"],
}


# keyword-first first line (what people search for) + 5 focused hashtags per game
ABOUT = {
    "3d_chairs": ("Musical chairs at a garden party with 6 cute animals: the music stops, everybody runs for a seat, one is out every round.", ["musicalchairs", "cuteanimals", "kawaii", "partygame", "3danimation"]),
    "3d_snowball": ("Snow day! Red team vs blue team snowball fight with cute animals. 3 hits and you're frozen in an ice block.", ["snowballfight", "cuteanimals", "redvsblue", "winter", "3danimation"]),
    "3d_eat": ("Donut eating contest: 4 cute animals, 12 donuts each, bellies getting bigger... Sugar rush, hiccups and tummy aches!", ["eatingcontest", "donuts", "cuteanimals", "kawaii", "3danimation"]),
    "3d_tramp": ("Trampoline to the stars: every bounce goes higher, watch out for the bird! First to touch the golden star wins.", ["trampoline", "cuteanimals", "challenge", "satisfying", "3danimation"]),
    "3d_pillow": ("Midnight pillow fight on a giant bed: feathers everywhere, fall off the bed and you're out. Last one standing wins.", ["pillowfight", "sleepover", "cuteanimals", "funny", "3danimation"]),
    "3d_pool": ("Pool party race on rubber rings: turbo paddles, beach ball bonks, a giant rubber duck and a popped ring!", ["poolparty", "race", "cuteanimals", "summer", "3danimation"]),
    "3d_cake": ("Cake tower bake-off in candy land: drop each cake layer at the perfect moment. First to 10 layers gets the cherry on top.", ["cakestacking", "satisfying", "cuteanimals", "baking", "3danimation"]),
    "3d_dinorace": ("6 dinosaurs race through a prehistoric jungle: T-Rex, Raptor, Triceratops, Stegosaurus, Brachiosaurus and Parasaurolophus jump logs, cross a river and dodge a meteor shower.", ["dinosaur", "trex", "jurassic", "dinosaurrace", "3danimation"]),
    "3d_zombie": ("Zombie apocalypse escape: 8 people run through a ruined city to the rescue helicopter while a zombie horde chases them. Bitten = zombie!", ["zombie", "zombieapocalypse", "survival", "escape", "3danimation"]),
    "3d_heroes": ("Superhero battle royale on a rooftop: fire vs ice vs lightning vs super strength. 8 original heroes, 1 winner.", ["superhero", "superpowers", "battle", "battleroyale", "3danimation"]),
    "3d_bridge": ("A T-Rex chases 8 people across a breaking rope bridge over a canyon. Planks fall, who makes it across?", ["trex", "dinosaur", "chase", "escape", "3danimation"]),
    "3d_kinghill": ("Dinosaur king of the hill on an erupting volcano: T-Rex, Triceratops and friends fight for the crown while the lava rises.", ["dinosaur", "trex", "volcano", "kingofthehill", "3danimation"]),
    "3d_tugwar": ("Animal tug of war tournament: horse vs zebra vs wolf vs stag. Who is the strongest animal? The loser goes in the mud!", ["animals", "tugofwar", "strongestanimal", "animalbattle", "3danimation"]),
    "3d_dodgeball": ("5 vs 5 dodgeball showdown, red team vs blue team. Catch the ball and your teammate comes back in!", ["dodgeball", "redvsblue", "sports", "teambattle", "3danimation"]),
    "3d_penalty": ("Penalty shootout against a T-Rex goalkeeper! 6 players, 12 shots, can anyone score on the dinosaur keeper?", ["penalty", "football", "soccer", "trex", "3danimation"]),
    "3d_skydrop": ("8 skydivers jump from a plane and try to land their parachute on a tiny island bullseye. Wind gusts and birds make it hard!", ["skydiving", "parachute", "bullseye", "challenge", "3danimation"]),
    "3d_hideseek": ("Hide and seek with a T-Rex in the park: 7 people hide, the dinosaur counts to 10 and hunts them down.", ["hideandseek", "trex", "dinosaur", "hiding", "3danimation"]),
    "3d_obstacle": ("3D obstacle course race: 8 runners vs swinging hammers, sweepers and sliding walls. Only one wins!", ["obstaclecourse", "race", "runner", "fallguys", "3danimation"]),
    "3d_sumo": ("Sumo push battle: 8 fighters on a shrinking ring above the sea. Last one standing wins.", ["sumo", "battle", "lastonestanding", "pushbattle", "3danimation"]),
    "3d_paint": ("Paint war 3D: 4 colour teams paint the floor. Which colour takes over the arena?", ["paintwar", "colorbattle", "redvsblue", "satisfying", "3danimation"]),
    "3d_plinko3d": ("3D plinko: 8 balls bounce down a glowing peg board into x10 jackpot slots. Which ball wins?", ["plinko", "jackpot", "satisfying", "marbles", "3danimation"]),
    "3d_marble": ("3D marble race down a zig-zag tower: bumpers, spinners and gates. Pick your marble!", ["marblerace", "marblerun", "satisfying", "race", "3danimation"]),
    "3d_tilefall": ("Tile fall: every tile you step on drops. 8 players, 2 floors, last one standing wins.", ["tilefall", "lastonestanding", "elimination", "challenge", "3danimation"]),
    "spintop": ("Spinning top battle in a bowl arena: 8 tops crash, sparks fly, the slower top loses spin. Last one spinning wins.", ["spintop", "battle", "satisfying", "physics", "animation"]),
    "hexagon": ("8 balls bounce inside a spinning hexagon while the walls break one by one. Last one inside wins.", ["hexagon", "bouncingball", "satisfying", "physics", "oddlysatisfying"]),
    "funnel": ("180 tiny balls and 8 fruit racers pour down a giant machine: funnels, spinning paddles and a peg forest.", ["marblerace", "ballmachine", "satisfying", "physics", "oddlysatisfying"]),
    "tower": ("A wrecking ball and cannonballs smash a block tower with 8 monsters on it. Last one still up wins.", ["towercollapse", "wreckingball", "destruction", "physics", "satisfying"]),
    "lava": ("The floor is lava! 8 animals jump up moving platforms while the lava rises faster and faster.", ["floorislava", "lava", "survival", "platformer", "animation"]),
    "race": ("Critter marble race with physics: pick your racer before the start!", ["marblerace", "race", "satisfying", "physics", "animation"]),
    "battle": ("Robot battle royale: bouncing robots fight, last one standing wins.", ["robotbattle", "battleroyale", "satisfying", "physics", "animation"]),
    "plinko": ("Fruit plinko: which fruit hits the x10 jackpot?", ["plinko", "jackpot", "satisfying", "fruit", "animation"]),
    "rings": ("Ring escape: a ball bounces out of spinning rings. So satisfying!", ["ringescape", "bouncingball", "satisfying", "oddlysatisfying", "animation"]),
    "colorwar": ("Colour war: 4 colours fight for the board. Pick a colour!", ["colorwar", "colorbattle", "satisfying", "territory", "animation"]),
}


def yt_safe(t: str) -> str:
    return t.replace("->", "→").replace("<", "").replace(">", "")


def _recent_titles() -> set:
    """Titles already on the channel (stats snapshot, last 60 uploads). 11 Dec 2026: an exact repeat
    ('Which Fruit Reaches The Bottom First?' 991 views on 29 Nov) got 6 views on 10 Dec."""
    try:
        import json
        from pathlib import Path
        d = json.loads((Path(__file__).resolve().parent.parent / "data/yt_stats/tumblora.json").read_text(encoding="utf-8"))
        return {_tkey(v["title"]) for v in d.get("videos", [])}
    except Exception:  # noqa: BLE001 - no snapshot: any title
        return set()


def _tkey(t: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", t.lower()).strip()


def _fresh_choice(opts: list, rng: random.Random, **kw) -> str:
    used = _recent_titles()
    made = [o.format(**kw) for o in opts]
    fresh = [t for t in made if _tkey(t) not in used]
    return rng.choice(fresh or made)


def seo(game: str, info: dict, level: int, rng: random.Random) -> dict:
    if game.startswith("3d_bl_"):  # the video that arrived may be another Blender concept than the slot asked for
        title = _fresh_choice(BL_TITLES.get("bl_" + info.get("concept", game[6:]), BL_TITLES[game[3:]]), rng, L=level)
        base_tags = BL_TAGS
    elif game.startswith("3d_"):
        title = _fresh_choice(TITLES_3D[game[3:]], rng, L=level)
        base_tags = TAGS_3D[game[3:]]
    elif game.startswith("lv_"):
        from gameshorts import channel as LV
        k = game[3:]
        title = _fresh_choice(LV.TITLES[k], rng, L=level, N=info.get("racers", 6), R=info.get("rings", "All"))
        base_tags = LV.TAGS[k]
    else:
        title = _fresh_choice(TITLES[game], rng, L=level, N=info.get("racers", 6), R=info.get("rings", 7))
        base_tags = TAGS[game]
    title = title[:95]   # hashtags go in the description (#shorts is the first one there)
    about, tagz = ABOUT.get(game, (f"{info['game']}: {info.get('hook', '')}", ["game", "challenge", "satisfying", "physics", "animation"]))
    desc = (f"{about}\n\n{info.get('hook', 'Pick your favourite')} Pick before it starts and comment your pick 👇\n"
            "New 3D game battles every day on Tumblora. Subscribe so you never miss a round! 🔔\n\n"
            "Original game made for this channel. Sound effects: Kenney (CC0) and our own. 3D models: Kenney & Quaternius (CC0).\n"
            + (f"Music: \"{info['music']}\" by Kevin MacLeod (incompetech.com), licensed under Creative Commons: "
               "By Attribution 4.0 License (creativecommons.org/licenses/by/4.0/)\n" if info.get("music") else "")
            + "\n" + " ".join(["#shorts"] + [f"#{h}" for h in tagz]))
    tags = base_tags + tagz + ["3d game", "who wins", "pick one", "satisfying video", "game shorts", "tumblora"]
    tags = list(dict.fromkeys(t for t in tags if t))[:22]
    return {"title": yt_safe(title), "description": yt_safe(desc)[:4900], "tags": [yt_safe(t) for t in tags]}


def next_slot(now: float, booked: set) -> float | None:
    """The earliest FREE slot in the next 36 hours (28 Nov: GitHub started timers 8-10 h late and slots were lost;
    now every run, late or backup, fills the next empty slot ahead, so a buffer of scheduled Shorts builds up)."""
    base = dt.datetime.fromtimestamp(now, dt.timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
    for day in range(3):
        for h, m in SLOTS_UTC:
            ts = (base + dt.timedelta(days=day, hours=h, minutes=m)).timestamp()
            if now + 20 * 60 <= ts <= now + 36 * 3600 and int(ts) not in booked:
                return ts
    return None


def youtube():
    from google.oauth2.credentials import Credentials
    from googleapiclient.discovery import build as gbuild
    def env(k):  # secrets pasted with stray spaces / new lines still work
        return "".join((os.environ.get(k) or "").split())
    creds = Credentials(None, refresh_token=env("TUMBLORA_REFRESH_TOKEN"), client_id=env("TUMBLORA_CLIENT_ID"),
                        client_secret=env("TUMBLORA_CLIENT_SECRET"), token_uri="https://oauth2.googleapis.com/token")
    return gbuild("youtube", "v3", credentials=creds, cache_discovery=False)


def upload(video: Path, thumb: Path | None, meta: dict, publish_at: float | None) -> str:
    from googleapiclient.http import MediaFileUpload
    yt = youtube()
    status = {"privacyStatus": "public", "selfDeclaredMadeForKids": False, "containsSyntheticMedia": False}
    if publish_at:
        status["privacyStatus"] = "private"
        status["publishAt"] = dt.datetime.fromtimestamp(publish_at, dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    body = {"snippet": {"title": meta["title"], "description": meta["description"], "tags": meta["tags"],
                        "categoryId": "20", "defaultLanguage": "en", "defaultAudioLanguage": "en"}, "status": status}
    req = yt.videos().insert(part="snippet,status", body=body,
                             media_body=MediaFileUpload(str(video), mimetype="video/mp4", resumable=True))
    resp = None
    while resp is None:
        _, resp = req.next_chunk(num_retries=5)
    vid = resp["id"]
    if thumb and thumb.exists():
        try:  # needs a phone-verified channel; the Short still works without it
            yt.thumbnails().set(videoId=vid, media_body=MediaFileUpload(str(thumb), mimetype="image/jpeg")).execute()
        except Exception as exc:  # noqa: BLE001
            log.warning("Thumbnail not set (verify the channel's phone number): %s", exc)
    return f"https://youtube.com/shorts/{vid}"


DINO = {"3d_dinorace", "3d_kinghill", "3d_bridge", "3d_penalty", "3d_hideseek"}


def family(g: str) -> str:
    """kind of video, so two of the same kind never come back to back (dinosaur games, other 3D, 2D)"""
    if g.startswith("3d_crash"):
        return "crash"
    if g in DINO:
        return "dino"
    return "3d" if g.startswith("3d_") else "lv" if g.startswith("lv_") else "arena"


def pick_game(hist: dict) -> str:
    """25 Nov (user): strictly one 2D, one 3D, one 2D ... and always a different game. 2D and 3D each have their own
    cycle (every game once, fresh random order each cycle); a game never comes back while it is among the recent
    ones of its kind; growth.py weights make flopping games skip every other cycle; no two dinosaur games in a row."""
    cyc = hist.setdefault("cycle", {})
    recent = [v["game"] for v in hist["videos"][-30:] if v["game"] in ORDER or v["game"].startswith(("3d_", "lv_"))]
    last_is_3d = bool(recent) and recent[-1].startswith("3d_")
    kind = "2d" if last_is_3d else "3d"
    pool = [g for g in ORDER if g.startswith("3d_") == (kind == "3d")]
    if kind == "3d":  # Blender videos only when blender-sims has a finished, unused one
        try:
            from .blender_fetch import ready_count
            if ready_count(HISTORY) == 0:
                pool = [g for g in pool if not g.startswith("3d_bl_")]
        except Exception:  # noqa: BLE001
            pool = [g for g in pool if not g.startswith("3d_bl_")]
    rng = random.Random(time.time_ns())
    try:
        wt = json.loads((ROOT / "data" / "tumblora_weights.json").read_text(encoding="utf-8"))
    except Exception:  # noqa: BLE001
        wt = {}
    key = "left3" if kind == "3d" else "left2"
    left = [g for g in cyc.get(key, []) if g in pool]
    if not left:  # a new cycle for this kind
        # 2 Dec: games at the weight floor (Hero Clash 214, Dodgeball 181, Zombie 367, Dino Race 384 views) come back
        # only 1 cycle in 5 (still re-tested now and then); weak ones every other cycle; the rest always
        # 20 Dec: 10 of 27 games sit at the floor (bridge, cake, kinghill, paint3d, pillow, plinko3d, pool, snowball, sumo,
        # lava, funnel: 150-330 views vs ~1000 for the rest) -> floor games now return only ~7% of cycles.
        left = [g for g in pool if (w := wt.get(g, 1)) >= 0.6 or rng.random() < (0.07 if w <= 0.45 else 0.5)] or pool[:]
        rng.shuffle(left)
    played = {v["game"] for v in hist["videos"]}
    new = [g for g in pool if g not in played]
    if new:                                        # 6 Dec: brand-new games go out first (once each), then the normal cycle
        rng.shuffle(new)
        g = new[0]
        if g in left:
            left.remove(g)
        cyc[key] = left
        return g
    same = [g for g in recent if g.startswith("3d_") == (kind == "3d")]
    gap = max(1, min(len(pool) - 1, 6))            # never one of the last few games of this kind
    fresh = [g for g in left if g not in same[-gap:]] or [g for g in left if g not in same[-2:]] or left
    prev3d = next((g for g in reversed(recent) if g.startswith("3d_")), "")
    if kind == "3d" and prev3d in DINO:            # no two dinosaur games back to back
        fresh = [g for g in fresh if g not in DINO] or fresh
    g = fresh[0]
    left.remove(g)
    cyc[key] = left
    cyc.pop("left", None)
    return g


def cold_open(video: Path, skip: float = 0.4) -> float:
    """Flash-forward hook (25 Nov research: the swipe decision is made in the first ~0.5 s): the loudest 1.6 s of the
    round (a crash, a KO, the finish) plays first under "WAIT FOR IT...", then the whole game. Returns its start."""
    import subprocess

    import numpy as np
    try:  # no skia needed here (Levelora's workflow uses this too)
        import imageio_ffmpeg
        FF = imageio_ffmpeg.get_ffmpeg_exe()
    except ImportError:
        FF = "ffmpeg"
    raw = subprocess.run([FF, "-v", "error", "-i", str(video), "-f", "f32le", "-ac", "1", "-ar", "8000", "-"],
                         capture_output=True, check=True).stdout
    a, sr = np.abs(np.frombuffer(raw, np.float32)), 8000
    dur = len(a) / sr
    if dur < 15:
        return -1
    win = int(1.6 * sr)
    cs = np.concatenate([[0.0], np.cumsum(a, dtype=np.float64)])
    energy = cs[win:] - cs[:-win]
    lo, hi = int(dur * 0.3 * sr), int((dur - 7) * sr)       # not the countdown, not the winner card
    if hi - lo < sr:
        return -1
    st = (lo + int(np.argmax(energy[lo:hi]))) / sr
    font = (ROOT / "arena3d" / "assets" / "LuckiestGuy-Regular.ttf").as_posix().replace(":", r"\:")
    txt = (f"drawtext=fontfile='{font}':text='WAIT FOR IT...':fontsize=118:fontcolor=0xFFE45A:borderw=10:"
           "bordercolor=0x1D1530:x=(w-tw)/2:y=h*0.17")
    filt = (f"[0:v]trim={st:.3f}:{st + 1.6:.3f},setpts=PTS-STARTPTS,{txt}[v0];[0:a]atrim={st:.3f}:{st + 1.6:.3f},asetpts=PTS-STARTPTS[a0];"
            "[0:v]setpts=PTS-STARTPTS[v1];[0:a]asetpts=PTS-STARTPTS[a1];[v0][a0][v1][a1]concat=n=2:v=1:a=1[v][a]")
    end = dur - 1.5                                          # shorter tail: the Short loops back into the action
    # 25 Nov Studio data: 70-77% swiped away. The game began with a silent 0.4 s still (the old cover frame, from before
    # Shorts had custom thumbnails - the thumbnail is set through the API now), so it is cut out here.
    filt = filt.replace("[0:v]setpts=PTS-STARTPTS[v1]", f"[0:v]trim={skip}:{end:.3f},setpts=PTS-STARTPTS[v1]").replace(
        "[0:a]asetpts=PTS-STARTPTS[a1]", f"[0:a]atrim={skip}:{end:.3f},asetpts=PTS-STARTPTS[a1]")
    tmp = video.with_name("cold.mp4")
    subprocess.run([FF, "-y", "-v", "error", "-i", str(video), "-filter_complex", filt, "-map", "[v]", "-map", "[a]",
                    "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k",
                    "-movflags", "+faststart", str(tmp)], check=True)
    tmp.replace(video)
    return st


COMMENTS = ["Who did you pick? 👇 Comment your champion!", "Did your pick win? Tell us below 👇",
            "Which game should we play next? 👇", "Who was robbed this round? 😤👇", "Rate this round 1-10 👇"]


def post_comments(hist: dict) -> None:
    """A question as the first comment on every Tumblora Short that has gone public (comments start the conversation;
    a scheduled Short is private until it goes live, so this runs on the next workflow run)."""
    now = time.time()
    due = [v for v in hist["videos"][-6:] if not v.get("commented") and v.get("slot", 0) < now - 600]
    if not due:
        return
    yt = youtube()
    for v in due:
        vid = (v.get("url") or "").rsplit("/", 1)[-1]
        try:
            yt.commentThreads().insert(part="snippet", body={"snippet": {"videoId": vid, "topLevelComment": {"snippet": {
                "textOriginal": random.choice(COMMENTS)}}}}).execute()
            v["commented"] = True
        except Exception as exc:  # noqa: BLE001 - e.g. the token has no comment scope: never cost the upload
            v["commented"] = "failed"
            log.warning("First comment not posted on %s: %s", vid, str(exc)[:160])


def make_game(game: str, seed: int, level: int) -> dict:
    OUT.mkdir(parents=True, exist_ok=True)
    for f in OUT.glob("*"):
        f.unlink()
    if game.startswith("3d_bl_"):
        from .blender_fetch import make as make_bl
        return make_bl(game[6:], OUT, HISTORY)
    if game.startswith("3d_"):
        from .game3d import make as make3d
        return make3d(game[3:], seed, OUT, level)
    if game.startswith("lv_"):
        from gameshorts.channel import ALL as LV_ALL
        return LV_ALL[game[3:]](seed, OUT, level)
    return importlib.import_module(f"arena.{game}").make(seed, OUT, level)


def level_for(hist: dict, game: str) -> int:
    plays = sum(1 for v in hist["videos"] if v["game"] == game)
    return 3 + plays * 4 + int(time.time()) % 3


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry", action="store_true")
    ap.add_argument("--game", default="")
    args = ap.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    hist = json.loads(HISTORY.read_text(encoding="utf-8")) if HISTORY.exists() else {"count": 0, "videos": []}
    if not args.dry and not os.environ.get("TUMBLORA_REFRESH_TOKEN"):
        log.warning("No Tumblora YouTube token yet - skipping.")
        return
    slot = next_slot(time.time(), {int(v.get("slot", 0)) for v in hist["videos"]})
    if not args.dry and slot is None:
        log.info("The next slot already has a Short: skipping (late/backup run).")
        return
    if not args.dry:
        post_comments(hist)
    game = args.game or pick_game(hist)
    level, seed = level_for(hist, game), int(time.time())
    import signal

    def _too_slow(*_):
        raise TimeoutError("render took over 28 minutes")
    if hasattr(signal, "SIGALRM"):
        signal.signal(signal.SIGALRM, _too_slow)
        signal.alarm(28 * 60)
    try:
        info = make_game(game, seed, level)
        if hasattr(signal, "SIGALRM"):
            signal.alarm(0)
    except Exception:
        if hasattr(signal, "SIGALRM"):
            signal.alarm(0)
        if args.game:
            raise
        # a 3D render problem must never cost the slot: make a 2D game now, the 3D one moves to the end of the cycle
        log.exception("render of %s failed - making a quick classic 2D game for this slot instead", game)
        cyc = hist["cycle"]
        cyc.setdefault("left3" if game.startswith("3d_") else "left2", []).append(game)   # try it again later in its cycle
        recent = [v["game"] for v in hist["videos"][-6:]]
        quick = ["race", "battle", "plinko", "rings", "colorwar"]       # the classic 2D games render in a few minutes
        alts = [g for g in quick if g not in recent and g != game] or [g for g in quick if g != game]
        game = alts[0]
        if game in cyc.get("left2", []):
            cyc["left2"].remove(game)
        level = level_for(hist, game)
        info = make_game(game, seed, level)
    try:
        info["cold_open"] = cold_open(OUT / "video.mp4")
    except Exception as exc:  # noqa: BLE001 - the hook must never cost the upload
        log.warning("cold open skipped: %s", exc)
    meta = seo(game, info, level, random.Random(seed))
    (OUT / "seo.json").write_text(json.dumps({**meta, **info}, ensure_ascii=False, indent=1), encoding="utf-8")
    log.info("Made %s level %d (%.1fs): %s", game, level, info.get("seconds", 0), meta["title"])
    if args.dry:
        return
    url = upload(OUT / "video.mp4", OUT / "thumb.jpg", meta, slot)
    log.info("Uploaded %s, public at %s UTC", url, time.strftime("%Y-%m-%d %H:%M", time.gmtime(slot)))
    social = {}
    try:   # 1 Dec 2026: the same Short also goes to the Tumblora Facebook Page (scheduled at the YouTube slot) and
        # Instagram (right away, the API cannot schedule). Never blocks YouTube; skipped until the Meta secrets exist.
        from social import meta as M
        tags = [w for w in meta["description"].split() if w.startswith("#") and w.lower() != "#shorts"][:6]
        cap = (f"{meta['title']}\n\nWho wins? Comment your pick before the end 👇\n"
               "Follow @tumblora.games for daily physics battles 🎮\n\n"
               + (f"Music: \"{info['music']}\" by Kevin MacLeod (incompetech.com), CC BY 4.0\n\n" if info.get("music") else "")
               + " ".join(["#reels", "#tumblora", *tags, "#satisfying", "#physicsgame"]))
        social = M.post("TUMBLORA", OUT / "video.mp4", cap, fb_publish_at=slot)
        log.info("Social: %s", social)
    except Exception as exc:  # noqa: BLE001
        log.warning("social posting skipped: %s", exc)
    try:   # 2 Dec 2026: keep the Short for Mahi's 4:30 AM Instagram mail (social/reels.py); never blocks YouTube
        from social import reels
        reels.store(slot, OUT / "video.mp4", OUT / "thumb.jpg", meta, info)
    except Exception as exc:  # noqa: BLE001
        log.warning("reels store failed: %s", exc)
    hist["count"] += 1
    hist["videos"] = (hist["videos"] + [{"game": game, "level": level, "url": url, "title": meta["title"],
                                         "slot": int(slot), "fb": social.get("fb"), "ig": social.get("ig"),
                                         **({"release": info["release"]} if info.get("release") else {})}])[-300:]
    HISTORY.parent.mkdir(exist_ok=True)
    HISTORY.write_text(json.dumps(hist, ensure_ascii=False, indent=1), encoding="utf-8")


if __name__ == "__main__":
    main()
