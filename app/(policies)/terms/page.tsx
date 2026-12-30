import type { Metadata } from "next";
import Link from "next/link";
export const metadata: Metadata = {
  title: "Terms of service | Oura Insights Dashboard",
};
export default function Terms() {
  return (
    <>
      <p className="eyebrow">A PERSONAL HEALTH JOURNAL</p>
      <h1>Terms of service</h1>
      <p className="policy-date">Effective October 29, 2026</p>
      <h2>Personal use</h2>
      <p>
        Oura Insights Dashboard is an independent personal project for its
        owner's use. It is not an Oura product or a public healthcare service.
        The connected account must belong to the configured owner. Do not
        attempt to access another person's records or bypass access controls.
      </p>
      <h2>Information, not medical care</h2>
      <p>
        The dashboard displays wearable measurements for personal awareness. It
        does not diagnose, treat, prevent, or monitor medical conditions and
        does not provide medical advice or emergency services. Seek advice from
        a qualified healthcare professional for medical decisions.
      </p>
      <h2>Availability and accuracy</h2>
      <p>
        Measurements depend on the ring, Oura app syncing, Oura's API, and the
        permissions granted. Data may be delayed, missing, revised, or
        unavailable. Sample data is labeled and is not the owner's actual health
        information. Check the original Oura app when validating measurements.
      </p>
      <p>
        This personal project has no service-level guarantee. Features may
        change or become unavailable. Hosting limits, provider outages, or an
        expired Oura connection may interrupt syncing. A complete archive or
        backup of all Oura data is not guaranteed.
      </p>
      <h2>Accounts and providers</h2>
      <p>
        The owner is responsible for their Oura account, membership where
        required, and access to the configured hosting accounts. Oura, Vercel,
        and Neon are separate services governed by their own terms. This app
        does not sell subscriptions or process payments.
      </p>
      <h2>Privacy and ending the connection</h2>
      <p>
        Data handling is described in the{" "}
        <Link href="/privacy">privacy policy</Link>. Disconnecting Oura stops
        future syncing and removes saved connection tokens but retains
        previously stored summaries. The owner can separately revoke Oura access
        or delete stored records from their database.
      </p>
      <h2>Contact and updates</h2>
      <p>
        Questions about this project can be directed to the operator's contact
        email listed in its Oura application registration. These terms may be
        updated as the project changes.
      </p>
    </>
  );
}
