import {db, env, bt} from './db'
import {whm,cf} from './provider'
import {checkTarget} from './cutover'
import nodemailer from 'nodemailer'
const role=process.argv[2]
if(!['web','worker'].includes(role))throw Error('Specify web or worker')
let failures=0
async function check(label:string,run:()=>Promise<unknown>){
try{
if(!await run())throw Error()
console.log('PASS',label)
}catch{console.error('FAIL',label);failures++}
}
try{
await check('Database schema',async()=> (await db`select original_domain from services limit 1`).length>=0)
if(role==='web'){
await check('Mail server authentication',async()=>nodemailer.createTransport(env.SMTP!).verify())
await check('BTCPay store invoice lookup',async()=>Array.isArray(await bt('?take=1')))
}
for(const [key,c] of Object.entries(JSON.parse(env.PROVIDERS||'{}')) as [string,any][]){
if(c.account)await check('Cloudflare account '+key,async()=>{
const zones=await cf(key,'zones?account.id='+encodeURIComponent(c.account)+'&per_page=5')
return Array.isArray(zones)&&zones.every(z=>z.account.id===c.account)
})
else if(role==='worker')await check('WHM package listing '+key,async()=>Array.isArray((await whm(key,'listpkgs')).pkg))
}
if(role==='worker'&&process.argv[3]){
const [site]=await db`select * from services where status='active' and id=${process.argv[3]}`
await check('Active site, delegation, strict TLS and HTTPS',async()=>checkTarget(site))
}
}catch{failures++;console.error('Check configuration and schema')}
finally{await db.end()}
if(failures)process.exitCode=1
