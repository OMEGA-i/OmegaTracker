import {cpSync} from "node:fs";
const base=process.env.PLAYGROUND_PAGES || "../../OmegaPlayground/pages";
for(const path of ["src/components/ModelSwitch.astro","src/patrol/eye.js","src/patrol/physics.js","src/showroom"]) cpSync(base+"/"+path,path,{recursive:true});
