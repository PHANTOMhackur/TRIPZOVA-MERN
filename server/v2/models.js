const mongoose = require('mongoose');
const { Schema } = mongoose;
const id = Schema.Types.ObjectId;
const required = type => ({ type, required: true });
const ref = name => ({ type: id, ref: name, required: true });
const version = { type: Number, default: 0, min: 0 };
const expiry = { expiresAt: 1 };
const ttl = [expiry, { expireAfterSeconds: 0 }];
const unique = keys => [keys, { unique: true }];
function define(name, collection, fields, ...indexes) {
  const schema = new Schema(fields, { timestamps: true, strict: 'throw' });
  for (const [keys, options] of indexes) schema.index(keys, options);
  if(name==='Posting')schema.pre('deleteOne',{document:true,query:false},function(){throw Error('Immutable posting')})
  if (['Quote','Posting','MenuRevision','PolicyRevision'].includes(name)) {
    schema.pre('save',function(){ if(!this.isNew) throw Error('Immutable '+name.toLowerCase()); });
    for (const op of ['updateOne','updateMany','findOneAndUpdate','replaceOne','findOneAndReplace','bulkWrite','deleteOne','deleteMany','findOneAndDelete'])
      schema.pre(op,function(){ throw Error('Immutable '+name.toLowerCase()); });
  }
  module.exports[name] = mongoose.model(name, schema, collection);
}

define('Session', 'sessions', {
  user: ref('User'), authVersion: required(Number), access: required(String),
  refresh: required(String), staffUntil:Date, accessUntil: required(Date), expiresAt: required(Date), revokedAt: Date
}, unique({ access: 1 }), unique({ refresh: 1 }), [{ user: 1, revokedAt: 1 }], ttl);
define('Challenge', 'identityChallenges', {
  purpose: required(String), digest: required(String), expiresAt: required(Date),
  consumedAt: Date, callbackProof: String, attempts: Number, identity: { googleId: String, email: String, firstName: String, lastName: String }
}, unique({ digest: 1 }), ttl);

define('Branch', 'branches', {
  profile: ref('PartnerProfile'), branchCode: required(String), zones: [String],
  timezone: required(String), status: required(String), version
}, unique({ profile: 1, branchCode: 1 }), [{ zones: 1, status: 1 }]);
define('Membership', 'memberships', {
  user: ref('User'), branch: ref('Branch'), roles: [{ type: String, enum: ['owner','manager','dispatcher','driver'] }],
  status: required(String), version
}, unique({ user: 1, branch: 1 }));
define('DriverProfile', 'driverprofiles', {
  user: ref('User'), verifiedPersonRef: String, documentsUntil: Date, status: required(String), version,
  // B4: own-visible decision metadata for driver onboarding history.
  // statusChangedBy is staff-internal and never projected to the applicant.
  statusReason: String, statusChangedAt: Date, statusChangedBy: id
}, unique({ user: 1 }), [{ verifiedPersonRef: 1 }, { unique: true, partialFilterExpression: { verifiedPersonRef: { $type: 'string' } } }]);

define('Quote', 'quotes', {
  vehicle:ref('Vehicle'),branch:ref('Branch'),partner:ref('User'),journey:required(Object),terms:required(Object),
  start:required(Date),end:required(Date),finish:required(Date),meters:Number,seconds:Number,sourceBooking:id,

  customer: ref('User'), requestKey: required(String), fingerprint: required(String),
  legs: [{ from: String, to: String, pickupAt: Date, distanceMeters: Number, seconds:Number }],
  promise: { kind: { type: String, enum: ['exact','model','category'], required: true }, key: required(String) },
  routeEvidence: required(String), rateVersion: required(String), policyVersion: required(String),
  currency: { type: String, enum: ['INR'], default: 'INR' },
  totalPaise: { type: Number, required: true, min: 0, validate: Number.isSafeInteger },
  breakdown: [{ label: String, amountPaise: { type: Number, validate: Number.isSafeInteger } }],
  expiresAt: required(Date)
}, unique({ customer: 1, requestKey: 1 }), [{ customer: 1, createdAt: -1 }]);

const resource = { resourceType: { type: String, required: true, enum: ['vehicle','driver','departure'] }, resourceId: required(id) };
define('ScheduleHead', 'scheduleHeads', { ...resource, version }, unique({ resourceType: 1, resourceId: 1 }));
define('Commitment', 'commitments', {
  ...resource, start: required(Date), end: required(Date), kind: required(String), reason: String, blockOwner:id, blockBranch:id,
  state: { type: String, enum: ['held','active','released'], required: true },
  booking: { type: id, ref: 'Booking' }, hold: { type: id, ref: 'Hold' }, expiresAt: Date
}, [{ resourceType: 1, resourceId: 1, state: 1, start: 1, end: 1 }], [{ booking: 1, state: 1 }], [{hold:1,state:1}]);
define('Hold', 'holds', {
  owner: ref('User'), quote: ref('Quote'), requestKey: required(String), resources: [resource],
  expiresAt: required(Date), status: { type: String, enum: ['held','confirmed','expired','cancelled'], default: 'held' }, version
}, unique({quote:1}), unique({ owner: 1, requestKey: 1 }), [{ status: 1, expiresAt: 1 }]);
define('Assignment', 'assignments', {
  booking: ref('Booking'), leg: required(Number), driver: ref('DriverProfile'), vehicle: ref('Vehicle'),
  generation: required(Number), active: Boolean, state: required(String), deadline: Date,
  pinDigest: { type: String, select: false }, attempts: Number, pinEpoch:Number, rotatedAt:Date, evidence: [String], version
}, [{ booking: 1, leg: 1 }, { unique: true, partialFilterExpression: { active: true } }], [{ driver: 1, state: 1, deadline: 1 }]);

define('Command', 'commands', {
  actor: ref('User'), operation: required(String), key: required(String), hash: required(String), result: Schema.Types.Mixed
}, unique({ actor: 1, operation: 1, key: 1 }));
define('AuditLog', 'auditLogs', {
  actor: ref('User'), action: required(String), target: required(String), requestId: required(String)
}, [{ target: 1, createdAt: -1 }]);
define('Outbox', 'outbox', {
  event: required(String), destination: required(String), target: required(String), requestId: required(String),
  recipients:[id], status: { type: String, default: 'queued' }, attempts: { type: Number, default: 0 },
  leaseUntil: Date, nextRun: { type: Date, default: Date.now }
}, unique({ event: 1, destination: 1 }), [{ status: 1, nextRun: 1 }]);

define('Shift', 'shifts', {
  driver: ref('DriverProfile'), branch: ref('Branch'), start: required(Date),
  end: { type: Date, required: true, validate(value) { return this.start < value; } },
  kind: { type: String, required: true, enum: ['duty','rest','leave'] }, version
}, [{ driver: 1, start: 1 }]);
define('VehicleGrant', 'vehicleGrants', {
  vehicle: ref('Vehicle'), branch: ref('Branch'), proof: required(String),
  status: required(String), expiresAt: required(Date), version
}, unique({ vehicle: 1, branch: 1 }));
define('BookingEvent', 'bookingEvents', {
  booking: ref('Booking'), actor: ref('User'), sequence: required(Number), type: required(String),
  requestId: required(String), version, evidence: [String]
}, unique({ booking: 1, sequence: 1 }));
define('ConsumerReceipt', 'consumerReceipts', {
  consumer: required(String), event: required(String)
}, unique({ consumer: 1, event: 1 }));

define('Proposal','proposals',{booking:ref('Booking'),quote:ref('Quote'),version,kind:String,reason:String,state:String},unique({quote:1}));
define('Posting','postings',{booking:ref('Booking'),partner:ref('User'),sequence:Number,adjustmentKey:String,reason:String,kind:String,
  amountPaise:{type:Number,required:true,validate:Number.isSafeInteger},currency:{type:String,default:'INR'}},
  unique({booking:1,sequence:1,kind:1}),[{adjustmentKey:1},{unique:true,sparse:true}],[{partner:1,_id:-1}]);
define('Notification','notifications',{recipient:ref('User'),message:String,event:String,target:String,type:String,readAt:Date},
  unique({recipient:1,event:1}),[{recipient:1,_id:-1}],[{recipient:1,readAt:1,_id:-1}]);

define('OperationsReview','operationsreviews',{
  applicant:ref('User'),vehicle:id,kind:required(String),details:required(Object),documentsUntil:Date,decisionReason:String,status:required(String),
  // B4: decidedAt is applicant-visible approval-history metadata; decidedBy
  // is staff-internal and must not be projected to the applicant.
  decidedAt:Date,decidedBy:id
},[{applicant:1,kind:1,status:1,vehicle:1,documentsUntil:1}],[{applicant:1,_id:-1}],[{status:1,kind:1,_id:1}]);

define('MenuRevision','menuRevisions',{
  revision:required(Number),published:Boolean,menu:required(Object),actor:ref('User')
},unique({revision:1}),[{published:1,revision:-1}]);
define('HelpCase','helpCases',{
  owner:ref('User'),booking:id,targetAt:Date,kind:String,category:String,priority:String,status:String,agent:id,
  // Tranche 9: optional client idempotency key for case creation. The digest
  // detects key reuse with a different payload; neither is ever projected.
  idempotencyKey:{type:String,select:false},requestDigest:{type:String,select:false},
  events:[{actor:id,at:Date,message:String,internal:Boolean,status:String}],version
},[{owner:1,_id:-1}],[{kind:1,_id:-1}],[{owner:1,idempotencyKey:1},{unique:true,partialFilterExpression:{idempotencyKey:{$type:'string'}}}]);

define('StaffAccess','staffAccess',{
  user:ref('User'),scopes:[String],factor:{type:String,select:false},pending:{type:String,select:false},pendingUntil:Date,lastStep:Number,version,codeDigests:{type:[String],select:false}
},unique({user:1}));

define('PolicyRevision','policyRevisions',{revision:required(Number),stage:required(String),author:ref('User'),actor:ref('User'),policy:required(Object),reason:String},unique({revision:1}),[{stage:1,revision:-1}])
// docType is the uploader-declared document type (B3). It is optional in the
// schema only so pre-existing rows remain readable; clearance never counts a
// row without a docType matching a configured required type.
define('Evidence','privateEvidence',{owner:ref('User'),caseId:id,review:id,docType:String,storageKey:{type:String,select:false},decision:{type:String,default:'pending'},status:String,expiresAt:Date,media:String,size:Number},[{review:1,status:1}],[{review:1,docType:1,status:1}],[{owner:1,createdAt:-1}],[{status:1,expiresAt:1}])
// Audited exemption from one configured required document type for one review
// (B3). Granted via governance POST /control/exemptions/:reviewId; clearance
// honours it only while unrevoked and expiresAt covers the clearance horizon.
// An exemption never substitutes for an unconfigured document policy.
define('DocumentExemption','documentExemptions',{review:ref('OperationsReview'),docType:required(String),reason:required(String),grantedBy:ref('User'),expiresAt:required(Date),revokedAt:Date},[{review:1,docType:1,expiresAt:1}])
define('PrivacyRequest','privacyRequests',{owner:ref('User'),status:String,consent:Boolean},unique({owner:1}))
// B5 fleet-photo provenance. A stage is produced only by an injected,
// owner-approved photo provider adapter (see photos.js; none is injected by
// server.js/app.js, so staging stays 503 fail-closed), is bound to one owner
// and one vehicle, starts 'pending', and may be moderated once by content
// staff with MFA. Attach (engine.js) consumes an approved, unexpired stage
// exactly once. moderatedBy/attachedAt are provenance, not public data.
define('PhotoStage','photoStages',{owner:ref('User'),vehicle:id,url:String,status:String,expiresAt:Date,version,
  stageKey:String,moderatedBy:id,moderatedAt:Date,moderationReason:String,attachedAt:Date},
  unique({url:1}),ttl,[{owner:1,vehicle:1,status:1,_id:-1}],[{status:1,createdAt:1}],
  [{owner:1,vehicle:1,stageKey:1},{unique:true,partialFilterExpression:{stageKey:{$type:'string'}}}])
// C2 actual-ready / return-conflict state, one row per dropped booking.
// actualReadyAt is derived only from the existing quote (drop time plus the
// quote's end-finish turnaround/home leg); no buffer or duty value is
// invented here. State machine: pending_ready -> ready (explicit confirm at
// or after actualReadyAt) ; pending_ready/ready -> exception_open (overlap
// with a later commitment, linked HelpCase) -> ready (explicit confirm) ->
// resolved (explicit staff resolution of the linked case). Nothing in jobs
// or on the clock transitions exception_open or resolves the case.
define('BookingReturn','bookingReturns',{booking:ref('Booking'),vehicle:id,driver:id,partner:id,branch:id,
  state:{type:String,required:true,enum:['pending_ready','exception_open','ready','resolved']},
  droppedAt:Date,scheduledFinish:Date,scheduledEnd:Date,actualReadyAt:required(Date),
  readyConfirmedAt:Date,readyConfirmedBy:id,exceptionCase:id,conflictCommitments:[id],
  delayReason:String,resolvedAt:Date,resolvedBy:id,version},
  unique({booking:1}),[{vehicle:1,state:1}],[{driver:1,state:1}],[{partner:1,state:1,_id:-1}],[{exceptionCase:1}])
define('StaffLock','staffLocks',{key:String,version},unique({key:1}))

define('EvidenceBlob','evidenceBlobs',{key:required(String),bytes:{type:Buffer,select:false},expiresAt:required(Date)},unique({key:1}),ttl)
define('AccessDenial','accessDenials',{actor:id,action:String,target:String,requestId:String},[{createdAt:-1}])

define('SavedItem','savedItems',{owner:ref('User'),kind:required(String),key:required(String),label:String,places:[String],target:id},unique({owner:1,kind:1,key:1}),[{owner:1,updatedAt:-1}])
define('TripShare','tripShares',{owner:ref('User'),booking:ref('Booking'),digest:required(String),expiresAt:required(Date)},unique({booking:1}),unique({digest:1}),ttl)
define('Passenger','privatePassengers',{booking:ref('Booking'),owner:ref('User'),name:String,phone:String,other:Boolean,instructions:String,requirements:String,notes:String,consentAt:Date},unique({booking:1}))
define('RideReview','rideReviews',{booking:ref('Booking'),customer:ref('User'),partner:ref('User'),vehicle:ref('Vehicle'),rating:Number,body:String,status:String,reply:String,pendingReply:String,version},unique({booking:1}),[{partner:1,status:1,_id:-1}],[{vehicle:1,status:1,_id:-1}])
define('ReviewReport','reviewReports',{review:id,actor:id,reason:String},unique({review:1,actor:1}))
// One email or SMS owed to one person for one outbox event.
define('Delivery','deliveries',{event:required(String),recipient:ref('User'),channel:{type:String,required:true,enum:['email','sms','push']},
  destination:required(String),target:required(String),status:{type:String,default:'queued'},attempts:{type:Number,default:0},
  nextRun:{type:Date,default:Date.now},sentAt:Date},unique({event:1,recipient:1,channel:1}),[{status:1,nextRun:1}])
// A browser that asked for booking alerts.
define('PushDevice','pushDevices',{user:ref('User'),digest:required(String),endpoint:required(String)},unique({digest:1}),[{user:1,updatedAt:-1}])
define('CustomerPrefs','customerPrefs',{owner:ref('User'),inApp:Boolean,email:Boolean,sms:Boolean},unique({owner:1}))
define('RideCampaign','rideCampaigns',{code:required(String),enabled:Boolean,funder:String,partner:id,vehicle:id,from:String,to:String,starts:Date,ends:Date,minPaise:Number,capPaise:Number,fixedPaise:Number,bps:Number,limit:Number,perCustomer:Number,used:{type:Number,default:0},restoreOnCancel:Boolean,version},unique({code:1}))
define('Redemption','rideRedemptions',{booking:id,campaign:id,customer:id,amountPaise:Number,state:String},unique({booking:1}),[{campaign:1,customer:1,state:1}])
define('TourProduct','tourProducts',{partner:ref('User'),vehicle:ref('Vehicle'),title:String,category:String,itinerary:[String],inclusions:[String],exclusions:[String],places:[String],minutes:Number,capacity:Number,dates:[Date],pricePaise:Number,status:String,version,locks:{type:Number,default:0}},[{status:1,category:1,_id:-1}],[{partner:1,_id:-1}])

// --- Tranche 4 owner-policy operations -------------------------------------
// Tranche 6: append-only status history shared by agreement / review /
// invite rows. Entries are written on create and on every decision; rows
// created before Tranche 6 have no stored history and read back as [].
const statusHistory = () => ({ type: [{ _id: false, status: String, actor: id, reason: String, at: Date }],
  default: [] });
// Per-partner commission agreement: rate above standard only when status is
// 'approved', approver differs from author, and the effective window covers
// the quote instant. Draft/rejected/revoked/expired never affect pricing.
define('CommissionAgreement','commissionAgreements',{
  partner:ref('User'),bps:{type:Number,required:true,min:1,max:750},agreementRef:required(String),
  status:{type:String,required:true,enum:['draft','approved','rejected','revoked'],default:'draft'},
  author:ref('User'),approver:id,reason:String,effectiveFrom:required(Date),expiresAt:Date,version,
  history:statusHistory()
},[{partner:1,status:1,effectiveFrom:-1}],[{agreementRef:1},{unique:true}])
// Weekly IST settlement statement per partner. Amounts derive from immutable
// postings of bookings completed in the week; payments/adjustments are
// recorded as postings + audited statement updates, never gateway debits.
define('SettlementStatement','settlementStatements',{
  partner:ref('User'),weekStart:required(Date),weekEnd:required(Date),statementAt:required(Date),
  dueBy:required(Date),graceUntil:required(Date),bookingCount:{type:Number,default:0},
  commissionPaise:{type:Number,default:0},cashCollectedPaise:{type:Number,default:0},
  earningsPaise:{type:Number,default:0},adjustmentsPaise:{type:Number,default:0},
  amountDuePaise:{type:Number,default:0},paidPaise:{type:Number,default:0},
  disputeApproved:{type:Boolean,default:false},status:{type:String,default:'accruing'},version,
  // Tranche 6 partner dispute lifecycle. disputeApproved stays the boolean
  // the restriction gate / evaluateSettlement read; disputeStatus is the
  // explicit none -> requested -> approved|rejected state kept in sync by
  // the partner raise and staff decision endpoints. disputeKey is the
  // partner's idempotency key for the current/last raise.
  disputeStatus:{type:String,enum:['none','requested','approved','rejected'],default:'none'},
  disputeReason:String,disputeRequestedBy:id,disputeRequestedAt:Date,
  disputeDecidedBy:id,disputeDecidedAt:Date,disputeKey:String
},unique({partner:1,weekStart:1}),[{partner:1,status:1}],[{status:1,graceUntil:1}])
// Declared offline / other-platform work counting toward driver duty caps.
// Tranche 6: optional client idempotencyKey (unique when present) so a
// retried declaration replays instead of double-counting duty time.
define('DeclaredWork','declaredWork',{
  driver:ref('DriverProfile'),user:ref('User'),start:required(Date),end:required(Date),
  drivingSec:Number,kind:{type:String,required:true,enum:['offline','other_platform','declared']},
  declaredBy:ref('User'),note:String,version,idempotencyKey:String
},[{driver:1,start:1}],[{idempotencyKey:1},{unique:true,sparse:true}])
// Surat invite-only launch gate record per partner/branch.
define('LaunchInvite','launchInvites',{
  partner:ref('User'),branch:id,city:required(String),serviceAreas:[String],
  status:{type:String,required:true,enum:['invited','approved','revoked'],default:'invited'},
  invitedBy:ref('User'),approvedBy:id,reason:String,version,history:statusHistory()
},[{partner:1,branch:1,status:1}],[{city:1,status:1}])
// Launch metrics: booking/hold attempts and classified failures; severe
// events create a freeze that only staff can release (no auto-rollback).
define('LaunchMetricEvent','launchMetricEvents',{
  kind:{type:String,required:true,enum:['attempt','unexpected_failure','excluded_failure','severe']},
  failureKind:String,at:{type:Date,default:Date.now},dedupeKey:String,target:String
},[{kind:1,at:-1}],[{dedupeKey:1},{unique:true,sparse:true}])
define('LaunchFreeze','launchFreezes',{
  active:{type:Boolean,default:true},reason:required(String),severeEvent:String,
  releasedBy:id,releasedAt:Date,releaseReason:String,version
},[{active:1,createdAt:-1}])
// Cancellation-exemption and no-show review workflow. A fee is only ever
// charged after an approved review; pending/rejected means no fee.
define('CancellationReview','cancellationReviews',{
  booking:ref('Booking'),customer:ref('User'),partner:ref('User'),
  kind:{type:String,required:true,enum:['cancellation_exemption','no_show']},
  exemption:String,status:{type:String,required:true,enum:['pending','approved','rejected'],default:'pending'},
  feePaise:{type:Number,default:0},documentedArrival:{type:Boolean,default:false},
  arrivedAt:Date,contactAttempted:{type:Boolean,default:false},validReason:{type:Boolean,default:false},
  requestedBy:ref('User'),decidedBy:id,decisionReason:String,version,history:statusHistory()
},unique({booking:1,kind:1}),[{status:1,kind:1,_id:-1}],[{partner:1,_id:-1}])
// Refund commission-reversal record: proportional, capped at commission
// taken, idempotent by adjustmentKey, no live gateway involved.
define('RefundReversal','refundReversals',{
  booking:ref('Booking'),partner:ref('User'),refundedEligiblePaise:required(Number),
  commissionReversalPaise:required(Number),adjustmentKey:required(String),
  status:{type:String,required:true,enum:['recorded'],default:'recorded'},
  reason:String,actor:ref('User'),version
},unique({adjustmentKey:1}),[{booking:1,_id:-1}],[{partner:1,_id:-1}])
// Tranche 11: Razorpay demo/test payment attempts. Demo rows are local
// simulations (demo_ ids, no money); test rows use Razorpay test API.
// Live mode is refused in payments.js, so no live row can exist.
define('PaymentAttempt','paymentAttempts',{
  booking:ref('Booking'),customer:ref('User'),
  kind:{type:String,required:true,enum:['advance','balance']},
  mode:{type:String,required:true,enum:['demo','test']},
  orderId:required(String),paymentId:String,
  amountPaise:{type:Number,required:true,validate:Number.isSafeInteger},
  currency:{type:String,default:'INR'},
  status:{type:String,required:true,enum:['ordering','created','paid','failed','cancelled','refunding','refunded'],default:'created'},
  activeSlot:String,approvalBy:id,approvalReason:String,approvedPaise:Number,refundKey:String,idempotencyKey:required(String),refundId:String,refundAmountPaise:Number,version
},unique({customer:1,idempotencyKey:1}),unique({orderId:1}),[{activeSlot:1},{unique:true,sparse:true}],[{paymentId:1},{unique:true,sparse:true}],[{booking:1,kind:1,status:1}])
