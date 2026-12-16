/**
 * Claim Calculator: consent language (server-side)
 * -----------------------------------------------------------------
 * The server renders the consent text (with the recipient's name)
 * and sends it to the page; on submission it renders it again and
 * requires the page to send back exactly the same text and version.
 * The stored lead records that exact text.
 *
 * To change the wording: add a NEW version, point the campaigns at
 * it and keep the old one here, so stored records stay
 * interpretable. Never edit the text of a version that was used.
 *
 * `approved` must be set true only after legal review. A lead is
 * never transmitted to an advertiser under an unapproved version
 * (delivery.js).
 *
 * `covers` documents what the wording does and does NOT permit. This
 * version covers the attorney contacting the person about their own
 * request only. It does NOT cover autodialed or prerecorded calls,
 * marketing texts or other regulated communications; those need
 * separately reviewed wording and a separate checkbox before use.
 * -----------------------------------------------------------------
 */
"use strict";

const VERSIONS = {
  "claim-consent-v1-draft": {
    approved: false,
    createdAt: "2026-12-16",
    text:
      "I agree that Crash2Claim may share the information I submitted, including my answers about the accident, " +
      "with {recipient}, a participating attorney, so they can review my accident and contact me about my request " +
      "at the phone number or email address I provided. I understand Crash2Claim is not a law firm and that " +
      "submitting this request does not create an attorney-client relationship.",
    covers: {
      shareWithNamedRecipient: true,
      contactAboutOwnRequest: true,
      autodialedCalls: false,
      prerecordedMessages: false,
      marketingTexts: false,
      shareWithOtherParties: false,
    },
  },
};

function get(version) {
  return Object.prototype.hasOwnProperty.call(VERSIONS, version) ? VERSIONS[version] : null;
}

function render(version, recipientName) {
  const v = get(version);
  if (!v) return null;
  return v.text.replace("{recipient}", String(recipientName || "").trim());
}

module.exports = { VERSIONS, get, render };
