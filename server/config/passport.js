const passport = require('passport');
const GoogleStrategy = require('passport-google-oauth20').Strategy;
function googleIdentity(profile) {
  const email = profile.emails?.[0];
  if (!profile.id || !email?.value || (email.verified !== true && profile._json?.email_verified !== true))
    return false;
  // Many Google accounts have only one name; the account needs two.
  const words=(profile.displayName||'').trim().split(/\s+/).filter(Boolean)
  const first=profile.name?.givenName||words[0]
  return { googleId:profile.id, email:email.value.trim().toLowerCase(),
    firstName:first, lastName:profile.name?.familyName||words.slice(1).join(' ')||first };
}
if (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET && process.env.GOOGLE_CALLBACK_URL) {
  passport.use(new GoogleStrategy({
    clientID:process.env.GOOGLE_CLIENT_ID, clientSecret:process.env.GOOGLE_CLIENT_SECRET,
    callbackURL:process.env.GOOGLE_CALLBACK_URL
  }, (access, refresh, profile, done) => done(null,googleIdentity(profile))));
}
module.exports = passport;
module.exports.googleIdentity = googleIdentity;
