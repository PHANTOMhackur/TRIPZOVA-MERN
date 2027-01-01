const jwt = require("jsonwebtoken");

/*
 * Google sign-up proof.
 *
 * After Google confirms who the person is, the browser carries their details
 * to the account-type page and back. Those details must not be trusted on
 * their own, so the server signs them here and accepts only its own signature.
 *
 * The audience and issuer keep this separate from a login token: neither can
 * be used in place of the other.
 */
const OPTIONS = {
    audience: "tripzova-google-signup",
    issuer: "tripzova-api"
};

const signGoogleSignup = ({ googleId, email, firstName, lastName }) =>
    jwt.sign(
        { googleId, email, firstName, lastName },
        process.env.JWT_SECRET,
        { ...OPTIONS, algorithm: "HS256", expiresIn: "15m" }
    );

const readGoogleSignup = (proof) => {
    if (typeof proof !== "string") return null;

    try {
        const identity = jwt.verify(
            proof,
            process.env.JWT_SECRET,
            { ...OPTIONS, algorithms: ["HS256"] }
        );

        return identity.googleId && identity.email ? identity : null;
    } catch {
        return null;
    }
};

module.exports = { signGoogleSignup, readGoogleSignup };
