const ContactMessage = require("../models/ContactMessage");
const providers = require("../services/providers");
const { sendContactEmail } = require("../services/emailService");

function validEmail(value) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || "").trim());
}

async function createContactMessage(req, res) {
    try {
        // Honeypot (A4): the real form never sends `website`. A filled
        // honeypot is a bot: pretend success, store nothing, mail nothing.
        if (String(req.body.website || "").trim()) {
            return res.status(201).json({
                success: true,
                message:
                    "Thanks for contacting TRIPZOVA. Your message has been received."
            });
        }

        const name = String(req.body.name || "").trim();
        const email = String(req.body.email || "").trim().toLowerCase();
        const phone = String(req.body.phone || "").trim();
        const subject = String(req.body.subject || "").trim();
        const message = String(req.body.message || "").trim();

        if (name.length>100||email.length>254||phone.length>24||subject.length>180||message.length>4000)return res.status(422).json({code:'INVALID_CONTACT'});
        if (!name || !email || !subject || !message) {
            return res.status(400).json({
                success: false,
                message: "Name, email, subject and message are required."
            });
        }

        if (!validEmail(email)) {
            return res.status(400).json({
                success: false,
                message: "Please enter a valid email address."
            });
        }

        const contact = await ContactMessage.create({
            name,
            email,
            phone,
            subject,
            message
        });

        // The form remains functional even when SMTP is not configured: the
        // enquiry is always saved to MongoDB first. Email forwarding goes
        // through the provider boundary (A4) and is best-effort; its
        // delivery state (sent/failed/disabled) is reported to the caller
        // and logged without message content. Persisting the state on the
        // ContactMessage document needs a schema field (model is outside
        // this tranche's scope; see docs/DEPLOYMENT_ISOLATION.md).
        const delivery = await providers.dispatch('mail-contact', () =>
            sendContactEmail({ name, email, phone, subject, message }));
        const deliveryState =
            delivery.status === 'sent' && delivery.result?.sent ? 'sent' :
            delivery.status === 'failed' ? 'failed' : 'disabled';
        console.info(JSON.stringify({
            event: 'contact.delivery',
            state: deliveryState,
            reference: String(contact._id)
        }));

        return res.status(201).json({
            success: true,
            message:
                "Thanks for contacting TRIPZOVA. Your message has been received.",
            reference: String(contact._id),
            delivery: deliveryState
        });
    } catch (error) {

        return res.status(500).json({
            success: false,
            message: "Unable to send your message right now. Please call or email support."
        });
    }
}

// B1: the dead full-message read handler was deleted. The only contact
// read path is the scoped, MFA-gated, redacted route in contactRoutes.js.

module.exports = {
    createContactMessage
};
