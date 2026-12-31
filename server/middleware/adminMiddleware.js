const { authenticate, authorize } = require('../v2/session');
module.exports = (req,res,next) => authenticate(req,res,() => {
  authorize(req.user,['admin']);
  req.admin = req.user;
  next();
});
