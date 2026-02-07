import { useState } from "react"
import axios from "axios";

function InputCard(){
    const [botName,setBotName]=useState("");
    const [lanPort,setLanPort]=useState("");

    function nameChange(e){
        setBotName(e.target.value.replace(" ","_"));
    }

    function lanChage(e){
        setLanPort(e.target.value.replace(/\D/g,""));
    }

    async function spawn(){
        if (botName && lanPort){
            try{
            const response = await axios.post("http://localhost:5000/api/spawn",{
                "botName":botName,
                "lanPort": Number(lanPort)
            })
            console.log(response.data);
            }catch(error){
                console.log(error);
            }
        }
    }

    return(
        <>
            <div className="input-box">
                <p className='inputmessage'>MINECRAFT_BOT</p>
                <label className="label1">
                <p>BOT_NAME</p>
                <input type="text" value={botName} onChange={nameChange}/>
                </label>
                <label className="label2">
                <p>LAN_PORT</p>
                <input type="text" value={lanPort} onChange={lanChage}/>
                </label>
                <label className="label3">
                    <button className="spawn-button" onClick={spawn}>SPAWN_BOT</button>
                </label>
            </div>
        </>
    )
}
export default InputCard