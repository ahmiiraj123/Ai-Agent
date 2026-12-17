import {neon} from '@neondatabase/serverless';
import {cloudflareTurn} from './turn.mjs';
import {createHandler} from './handler.mjs';
const sql=neon(process.env.DATABASE_URL);
export default { fetch:createHandler(async(action,{room,token,other,signal})=>{
 const [row]=await sql`select agent_voice.room_action(${action}::text,${room}::uuid,${token}::text,${other}::text,${signal}::text) result`;
 return row?.result;
}, cloudflareTurn(process.env.TURN_KEY_ID,process.env.TURN_KEY_SECRET)) };
