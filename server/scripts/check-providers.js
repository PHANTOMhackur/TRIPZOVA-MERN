// Sends ONE test email and/or SMS with the keys in server/.env, so the owner
// can check an account before launch. Run by hand only. Touches no database
// and never prints a key.
//   npm run check:providers -- --email you@example.com --phone 919876543210
require('dotenv').config({path:require('node:path').join(__dirname,'..','.env'),quiet:true})
const {sendMail,mailConfigured}=require('../services/emailService')
const {sendSms}=require('../services/messages')

const arg=name=>{const i=process.argv.indexOf('--'+name);return i<0?null:process.argv[i+1]}
// Naming the recipient on the command line is the permission to send.
const e={...process.env,NODE_ENV:'production',TRIPZOVA_DEPLOYMENT:'production',TRIPZOVA_DEPLOYMENT_IDENTITY:'provider-check',
  TRIPZOVA_ALLOW_MAIL:'yes',TRIPZOVA_ALLOW_SMS:'yes'}

async function main(){
  const email=arg('email'),phone=arg('phone')
  if(!email&&!phone){console.log('Use --email you@example.com and/or --phone 919876543210');return}
  if(email){
    if(!mailConfigured(e))console.log('EMAIL: not set up. Fill BREVO_API_KEY or SMTP_HOST/USER/PASS, and SMTP_FROM.')
    else await sendMail('notify-mail',{to:email,subject:'TRIPZOVA test email',text:'Your TRIPZOVA email account is working.'},e)
      .then(()=>console.log('EMAIL: accepted. Check the inbox and spam folder.'),err=>{process.exitCode=1;console.log('EMAIL: failed ('+(err.responseCode||err.code||err.message)+')')})
  }
  if(phone){
    if(!/^91[6-9]\d{9}$/.test(phone))console.log('SMS: write the number as 91 followed by ten digits.')
    else if(!e.MSG91_AUTHKEY||!e.MSG91_BOOKING_TEMPLATE_ID)console.log('SMS: not set up. Fill MSG91_AUTHKEY and MSG91_BOOKING_TEMPLATE_ID.')
    else await sendSms(phone,{number:'TZ-TEST',status:'test message',pickup:'not a real trip'},e)
      .then(()=>console.log('SMS: accepted by MSG91. Delivery can take a minute.'),err=>{process.exitCode=1;console.log('SMS: failed ('+err.message+')')})
  }
}
main()
