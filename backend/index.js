const express=require("express")
const mineflayer=require("mineflayer")
const { pathfinder, Movements, goals } = require('mineflayer-pathfinder');
const Vec3 = require('vec3');
const cors=require("cors");
const app=express();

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


app.post("/api/spawn",(req,res)=>{
    const port=req.body.lanPort;
    const name=req.body.botName;
    const id=nextAlphaId();
    if (!port || !name){
        return res.status(400).json({ error: "Invalid port or bot name" });
    }
    const bot=mineflayer.createBot({
        host: 'localhost',
        port: port,
        username: name, 
    });
    bot.loadPlugin(pathfinder);
    bot.once("spawn",()=>{
        bots[id]=bot;
        const obj={
            "id":id,
            "name": name,
            "port":port
        }
        res.send(obj);
    });
    bot.once("error", err => {
        console.error("Bot error:", err.message);
        res.send({ error: "Failed to spawn bot" });
    });
})

app.listen(5000,()=>{
    console.log("HOSTED ON PORT 5000");
})