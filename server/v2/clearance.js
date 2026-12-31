const M=require('./models')
const {check}=require('./pricing')

// B3 document policy. The mandatory document types per review kind are an
// owner/legal decision and are deliberately NOT invented in code. They are
// supplied as JSON in TRIPZOVA_DOCUMENT_POLICY_JSON, e.g.
//   {"required":{"commercial":["<type>"],"vehicle":["<type>"],"driver":["<type>"]},
//    "vocabulary":["<extra uploadable type>"]}
// A bare kind map ({"commercial":["<type>"]}) is also accepted. "vocabulary"
// (alias "allowed") lists extra types that may be uploaded for a review kind
// beyond its required types; it never satisfies clearance by itself.
//
// Fail-closed defaults: unset, empty, malformed, or shape-invalid policy, a
// kind missing from the policy, or an empty required list all mean
// "unconfigured" for that kind and non-pricing approvals/clearance are
// blocked with DOCUMENT_POLICY_UNCONFIGURED. Pricing reviews need no
// documents and are unaffected. Evidence rows without a docType (pre-B3
// rows) never count toward a required type.
const validDocType=value=>typeof value==='string'&&value===value.trim()&&
  value.length>=1&&value.length<=64&&/^[A-Za-z0-9][A-Za-z0-9 _.-]*$/.test(value)
const typeList=value=>Array.isArray(value)&&value.length>0&&
  value.every(validDocType)&&new Set(value).size===value.length?[...value]:null

function documentPolicy(){
  const raw=process.env.TRIPZOVA_DOCUMENT_POLICY_JSON
  if(!raw||!raw.trim())return null
  let parsed
  try{parsed=JSON.parse(raw)}catch{return null}
  if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))return null
  let required=parsed,vocabulary=[]
  if(Object.hasOwn(parsed,'required')||Object.hasOwn(parsed,'vocabulary')||Object.hasOwn(parsed,'allowed')){
    if(!Object.keys(parsed).every(k=>['required','vocabulary','allowed'].includes(k)))return null
    required=parsed.required
    const extra=parsed.vocabulary??parsed.allowed
    if(extra!==undefined){
      if(!Array.isArray(extra)||!extra.every(validDocType))return null
      vocabulary=[...new Set(extra)]
    }
  }
  if(!required||typeof required!=='object'||Array.isArray(required)||!Object.keys(required).length)return null
  const kinds={}
  for(const [kind,list] of Object.entries(required)){
    if(!/^[a-z][a-z0-9_-]{0,31}$/.test(kind))return null
    const types=typeList(list)
    if(!types)return null
    kinds[kind]=types
  }
  return {required:kinds,vocabulary}
}
// Required types for a kind, [] for pricing, or null when unconfigured.
function requiredTypes(kind){
  if(kind==='pricing')return []
  return documentPolicy()?.required[kind]??null
}

async function evidence(review,until,s){
  const required=requiredTypes(review.kind)
  check(required,'DOCUMENT_POLICY_UNCONFIGURED',409)
  if(!required.length)return
  // C5: bounded aggregate -- at most one row per required type returns,
  // however many evidence rows the review has accumulated. Satisfaction
  // semantics unchanged (clean + approved + owned + unexpired per type).
  const rows=await M.Evidence.aggregate([
    {$match:{review:review._id,owner:review.applicant,status:'clean',decision:'approved',
      docType:{$in:required},expiresAt:{$gte:until}}},
    {$group:{_id:'$docType'}}
  ]).session(s)
  const satisfied=new Set(rows.map(r=>r._id))
  const missing=required.filter(type=>!satisfied.has(type))
  if(missing.length){
    const exemptions=await M.DocumentExemption.aggregate([
      {$match:{review:review._id,docType:{$in:missing},revokedAt:null,
        expiresAt:{$gte:until},grantedBy:{$exists:true},reason:/\S/}},
      {$group:{_id:'$docType'}}
    ]).session(s)
    for(const exemption of exemptions)satisfied.add(exemption._id)
  }
  // Satisfaction semantics: each required type needs >=1 qualifying record
  // (or a valid exemption). Non-qualifying rows (quarantined, rejected,
  // expired, wrong type, typeless legacy rows) simply do not count; they do
  // not veto an otherwise complete set, so a rejected upload can be replaced.
  check(required.every(type=>satisfied.has(type)),'DOCUMENT_REVIEW_REQUIRED',409)
}
async function clearance(applicant,kind,until,s,vehicle){
  check(requiredTypes(kind),'DOCUMENT_POLICY_UNCONFIGURED',409)
  const review=await M.OperationsReview.findOne({applicant,kind,...(vehicle?{vehicle}:{}),status:'approved',documentsUntil:{$gte:until}}).sort({_id:-1}).session(s)
  check(review,'APPROVED_REVIEW_REQUIRED',409)
  await evidence(review,until,s)
  return review
}
module.exports={clearance,evidence,documentPolicy,requiredTypes,validDocType}
