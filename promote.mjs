import postgres from "postgres";
import { createInterface } from "node:readline/promises";

const io = createInterface({ input: process.stdin, output: process.stdout });
const db = postgres(process.env.DATABASE_URL);
try {
  const email = (await io.question("Verified operator email? "))
    .trim()
    .toLowerCase();
  await db.begin(async (tx) => {
    const [account] = await tx`
      update users set admin = true
      where email = ${email} and verified is not null and not disabled and not admin
      returning id
    `;
    if (!account) throw new Error("No eligible verified account.");
    await tx`insert into audit(uid,action) values(${account.id},'Admin enabled by operator')`;
  });
  console.log("Admin enabled. Sign in again using your email and password.");
} catch {
  console.error(
    "Promotion failed. Check the email and apply the latest database migration.",
  );
  process.exitCode = 1;
} finally {
  io.close();
  await db.end();
}
