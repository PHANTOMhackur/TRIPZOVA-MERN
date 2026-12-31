const express = require("express");
const authMiddleware = require("../middleware/authMiddleware");
const adminMiddleware = require("../middleware/adminMiddleware");
const { createContactMessage } = require("../controllers/contactController");

const router = express.Router();

router.post("/", createContactMessage);
router.get('/',authMiddleware,adminMiddleware,async(req,res)=>{
  await require('../v2/staff').access(req,'support',true)
  const filter={}
  if(req.query.before){
    if(!require('mongoose').isObjectIdOrHexString(req.query.before))return res.sendStatus(422)
    filter._id={$lt:req.query.before}
  }
  const rows=await require('../models/ContactMessage').find(filter).sort({_id:-1}).limit(26).select('_id createdAt')
  await require('../v2/models').AuditLog.create({actor:req.user._id,action:'read.contact',target:'inbox',requestId:req.id})
  res.set('Cache-Control','no-store').json({rows:rows.slice(0,25),next:rows.length>25?rows[24].id:null})
});

module.exports = router;
