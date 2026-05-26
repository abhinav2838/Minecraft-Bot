# Minecraft Web Bot Controller

A full-stack application that allows you to spawn and control a Minecraft bot via a web interface. Built with Node.js, `mineflayer`, Express, and a React (Vite) frontend.

## Features

- **Spawn Bot**: Connects to a local Minecraft LAN server directly from your browser.
- **Live Viewer**: First-person live web viewer using `prismarine-viewer`.
- **Resource Gathering**: Automates chopping wood and mining.
- **Farming Tasks**: Ploughs land, plants seeds, harvests mature crops, and feeds animals.
- **Inventory Management**: View the bot's inventory and equipment in real-time, and store items automatically in nearby chests.
- **Building**: Construct structures automatically from `.schem` files using `mineflayer-schem`.
- **Combat & Movement**: Advanced pathfinding, follow player commands, and PVP combat.
- **Advanced Mining**: Automates digging a customized 2x2 staircase tunnel downwards.

## Prerequisites

- [Node.js](https://nodejs.org/) installed on your machine.
- Minecraft Java Edition.

## Installation

1. **Setup Backend Dependencies**:
   Open a terminal in the folder containing `index.js` and run:
   npm install express cors mineflayer mineflayer-pathfinder vec3 minecraft-data mineflayer-collectblock prismarine-viewer mineflayer-schem mineflayer-pvp prismarine-schematic

2. **Create Schematics Directory**:
   The backend requires a `schematics` folder to load builds from.
   mkdir schematics
   *(Place your `.schem` files in this folder to use the building feature).*

3. **Setup Frontend Dependencies**:
   Ensure you are in the directory with your frontend code (where `index.html` and this `README.md` are located) and run:
   npm install

## How to Run

To run the full application, you need to start both the backend and frontend servers simultaneously.

### 1. Start the Backend (Brain)
Open a terminal in the directory with `index.js`:
node index.js
*The backend API will run on `http://localhost:5000`.*

### 2. Start the Frontend (UI)
Open a separate terminal in your frontend directory:
npm run dev
*The web interface will be available at `http://localhost:5173`.*

### 3. Connect to Minecraft
1. Open a Minecraft Singleplayer world.
2. Pause the game, click **Open to LAN**, choose your settings, and start the LAN world.
3. Note the 5-digit port number displayed in the Minecraft chat.
4. Open the web interface at `http://localhost:5173`.
5. Enter a name for your bot and the LAN port, then click spawn!

## Overview of API Endpoints

- `POST /api/spawn` - Spawns a bot into the specified LAN port.
- `GET /api/bot/:botId/status` - Gets health, food, and current action status.
- `GET /api/bot/:botId/inventory-grid` - Returns the bot's inventory and equipped armor.
- `GET /api/bot/:botId/viewer` - Retrieves the port for the live Prismarine viewer.
- `POST /api/bot/:botId/come` - Pathfinds to the specified player.
- `POST /api/bot/:botId/chop-woods` - Finds and chops nearby log blocks.
- `POST /api/bot/:botId/store` - Deposits non-tool items into the nearest chest.
- `POST /api/bot/:botId/plough-around` - Ploughs a 5x5 area of dirt/grass.
- `POST /api/bot/:botId/plant-nearby` - Plants seeds on available farmland.
- `POST /api/bot/:botId/harvest-nearby` - Harvests fully grown crops.
- `POST /api/bot/:botId/feed-animals` - Feeds nearby hungry animals based on held inventory.
- `POST /api/bot/:botId/dig-stair-down` - Digs a 2x2 descending staircase.
- `POST /api/bot/:botId/build-near-player` - Loads and builds a `.schem` file.
- `POST /api/bot/:botId/fight-me` - Equips armor/sword and initiates PVP with the player.