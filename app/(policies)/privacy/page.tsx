import type { Metadata } from "next";
export const metadata: Metadata = {
  title: "Privacy policy | Oura Insights Dashboard",
};
export default function Privacy() {
  return (
    <>
      <p className="eyebrow">YOUR DATA, YOUR SPACE</p>
      <h1>Privacy policy</h1>
      <p className="policy-date">Effective October 29, 2026</p>
      <p>
        Oura Insights Dashboard is a personal dashboard operated by its owner to
        view their own Oura Ring measurements. It is an independent project and
        is not operated by Oura. Only the configured owner account can connect
        and view saved measurements.
      </p>
      <h2>Information used</h2>
      <p>
        With the owner's authorization, the app reads their Oura account
        identifier and email to verify ownership, plus sleep, readiness,
        activity, and daytime stress measurements. With the authorized scopes,
        this also includes blood oxygen, breathing, cardiovascular age, cardio
        capacity, resilience, temperature deviations, workouts, mindfulness
        sessions, tags and notes, bedtime guidance, rest mode, ring
        configuration, battery history, and personal profile fields. Heart-rate
        samples are reduced to hourly averages, ranges, and counts; sleep and
        session sample arrays are summarized. Saved records include score
        contributors and event details used by the dashboard. The app does not
        ask for or store the owner's Oura password.
      </p>
      <h2>Purpose and storage</h2>
      <p>
        Measurements are used to display daily and monthly history, trends, and
        downloadable CSV files. Oura provides the source data. The hosting
        providers run the website, backend and Postgres database. These
        providers process data as needed to operate the dashboard under their
        own policies. No measurements are sold or shared for advertising.
      </p>
      <p>
        Oura access and refresh tokens are encrypted before being stored in the
        database. Browser sign-in uses an encrypted HttpOnly cookie with a
        server-side session record. The app does not use advertising trackers or
        optional analytics. Hosting providers may process technical request
        information, such as IP addresses and timestamps, for service operation
        and security.
      </p>
      <h2>Syncing and retention</h2>
      <p>
        After connection, the app imports months as they are opened and
        schedules daily updates of recent months. Saved measurements remain
        until the owner deletes them from the database or removes the database
        project. Browser sessions expire after 30 days; scheduled syncing can
        continue while the connection remains authorized.
      </p>
      <h2>Control and deletion</h2>
      <p>
        Use Disconnect Oura in the dashboard settings to remove stored Oura
        tokens, stop scheduled syncing, and invalidate all browser sessions.
        Disconnecting retains previously saved measurements. Oura application
        permissions can also be revoked in the owner's Oura account. CSV exports
        are controlled by the person who downloads them.
      </p>
      <p>
        The dashboard owner can inspect, export, or delete stored records
        through the private database. There is currently no in-app
        delete-history button. Deleted records may remain temporarily in
        service-provider backups according to the provider's retention settings.
      </p>
      <h2>Questions and changes</h2>
      <p>
        For questions or deletion requests, use the operator's contact email
        listed on the Oura application registration. This policy will be updated
        if the app's data practices change.
      </p>
    </>
  );
}
