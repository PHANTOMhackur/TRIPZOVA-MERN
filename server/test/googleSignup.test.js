// Runs the real routes with Google, MSG91 and the database replaced, so nothing
// leaves this computer. Run from server/: npm test
process.env.JWT_SECRET = "test-only-secret-test-only-secret";
process.env.GOOGLE_CLIENT_ID = "test-client";
process.env.GOOGLE_CLIENT_SECRET = "test-secret";
process.env.GOOGLE_CALLBACK_URL = "http://localhost/api/auth/google/callback";
process.env.CLIENT_URL = "https://site.example";
process.env.MSG91_AUTHKEY = "test-key";

const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const jwt = require("jsonwebtoken");
const User = require("../models/User");
const passport = require("../config/passport");
const authMiddleware = require("../middleware/authMiddleware");

const PHONE = "919876543210";
const realFetch = global.fetch;
let server, base, users, google;

before(async () => {
    for (const name of ["log", "error"]) console[name] = () => {};
    const same = query => user =>
        Object.entries(query).every(([key, value]) => user[key] === value);
    User.findOne = async query => users.find(same(query)) || null;
    User.findById = id => ({
        select: async () => users.find(user => String(user._id) === String(id)) || null
    });
    User.create = async data => {
        const user = new User(data);
        await user.validate();
        users.push(user);
        return user;
    };
    global.fetch = async (url, options) =>
        String(url).includes("msg91.com")
            ? new Response(JSON.stringify({ type: "success", message: PHONE }))
            : realFetch(url, options);

    const strategy = passport._strategy("google");
    strategy._oauth2.getOAuthAccessToken = (code, params, done) => done(null, "access", "refresh", {});
    strategy.userProfile = (token, done) => done(null, google);

    const app = express();
    app.use(express.json(), require("../middleware/sanitizeInput"), passport.initialize());
    app.use("/api/auth", require("../routes/authRoutes"));
    app.get("/me", authMiddleware, (req, res) => res.json({ email: req.user.email }));
    await new Promise(done => { server = app.listen(0, "127.0.0.1", done); });
    base = `http://127.0.0.1:${server.address().port}`;
});
after(() => { server.close(); global.fetch = realFetch; });
beforeEach(() => {
    users = [];
    google = {
        id: "google-123",
        emails: [{ value: "Asha@Example.com", verified: true }],
        name: { givenName: "Asha", familyName: "Patel" }
    };
});

const callback = async () => new URL((await realFetch(
    base + "/api/auth/google/callback?code=x", { redirect: "manual" })).headers.get("location"));
// Reads the address exactly as the live google-account-type.js page does.
const pageData = url => JSON.parse(decodeURIComponent(url.searchParams.get("data")));
const create = async body => {
    const res = await realFetch(base + "/api/auth/google/create", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: PHONE, role: "traveller", msg91AccessToken: "a.b.c", ...body })
    });
    return { status: res.status, body: await res.json() };
};
const proof = (claims = {}, options = {}, key = process.env.JWT_SECRET) => jwt.sign(
    { googleId: "google-123", email: "asha@example.com", firstName: "Asha", lastName: "Patel", ...claims },
    key, { audience: "tripzova-google-signup", issuer: "tripzova-api", expiresIn: "15m", ...options });

test("a new Google user can sign up as a traveller and is logged in", async () => {
    const url = await callback();
    assert.equal(url.origin + url.pathname, "https://site.example/google-account-type");
    const res = await create(pageData(url));
    assert.equal(res.status, 201);
    assert.equal(users.length, 1);
    assert.equal(users[0].googleId, "google-123");
    assert.equal(users[0].email, "asha@example.com");
    const me = await realFetch(base + "/me", { headers: { Authorization: "Bearer " + res.body.token } });
    assert.deepEqual(await me.json(), { email: "asha@example.com" });
});

test("a partner sign-up is saved as pending", async () => {
    const res = await create({ ...pageData(await callback()), role: "partner", city: "Surat", address: "Ring Road" });
    assert.equal(res.status, 201);
    assert.equal(users[0].partnerStatus, "pending");
});

test("a made-up Google sign-up is refused", async () => {
    const victim = { email: "victim@example.com", firstName: "V", lastName: "X" };
    for (const googleId of ["123456", undefined, null, 5, {}, ["a"], "a.b.c",
        proof({}, {}, "another-secret-another-secret"),
        jwt.sign({ googleId: "1", ...victim }, null, { algorithm: "none",
            audience: "tripzova-google-signup", issuer: "tripzova-api" })]) {
        assert.equal((await create({ ...victim, googleId })).status, 401);
    }
    assert.equal(users.length, 0);
});

test("an email changed in the browser is ignored", async () => {
    const res = await create({ ...pageData(await callback()), email: "victim@example.com" });
    assert.equal(res.status, 201);
    assert.equal(users[0].email, "asha@example.com");
});

test("an expired proof is refused", async () => {
    assert.equal((await create({ googleId: proof({}, { expiresIn: -1 }) })).status, 401);
    assert.equal(users.length, 0);
});

test("login tokens and sign-up proofs cannot replace each other", async () => {
    const login = jwt.sign({ userId: "1", role: "admin", googleId: "1", email: "victim@example.com" },
        process.env.JWT_SECRET);
    assert.equal((await create({ googleId: login, firstName: "V", lastName: "X" })).status, 401);
    const me = await realFetch(base + "/me", { headers: { Authorization: "Bearer " + proof() } });
    assert.equal(me.status, 401);
});

test("an email Google has not verified cannot log in or sign up", async () => {
    await User.create({ firstName: "Asha", lastName: "Patel", email: "asha@example.com",
        phone: PHONE, authProvider: "google", role: "traveller" });
    google.emails[0].verified = false;
    const url = await callback();
    assert.equal(url.pathname + url.search, "/login?error=google_auth_failed");
});

test("an existing user still logs in with Google", async () => {
    await User.create({ firstName: "Asha", lastName: "Patel", email: "asha@example.com",
        phone: PHONE, authProvider: "google", role: "traveller", accountStatus: "active" });
    const url = await callback();
    assert.equal(url.pathname, "/google-success");
    assert.ok(url.searchParams.get("token"));
});

test("the same proof cannot make a second account", async () => {
    const data = pageData(await callback());
    assert.equal((await create(data)).status, 201);
    assert.equal((await create(data)).status, 409);
    assert.equal(users.length, 1);
});

test("a missing Google surname can be filled in by the person", async () => {
    google.name = { givenName: "Asha" };
    const data = pageData(await callback());
    assert.equal((await create(data)).status, 400);
    assert.equal((await create({ ...data, lastName: "Patel" })).status, 201);
});
