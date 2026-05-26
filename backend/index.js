const express=require("express")
const mineflayer=require("mineflayer")
const { pathfinder, Movements, goals } = require('mineflayer-pathfinder');
const { Vec3 } = require("vec3");
const cors=require("cors");
const app=express();
const mcDataLoader = require("minecraft-data");
const collectBlock = require("mineflayer-collectblock").plugin;
const { mineflayer: mineflayerViewer } = require("prismarine-viewer");
const { builder, Build } = require("mineflayer-schem");
const pvp = require("mineflayer-pvp").plugin;




app.use(cors({
  origin: "http://localhost:5173",
  methods: ["GET", "POST", "PUT", "DELETE"],
  credentials: true
}));

app.use(express.json());


const bots={}

function nextAlphaId() {
  const keys = Object.keys(bots);
  if (!keys.length) return "00000001";

  const max = Math.max(...keys.map(k => parseInt(k, 36)));
  return (max + 1).toString(36).toUpperCase().padStart(8, "0");
}

function getBotOr404(req, res) {
  const id = req.params.botId
  const bot = bots[id]
  if (!bot) {
    res.status(404).json({ error: "Bot not found", botId: id })
    return null
  }
  return bot
}

function findPickaxe(bot) {
  const priority = ["netherite_pickaxe", "diamond_pickaxe", "iron_pickaxe", "stone_pickaxe", "wooden_pickaxe"];
  for (const name of priority) {
    const it = bot.inventory.items().find(i => i.name === name);
    if (it) return it;
  }
  // fallback: anything ending with _pickaxe
  return bot.inventory.items().find(i => (i.name || "").endsWith("_pickaxe")) || null;
}


async function digStairTunnelDown2x2(bot, levels, dir = "north") {
  levels = Number(levels);
  if (!Number.isFinite(levels) || levels < 1) {
    const err = new Error("levels must be >= 1");
    err.status = 400;
    throw err;
  }
  if (!bot.pathfinder) {
    const err = new Error("pathfinder plugin not loaded");
    err.status = 500;
    throw err;
  }
  const pick = findPickaxe(bot);
if (!pick) {
  const err = new Error("No pickaxe in bot inventory");
  err.status = 400;
  throw err;
}
await bot.equip(pick, "hand"); // equips to main hand [web:1112]


  const forward = {
    north: new Vec3(0, 0, -1),
    south: new Vec3(0, 0, 1),
    east: new Vec3(1, 0, 0),
    west: new Vec3(-1, 0, 0),
  }[dir];

  if (!forward) {
    const err = new Error("dir must be north/south/east/west");
    err.status = 400;
    throw err;
  }

  // Perpendicular vector for width=2
  const right = new Vec3(forward.z, 0, -forward.x); // rotate 90 deg

  let pos = bot.entity.position.floored(); // feet block
  let dug = 0, skipped = 0;

  async function digIfNeeded(p) {
    const pick2 = findPickaxe(bot);
if (pick2) await bot.equip(pick2, "hand");

    const b = bot.blockAt(p);
    if (!b) { skipped++; return; }
    if (b.name === "air" || b.name === "cave_air" || b.name === "void_air") { skipped++; return; }
    if (!bot.canDigBlock(b)) {
      const err = new Error(`Cannot dig ${b.name} at ${p.x},${p.y},${p.z}`);
      err.status = 400;
      throw err;
    }
    await bot.dig(b); // async dig [web:726]
    dug++;
  }

  // Digs a 2x2 "column" at a given feet position (x,z) for y=feet and y+1=head
  async function clear2x2At(feetPos) {
    // two cells wide: feetPos and feetPos + right
    const cells = [feetPos, feetPos.plus(right)];
    for (const c of cells) {
      await digIfNeeded(c);
      await digIfNeeded(c.offset(0, 1, 0));
    }
  }

  for (let i = 0; i < levels; i++) {
    // step forward then down
    const f = pos.plus(forward);          // same y
    const downF = f.offset(0, -1, 0);     // new feet level

    // clear forward area so we can approach
    await clear2x2At(f);

    // clear new stepped area (where we'll stand)
    await clear2x2At(downF);

    // Move to the left cell of the 2-wide tunnel; from there you can walk in it
    await bot.pathfinder.goto(new goals.GoalBlock(downF.x, downF.y, downF.z)); // [web:779]

    pos = downF;
  }

  return { levels, dir, dug, skipped, end: { x: pos.x, y: pos.y, z: pos.z } };
}



app.post("/api/spawn", (req, res) => {
  const port = req.body.lanPort;
  const name = req.body.botName;
  const id = nextAlphaId();

  if (!port || !name) {
    return res.status(400).json({ error: "Invalid port or bot name" });
  }

  const bot = mineflayer.createBot({
    host: "127.0.0.1",      // avoid IPv6 localhost weirdness
    port: port,
    username: name,
    // version: "1.20.1",   // set this if you know your exact MC version
  });
bot.loadPlugin(pathfinder);   // 1) first
bot.loadPlugin(builder);      // 2) then mineflayer-schem
bot.loadPlugin(collectBlock); // 3) anywhere after
 // plugin is fine to load here [web:395]
bot.loadPlugin(pvp);

  bots[id] = bot;

  let replied = false;
  const replyOnce = (status, payload) => {
    if (replied) return;
    replied = true;
    res.status(status).json(payload);
  };

 bot.once("spawn", () => {
  bot.mcData = mcDataLoader(bot.version);

  const viewerPort = 3000 + Object.keys(bots).length;
  bot.viewerPort = viewerPort;

  // START viewer server
  mineflayerViewer(bot, { port: viewerPort, firstPerson: true, viewDistance: 8 });


  // Return viewerPort so frontend can show it
  replyOnce(200, { id, name, port, viewerPort });
});


  bot.on("error", (err) => {
    console.error("BOT ERROR:", err); // log full error object
    delete bots[id];
    replyOnce(500, { error: "Failed to spawn bot", details: err.message, code: err.code });
  });

  bot.on("end", (reason) => {
    console.error("BOT END:", reason);
    delete bots[id];
    replyOnce(500, { error: "Bot disconnected", details: String(reason) });
  });

  setTimeout(() => {
    replyOnce(202, { id, name, port, status: "spawning (no spawn event yet)" });
  }, 5000);
});



app.post("/api/bot/:botId/come", (req, res) => {
  const bot = getBotOr404(req, res);
  if (!bot) return;

  const player = req.body?.playerName; // POST body: { "playerName": "Steve" }
  if (!player) {
    return res.status(400).json({ error: "playerName required" });
  }

  const target = bot.players[player]?.entity;
  if (!target) {
    return res.status(400).json({ error: "Player not visible to bot" });
  }

  bot.pathfinder.setGoal(
    new goals.GoalNear(
      target.position.x,
      target.position.y,
      target.position.z,
      1
    )
  );

  return res.json({ ok: true, botId: req.params.botId, action: "come", player });
  
});

app.post("/api/bot/:botId/chop-woods", async (req, res) => {
  const bot = getBotOr404(req, res);
  if (!bot) return;

  
  const count = Math.max(1, Math.min(64, Number(req.body?.count || 1))); // clamp 1..64
  const mcData = bot.mcData || mcDataLoader(bot.version);

  // Try common log names (covers most versions/modpacks)
  const logNames = ["oak_log", "spruce_log", "birch_log", "jungle_log", "acacia_log", "dark_oak_log"];
  const logIds = logNames
    .map((n) => mcData.blocksByName[n]?.id)
    .filter((x) => typeof x === "number");

  if (!logIds.length) {
    return res.status(500).json({ error: "No log block ids found for this version" });
  }

  let chopped = 0;

  try {
    while (chopped < count) {
      const block = bot.findBlock({
        matching: logIds,
        maxDistance: 64,
      });

      if (!block) break;

      // collectBlock handles pathfinding, tool choice, mining, pickup [web:395][web:397]
      await bot.collectBlock.collect(block);
      chopped += 1;
    }

    return res.json({ ok: true, botId: req.params.botId, action: "chop-woods", requested: count, chopped });
  } catch (err) {
    return res.status(500).json({ error: "chop-woods failed", details: err.message, chopped });
  }
  
});

app.post("/api/bot/:botId/store", async (req, res) => {
  const bot = getBotOr404(req, res);
  if (!bot) return;
  

  const mcData = bot.mcData || mcDataLoader(bot.version);

  // Find a nearby chest
  const chestId = mcData.blocksByName.chest?.id;
  if (!chestId) return res.status(500).json({ error: "Chest block id not found for this version" });

  const chestBlock = bot.findBlock({ matching: chestId, maxDistance: 16 });
  if (!chestBlock) return res.status(400).json({ error: "No chest nearby (place one within 16 blocks)" });

  try {
    // Walk next to the chest (GoalGetToBlock is useful for chests) [web:384]
    const { GoalGetToBlock } = goals;
    bot.pathfinder.setGoal(new GoalGetToBlock(chestBlock.position.x, chestBlock.position.y, chestBlock.position.z));
    await bot.pathfinder.goto(new GoalGetToBlock(chestBlock.position.x, chestBlock.position.y, chestBlock.position.z)); // [web:384]

    const chest = await bot.openContainer(chestBlock);

    // Deposit all items except tools (simple rule; adjust as you like)
    const items = bot.inventory.items();
    let deposited = 0;

    for (const item of items) {
      const name = item.name || "";
      const keep = name.includes("pickaxe") || name.includes("axe") || name.includes("shovel") || name.includes("sword");
      if (keep) continue;

      await chest.deposit(item.type, null, item.count);
      deposited += item.count;
    }

    chest.close();

    return res.json({ ok: true, botId: req.params.botId, action: "store", deposited });
  } catch (err) {
    return res.status(500).json({ error: "store failed", details: err.message });
  }
 
});

function plough(bot,playerName){
    if (!bot) return;
    const playerEnt = bot.players[playerName]?.entity;
    const mcData = bot.mcData || mcDataLoader(bot.version);
    const hoe = bot.inventory.items().find(it => (it.name || "").endsWith("_hoe"));

}

function pickBest(bot, names) {
  for (const n of names) {
    const it = bot.inventory.items().find(i => i.name === n);
    if (it) return it;
  }
  return null;
}

async function equipArmorIfAny(bot) {
  const helmet = pickBest(bot, ["netherite_helmet","diamond_helmet","iron_helmet","golden_helmet","chainmail_helmet","leather_helmet","turtle_helmet"]);
  const chest  = pickBest(bot, ["netherite_chestplate","diamond_chestplate","iron_chestplate","golden_chestplate","chainmail_chestplate","leather_chestplate"]);
  const legs   = pickBest(bot, ["netherite_leggings","diamond_leggings","iron_leggings","golden_leggings","chainmail_leggings","leather_leggings"]);
  const boots  = pickBest(bot, ["netherite_boots","diamond_boots","iron_boots","golden_boots","chainmail_boots","leather_boots"]);

  if (helmet) await bot.equip(helmet, "head");   // [web:1112]
  if (chest)  await bot.equip(chest, "torso");   // [web:1112]
  if (legs)   await bot.equip(legs, "legs");     // [web:1112]
  if (boots)  await bot.equip(boots, "feet");    // [web:1112]

  return {
    head: helmet?.name || null,
    torso: chest?.name || null,
    legs: legs?.name || null,
    feet: boots?.name || null
  };
}


app.post("/api/bot/:botId/plough-around", async (req, res) => {
  const bot = getBotOr404(req, res);
  if (!bot) return;

  

  const playerName = req.body?.playerName;
  if (!playerName) return res.status(400).json({ error: "playerName required" });

  const playerEnt = bot.players[playerName]?.entity;
  if (!playerEnt) return res.status(400).json({ error: "Player not visible to bot" });

  const mcData = bot.mcData || mcDataLoader(bot.version);

  // Find any hoe in inventory (you give it to the bot)
  const hoe = bot.inventory.items().find(it => (it.name || "").endsWith("_hoe"));
  if (!hoe) return res.status(400).json({ error: "No hoe in bot inventory" });

  await bot.equip(hoe, "hand"); // equip in hand [web:487]

  // Center of the 5x5 (ground block under player's feet)
  const c = playerEnt.position.floored();
  const y = c.y - 1; // ground level

  const tillable = new Set(
    ["dirt", "grass_block"]
      .map(n => mcData.blocksByName[n]?.id)
      .filter(Boolean)
  );

  const farmlandId = mcData.blocksByName.farmland?.id;

  let ploughed = 0;
  let skipped = 0;

  try {
    for (let dx = -2; dx <= 2; dx++) {
      for (let dz = -2; dz <= 2; dz++) {
        const x = c.x + dx;
        const z = c.z + dz;

        const block = bot.blockAt(new Vec3(x, y, z));
        if (!block) { skipped++; continue; }

        if (farmlandId && block.type === farmlandId) { skipped++; continue; }
        if (!tillable.has(block.type)) { skipped++; continue; }

        // Walk next to block, then right-click with hoe
        await bot.pathfinder.goto(new goals.GoalGetToBlock(x, y, z)); // goto returns a Promise [web:384]
        await bot.activateBlock(block); // use item on block [web:490]

        ploughed++;
      }
    }

    return res.json({
      ok: true,
      botId: req.params.botId,
      action: "plough-around",
      playerName,
      center: { x: c.x, y, z: c.z },
      size: "5x5",
      ploughed,
      skipped
    });
  } catch (err) {
    return res.status(500).json({ error: "plough-around failed", details: err.message, ploughed, skipped });
  }
  
});

app.post("/api/bot/:botId/plant-nearby", async (req, res) => {
  const bot = getBotOr404(req, res);
  if (!bot) return;

  

  const mcData = bot.mcData || mcDataLoader(bot.version);

  const maxDistance = 25;
  const limit = Math.max(1, Math.min(500, Number(req.body?.limit || 200)));

  const farmlandId = mcData.blocksByName.farmland?.id;
  if (!farmlandId) return res.status(500).json({ error: "Farmland id not found" });

  const emptyNames = new Set(["air", "cave_air", "void_air"]); // empty space types [web:554]
  const seedPriority = ["wheat_seeds", "potato", "carrot"];

  function pickSeedItem() {
    for (const name of seedPriority) {
      const it = bot.inventory.items().find(i => i.name === name && i.count > 0);
      if (it) return it;
    }
    return null;
  }

  let planted = 0;

  try {
    const farmlandPositions = bot.findBlocks({
  matching: [farmlandId],   // IMPORTANT: use array
  maxDistance,
  count: 4096
});

    

    // Turn positions into blocks and keep only those with air above (y+1)
    const candidates = farmlandPositions
      .map(pos => bot.blockAt(pos))
      .filter(Boolean)
      .filter(farmBlock => {
        const above = bot.blockAt(farmBlock.position.offset(0, 1, 0)); // y+1
        return above && emptyNames.has(above.name);
      })
      .sort((a, b) => bot.entity.position.distanceTo(a.position) - bot.entity.position.distanceTo(b.position));

    for (const farmBlock of candidates) {
      if (planted >= limit) break;

      const seed = pickSeedItem();
      if (!seed) break;

      await bot.equip(seed, "hand"); // equip item in hand [web:487]

      // Move near the farmland block
      await bot.pathfinder.goto(
        new goals.GoalGetToBlock(farmBlock.position.x, farmBlock.position.y, farmBlock.position.z)
      ); // [web:384]

      // Re-check y+1 just before placing (avoids race conditions)
      const aboveNow = bot.blockAt(farmBlock.position.offset(0, 1, 0));
      if (!aboveNow || !emptyNames.has(aboveNow.name)) continue;

      // Plant by placing on the top face of the farmland block
      await bot.placeBlock(farmBlock, new Vec3(0, 1, 0)); // [web:523]

      planted++;
    }

    return res.json({
      ok: true,
      botId: req.params.botId,
      action: "plant-nearby",
      maxDistance,
      planted,
      scanned: farmlandPositions.length,
      candidates: candidates.length
    });
  } catch (err) {
    return res.status(500).json({ error: "plant-nearby failed", details: err.message, planted });
  }
  
});


app.post("/api/bot/:botId/harvest-nearby", async (req, res) => {
  const bot = getBotOr404(req, res);
  if (!bot) return;
  

  const mcData = bot.mcData || mcDataLoader(bot.version);

  const maxDistance = Math.max(4, Math.min(64, Number(req.body?.maxDistance || 25)));
  const limit = Math.max(1, Math.min(500, Number(req.body?.limit || 200)));

  const cropNames = ["wheat", "carrots", "potatoes"];
  const cropIds = cropNames
    .map(n => mcData.blocksByName[n]?.id)
    .filter(id => typeof id === "number");

  if (!cropIds.length) {
    return res.status(500).json({ error: "Crop block ids not found for this version" });
  }

  let harvested = 0;
  let scanned = 0;

  try {
    // Find many crop blocks in range
    const positions = bot.findBlocks({
      matching: cropIds,          // array of ids
      maxDistance,
      count: 4096
    });

    // Convert to blocks and keep only mature ones (age 7)
    const mature = positions
      .map(p => bot.blockAt(p))
      .filter(Boolean)
      .filter(b => {
        scanned++;
        const age = b?.metadata; // fallback
        const stateAge = b?.getProperties?.()?.age ?? b?._properties?.age ?? b?.properties?.age;
        const a = (typeof stateAge === "number") ? stateAge : age;
        return a === 7;
      })
      .sort((a, b) => bot.entity.position.distanceTo(a.position) - bot.entity.position.distanceTo(b.position));

    for (const crop of mature) {
      if (harvested >= limit) break;

      await bot.pathfinder.goto(new goals.GoalGetToBlock(crop.position.x, crop.position.y, crop.position.z));

      // re-fetch block at position (it may have changed)
      const now = bot.blockAt(crop.position);
      if (!now) continue;

      // dig (break crop)
      await bot.dig(now);
      harvested++;
    }

    return res.json({
      ok: true,
      botId: req.params.botId,
      action: "harvest-nearby",
      maxDistance,
      found: positions.length,
      mature: mature.length,
      harvested
    });
  } catch (err) {
    return res.status(500).json({ error: "harvest-nearby failed", details: err.message, harvested });
  }
  
});

app.post("/api/bot/:botId/feed-animals", async (req, res) => {
  const bot = getBotOr404(req, res);
  if (!bot) return;

  

  const maxDistance = Math.max(2, Math.min(64, Number(req.body?.maxDistance || 16)));
  const limit = Math.max(1, Math.min(50, Number(req.body?.limit || 10)));

  const foodFor = {
    cow: ["wheat"],
    sheep: ["wheat"],
    pig: ["carrot", "potato", "beetroot"],
    chicken: ["wheat_seeds", "pumpkin_seeds", "melon_seeds", "beetroot_seeds"],
  };

  const animalNames = Object.keys(foodFor);
  const attemptedIds = new Set(); 
  let fed = 0;

  try {
    while (fed < limit) {
      // 1. Check what food we have right now
      const currentInventory = bot.inventory.items().map(i => i.name);

      // 2. Find the nearest animal we have food for AND haven't tried yet
      const target = bot.nearestEntity(e => {
        const isTargetType = animalNames.includes(e.name);
        const hasFood = isTargetType && foodFor[e.name].some(f => currentInventory.includes(f));
        const isHungry = e.metadata[16] <= 0 || e.metadata[16] === undefined;
        const isNear = e.position.distanceTo(bot.entity.position) <= maxDistance;
        
        return hasFood && isHungry && isNear && !attemptedIds.has(e.id);
      });

      if (!target) break; // No more feedable animals in range

      // 3. Identify the specific food item to equip
      const foodName = foodFor[target.name].find(f => currentInventory.includes(f));
      const foodItem = bot.inventory.items().find(i => i.name === foodName);

      try {
        await bot.equip(foodItem, "hand");

        // --- 5 SECOND SKIP LOGIC ---
        // We race the feeding action against a 5-second timer
        await Promise.race([
          (async () => {
            // Pathfind to the animal
            await bot.pathfinder.goto(new goals.GoalFollow(target, 1.5));
            // Final check/interact
            await bot.lookAt(target.position.offset(0, 1.2, 0));
            await bot.activateEntity(target);
          })(),
          new Promise((_, reject) => 
            setTimeout(() => reject(new Error("skip")), 5000)
          )
        ]);

        fed++;
        attemptedIds.add(target.id);
        await new Promise(r => setTimeout(r, 300)); // Small delay to let server sync

      } catch (err) {
        // If it takes > 5s OR pathfinding fails, we land here
        console.log(`Skipping ${target.name} (ID: ${target.id}) - Reason: ${err.message}`);
        attemptedIds.add(target.id); // Ensure we don't try this specific animal again this session
        bot.pathfinder.stop(); // Stop trying to walk to the failed target
        continue;
      }
    }

    return res.json({ ok: true, fed, message: "Task finished" });
  } catch (err) {
    return res.status(500).json({ error: "feed-animals failed", details: err.message });
  }
  
});

function slotToJson(it, idx) {
  if (!it) return { slot: idx, empty: true };
  return {
    slot: idx,
    empty: false,
    name: it.name,
    displayName: it.displayName,
    count: it.count,
    maxStackSize: it.stackSize ?? 64,
    type: it.type,
    metadata: it.metadata,
  };
}

app.get("/api/bot/:botId/inventory-grid", (req, res) => {
  const bot = getBotOr404(req, res);
  if (!bot) return;

  const slots = bot.inventory.slots.map((it, idx) => slotToJson(it, idx));

  // Get exact slot numbers for equipment (works across versions)
  const headSlot  = bot.getEquipmentDestSlot("head");
  const torsoSlot = bot.getEquipmentDestSlot("torso");
  const legsSlot  = bot.getEquipmentDestSlot("legs");
  const feetSlot  = bot.getEquipmentDestSlot("feet");
  const offSlot   = bot.getEquipmentDestSlot("off-hand"); // shield goes here [web:487]

  const equipment = {
    head: slotToJson(bot.inventory.slots[headSlot], headSlot),
    torso: slotToJson(bot.inventory.slots[torsoSlot], torsoSlot),
    legs: slotToJson(bot.inventory.slots[legsSlot], legsSlot),
    feet: slotToJson(bot.inventory.slots[feetSlot], feetSlot),
    offHand: slotToJson(bot.inventory.slots[offSlot], offSlot),
  };

  res.json({
    ok: true,
    botId: req.params.botId,
    quickBarSlot: bot.quickBarSlot, // 0..8 [web:487]
    slots,                          // all window slots (what you already return)
    equipment,                      // NEW: armor + offhand
  });
});


const botState = new Map(); // botId -> { action, startedAt, details }

function setBotAction(botId, action, details = {}) {
  botState.set(botId, { action, startedAt: Date.now(), details });
}
function clearBotAction(botId) {
  botState.set(botId, { action: "idle", startedAt: Date.now(), details: {} });
}

app.get("/api/bot/:botId/status", (req, res) => {
  const bot = getBotOr404(req, res);
  if (!bot) return;

  const s = botState.get(req.params.botId) || { action: "idle", startedAt: null, details: {} };
  res.json({ ok: true, botId: req.params.botId, ...s,
    health: bot.health,              // 0..20 half-hearts [web:1346]
    food: bot.food,                  // 0..20 [web:1346]
    foodSaturation: bot.foodSaturation,
    oxygenLevel: bot.oxygenLevel,
   });
});

app.post("/api/bot/:botId/dig-stair-down", async (req, res) => {
  const bot = getBotOr404(req, res);
  if (!bot) return;

  const botId = req.params.botId;
  const { levels, dir } = req.body;

  setBotAction(botId, "dig-stair-down", { levels, dir });

  

  try {
    const result = await digStairTunnelDown2x2(bot, levels, dir || "north");
    res.json({ ok: true, botId, action: "dig-stair-down", ...result });
  } catch (err) {
    res.status(err.status || 500).json({ error: "dig-stair-down failed", details: err.message });
  } 
  finally {
    clearBotAction(botId);
  }
});

app.get("/api/bot/:botId/viewer", (req, res) => {
  const bot = getBotOr404(req, res);
  if (!bot) return;
  res.json({ ok: true, botId: req.params.botId, viewerPort: bot.viewerPort });
});

const path = require("path");
const fs = require("fs").promises;
const { Schematic } = require("prismarine-schematic");


app.post("/api/bot/:botId/build-near-player", async (req, res) => {
  const bot = getBotOr404(req, res);
  if (!bot) return;

  const file = req.body?.file;           // "smallhouse1.schem"
  const playerName = req.body?.playerName;
  const offset = req.body?.offset || { x: 3, y: 0, z: 3 }; // build 3 blocks away

  if (!file) return res.status(400).json({ error: "file required" });
  if (!playerName) return res.status(400).json({ error: "playerName required" });

  const target = bot.players[playerName]?.entity;
  if (!target) return res.status(400).json({ error: "Player not visible to bot" });

  try {
    // 1) Read schematic
    const buf = await fs.readFile(path.join(__dirname, "schematics", file));
    const schematic = await Schematic.read(buf, bot.version); // [web:972]

    // 2) Choose build position near player
    const base = target.position.floored().offset(offset.x, offset.y, offset.z);

    // 3) (Recommended) bring bot near the player area first
    // So "nearest chest" search is around you.
    await bot.pathfinder.goto(new goals.GoalNear(base.x, base.y, base.z, 2));

    // 4) Build with nearest chest enabled
    const build = new Build(schematic, bot.world, base);
    const options = {
      buildSpeed: 1.0,
      retryCount: 3,
      onError: "skip",
      useNearestChest: true, // auto retrieve from nearest chest [web:974]
      bots: [bot],
    };

    bot.builder.build(build, options); // starts build (plugin API) [web:985]

    res.json({ ok: true, file, playerName, base, options });
  } catch (e) {
    res.status(500).json({ error: "build-near-player failed", details: e.message });
  }
});


// List available .schem files
app.get("/api/schematics", async (req, res) => {
  try {
    const dir = path.join(__dirname, "schematics");
    const names = await fs.readdir(dir);
    const files = names
      .filter(n => n.toLowerCase().endsWith(".schem"))
      .sort((a, b) => a.localeCompare(b));

    res.json({ ok: true, files });
  } catch (e) {
    res.status(500).json({ ok: false, error: "Failed to list schematics", details: e.message });
  }
});

app.post("/api/bot/:botId/fight-me", async (req, res) => {
  const bot = getBotOr404(req, res);
  if (!bot) return;

  const playerName = req.body?.playerName;
  if (!playerName) return res.status(400).json({ error: "playerName required" });

  const ent = bot.players[playerName]?.entity;
  if (!ent) return res.status(400).json({ error: "Player not visible to bot" });

  try {
    const equippedArmor = await equipArmorIfAny(bot);

    const sword = bot.inventory.items().find(i => (i.name || "").includes("sword"));
    if (!sword) return res.status(400).json({ error: "No sword in bot inventory" });

    await bot.equip(sword, "hand"); // [web:1112]

    bot.pvp.attack(ent); // [web:1262]
    res.json({ ok: true, action: "fight-me", target: playerName, equippedArmor, weapon: sword.name });
  } catch (e) {
    res.status(500).json({ error: "fight-me failed", details: e.message });
  }
});




app.listen(5000,()=>{
    console.log("HOSTED ON PORT 5000");
})