import {isIPv4} from 'node:net'
const e=process.env
const issues=new Set()
function requireSetting(name,valid){if(!valid)issues.add(name)}
function validURL(value,protocols=['https:']){
try{const x=new URL(value);return protocols.includes(x.protocol)&&!x.hostname.endsWith('.example.com')&&!['localhost','127.0.0.1'].includes(x.hostname)}catch{return false}
}
for(const key of ['APP_PASSWORD','POSTGRES_PASSWORD'])requireSetting(key,/^[0-9a-f]{32,}$/i.test(e[key]||''))
requireSetting('different database passwords',e.APP_PASSWORD!==e.POSTGRES_PASSWORD)
requireSetting('HOST',/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(e.HOST||'')&&validURL('https://'+e.HOST))
requireSetting('FROM',/^[^\s@]+@[^\s@]+$/.test(e.FROM||'')&&!e.FROM.endsWith('@example.com'))
requireSetting('SMTP',validURL(e.SMTP,['smtps:','smtp:']))
for(const k of ['BTCPAY','ALERT_URL'])requireSetting(k,validURL(e[k]))
for(const k of ['STORE','BT_KEY','WEBHOOK_SECRET','RESTIC_PASSWORD','AWS_ACCESS_KEY_ID','AWS_SECRET_ACCESS_KEY'])requireSetting(k,!!e[k]?.trim())
requireSetting('RESTIC_REPOSITORY',e.RESTIC_REPOSITORY?.startsWith('s3:')&&validURL(e.RESTIC_REPOSITORY.slice(3)))
try{
const worker=JSON.parse(e.PROVIDERS),web=JSON.parse(e.WEB_PROVIDERS)
let whm=false,cf=false
for(const [key,p] of Object.entries(worker)){
const w=web[key]
requireSetting('separate scoped tokens for '+key,p.token&&w?.token&&w.token!==p.token)
if(p.account){
cf=true;requireSetting('Cloudflare account '+key,w?.account===p.account)
}else{
whm=true;requireSetting('WHM connection '+key,validURL(p.url)&&w?.url===p.url&&p.user&&w.user&&isIPv4(p.origin)&&!p.origin.startsWith('192.0.2.'))
}
}
requireSetting('WHM and Cloudflare entries',whm&&cf)
}catch{issues.add('PROVIDERS and WEB_PROVIDERS JSON')}
if(issues.size){console.error('Missing or invalid settings — '+[...issues].join(', '));process.exit(1)}
console.log('Configuration format OK. Run provider checks in staging before accepting orders.')
