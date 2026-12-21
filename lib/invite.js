import nodemailer from "nodemailer";
import { check, hash, normalize, token, write, remember } from "./storage.js";
const origin = "https://relay-api-lab-7c26.vercel.app";
export async function invite(req, user, record, id, path) {
  const email = normalize(req.body.email);
  const role = req.body.role;
  check(["viewer", "editor"].includes(role), 400, "Select a role.");
  check(!record.data.members[hash(email)], 409, "Already a member.");
  check(
    process.env.BREVO_SMTP_KEY && process.env.BREVO_SMTP_LOGIN,
    503,
    "Email delivery is awaiting Brevo setup.",
  );
  const now = Date.now(),
    secret = token();
  const active = Object.entries(record.data.invites || {}).filter(
    ([, i]) => i.until > now,
  );
  check(
    active.length < 50 &&
      (!record.data.lastInvite || now - record.data.lastInvite >= 10000),
    429,
    "Please wait before inviting more people.",
  );
  record.data.lastInvite = now;
  record.data.invites = Object.fromEntries(
    active.filter(([, i]) => i.account !== hash(email)),
  );
  record.data.invites[hash(secret)] = {
    email,
    account: hash(email),
    role,
    until: now + 48 * 3600000,
  };
  await write(path, record.data, record.etag);
  const link = origin + "/#invite/" + id + "/" + secret;
  await sendRelayMail(
    email,
    "Invitation to a Relay API workspace",
    user.data.email +
      " invited you to join a Relay workspace as " +
      role +
      ". Sign in or register with " +
      email +
      " and accept within 48 hours.\n\n" +
      link +
      "\n\nIf you did not expect this invitation, ignore this email.",
  );
}
export async function sendPasswordReset(email, account, secret) {
  const link = origin + "/#reset/" + account + "/" + secret;
  await sendRelayMail(
    email,
    "Reset your Relay password",
    "A password reset was requested for your Relay account. Use this link within 15 minutes to choose a new password.\n\n" +
      link +
      "\n\nIf you did not request this, ignore this email. Your password has not changed.",
  );
}
async function sendRelayMail(email, subject, text) {
  const transport = nodemailer.createTransport({
    host: "smtp-relay.brevo.com",
    port: 587,
    secure: false,
    requireTLS: true,
    connectionTimeout: 9000,
    socketTimeout: 15000,
    auth: {
      user: process.env.BREVO_SMTP_LOGIN,
      pass: process.env.BREVO_SMTP_KEY,
    },
  });
  try {
    await transport.sendMail({
      from: {
        name: "Relay",
        address: process.env.BREVO_FROM || "invites@relay.munalthapa710.com.np",
      },
      to: email,
      subject,
      text,
    });
  } catch {
    check(
      false,
      502,
      "Brevo could not send the email. Check the sender and SMTP settings.",
    );
  }
}
export async function accept(req, user, record, id, path) {
  const secret = req.body.secret;
  check(
    typeof secret === "string" && secret.length === 64,
    400,
    "Invalid invitation.",
  );
  const key = hash(secret),
    i = record.data.invites?.[key];
  check(i && i.until > Date.now(), 410, "Invitation already used or expired.");
  check(
    i.account === hash(user.data.email),
    403,
    "Log in with the invited email address.",
  );
  await remember(user, id, record.data.name);
  record.data.members[i.account] = i.role;
  record.data.labels ||= {};
  record.data.labels[i.account] = user.data.email;
  delete record.data.invites[key];
  await write(path, record.data, record.etag);
}
