import { createDoorHandler } from "./handler.mjs";
Deno.serve(createDoorHandler({env:(name)=>Deno.env.get(name)}));
