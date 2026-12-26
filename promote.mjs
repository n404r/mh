import postgres from 'postgres'
import {TOTP,Secret} from 'otpauth'
import {createInterface} from 'node:readline/promises'
const io=createInterface({input:process.stdin,output:process.stdout})
const db=postgres(process.env.DATABASE_URL)
try{
const email=(await io.question('Verified operator email? ')).trim().toLowerCase()
const totp=new TOTP({issuer:'Managed Hosting',label:email,secret:new Secret({size:20})})
if(!(await db`select 1 from users where email=${email} and verified is not null and not admin and not disabled`).length)throw Error()
console.log('Enter this private setup key in an authenticator and keep a secure recovery copy.',totp.secret.base32)
const token=await io.question('Current six-digit code? ')
if(totp.validate({token,window:0})!==0)throw Error()
await db.begin(async q=>{
const [u]=await q`update users set mfa=${totp.secret.base32},admin=true,lastotp=${Math.floor(Date.now()/30000)} where email=${email} and not admin and verified is not null and not disabled returning id`
await q`insert into audit(uid,action) values(${u.id},'Admin MFA enrolled by operator')`
})
console.log('Admin enabled. Wait for a fresh code to sign in.')
}catch{console.error('Enrollment failed. Check email and code.');process.exitCode=1}
finally{io.close();await db.end()}
