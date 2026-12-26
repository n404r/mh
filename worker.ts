import { maintain } from "./operations";
let last = 0;
import { tick } from "./jobs";
import { writeFile } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";
while (true) {
  if (Date.now() - last > 30000) {
    last = Date.now();
    await maintain().catch(() => console.error("Maintenance check failed"));
  }
  const worked = await tick().catch(() => {
    console.error("worker transaction failed");
    return null;
  });
  if (worked !== null) await writeFile("/tmp/pulse", "ok");
  if (!worked) await sleep(2000);
}
