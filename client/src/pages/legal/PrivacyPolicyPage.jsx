import { Link } from 'react-router-dom';
import LegalPage from '../../components/marketing/LegalPage.jsx';

const UPDATED = '19 October 2026';

export default function PrivacyPolicyPage() {
  return (
    <LegalPage
      eyebrow="Legal"
      title="Privacy Policy"
      updated={UPDATED}
      intro="This policy explains what personal data Orbit collects, why we collect it, how we use and share it, and the rights you have over it."
    >
      <h2>1. Who we are</h2>
      <p>
        Orbit (&quot;Orbit&quot;, &quot;we&quot;, &quot;us&quot;, &quot;our&quot;) is operated by
        <strong> [Company legal name]</strong>, registered at <strong>[Registered address]</strong>.
        For the purposes of the EU/UK General Data Protection Regulation (GDPR) and the California
        Consumer Privacy Act (CCPA/CPRA), we are the <strong>data controller</strong> of the personal
        data described below. You can reach us at <a href="mailto:privacy@orbit.app">privacy@orbit.app</a>.
      </p>

      <h2>2. Summary</h2>
      <ul>
        <li>We collect the account details you give us (name, email, password) and the content you create in workspaces, projects and tasks.</li>
        <li>We use a single essential session cookie to keep you signed in. We do not run advertising or cross-site tracking. See our <Link to="/cookies">Cookie Policy</Link>.</li>
        <li>We do not sell your personal data or share it for cross-context behavioural advertising.</li>
        <li>We keep your data while your account is active and delete it on request, subject to a short recovery window and legal record-keeping.</li>
      </ul>

      <h2>3. Personal data we collect</h2>
      <p>We collect and process the following categories of personal data:</p>
      <ul>
        <li><strong>Account data</strong> — your name, email address, a salted and hashed password (Argon2id), timezone, theme and notification preferences, and profile image if you add one.</li>
        <li><strong>Workspace content</strong> — the workspaces, projects, tasks, comments, labels, attachments, activity entries and other content you or your teammates create.</li>
        <li><strong>Membership and usage data</strong> — your role and permissions in each workspace, and event logs such as logins and actions needed to operate and secure the service.</li>
        <li><strong>Technical data</strong> — IP address, browser and device type, and timestamps, collected in server logs when you use the service.</li>
        <li><strong>Support data</strong> — messages you send to our support channels.</li>
      </ul>
      <p>
        We do not collect payment card data in this build — if paid plans are added, card details are
        handled by our payment processor and never stored on our servers.
      </p>

      <h2>4. Cookies and similar technologies</h2>
      <p>
        We use only cookies and local storage that are necessary to operate the service (for example, a
        session cookie named <code>sid</code> to keep you signed in, and a local preference for theme).
        We do not use advertising or third-party analytics cookies. Full details are in our{' '}
        <Link to="/cookies">Cookie Policy</Link>.
      </p>

      <h2>5. How and why we use your data</h2>
      <p>We process personal data for the following purposes and legal bases under GDPR Article 6:</p>
      <ul>
        <li><strong>To provide the service</strong> — create your account, run workspaces, store your tasks and sync changes in real time. <em>Legal basis: performance of a contract.</em></li>
        <li><strong>To keep the service secure</strong> — authenticate you, prevent abuse, and investigate incidents. <em>Legal basis: legitimate interests.</em></li>
        <li><strong>To respond to you</strong> — handle support requests and account notices. <em>Legal basis: performance of a contract or legitimate interests.</em></li>
        <li><strong>To meet legal obligations</strong> — retain records where the law requires it. <em>Legal basis: legal obligation.</em></li>
        <li><strong>To send optional product emails</strong> where you have opted in. <em>Legal basis: consent (you can withdraw at any time).</em></li>
      </ul>

      <h2>6. Sharing and third parties</h2>
      <p>
        We do not sell your personal data. We share it only with service providers (&quot;processors&quot;)
        that help us run Orbit, and only under contracts that limit their use of your data to our
        instructions. Typical categories include:
      </p>
      <ul>
        <li>Cloud hosting and database providers (to store and serve your data).</li>
        <li>Transactional email providers (to send account and notification emails).</li>
        <li>Error monitoring and infrastructure providers (to keep the service reliable and secure).</li>
      </ul>
      <p>
        We may also disclose data if required by law, to enforce our <Link to="/terms">Terms &amp; Conditions</Link>,
        or as part of a merger or acquisition, in which case we will notify you. Where we process
        personal data on behalf of a business customer, our <Link to="/dpa">Data Processing Agreement</Link> applies.
      </p>

      <h2>7. International transfers</h2>
      <p>
        Some processors may store or process data outside your country. Where personal data from the
        EEA or UK is transferred to a country without an adequacy decision, we rely on appropriate
        safeguards such as the European Commission&apos;s Standard Contractual Clauses and, where
        applicable, the EU-US Data Privacy Framework.
      </p>

      <h2>8. How long we keep data</h2>
      <ul>
        <li><strong>Account and workspace content</strong> — while your account is active, then deleted after a 30-day recovery window following account deletion.</li>
        <li><strong>Backups</strong> — rotated on a fixed schedule; deleted data may persist in backups for up to 90 days before being overwritten.</li>
        <li><strong>Server and security logs</strong> — up to 12 months.</li>
        <li><strong>Support records</strong> — up to 3 years after your request is resolved.</li>
      </ul>

      <h2>9. Security</h2>
      <p>
        We protect your data with measures including Argon2id password hashing, HTTP-only session
        cookies, transport encryption (HTTPS), and server-side permission checks so members can only
        access the workspaces and projects they belong to. See our <Link to="/security">Security page</Link>{' '}
        for more detail. No method of transmission or storage is completely secure, so we cannot
        guarantee absolute security.
      </p>

      <h2>10. Your rights</h2>
      <p>Subject to your location, you may have the right to:</p>
      <ul>
        <li>access the personal data we hold about you;</li>
        <li>correct inaccurate or incomplete data;</li>
        <li>delete your data (&quot;right to be forgotten&quot;);</li>
        <li>restrict or object to certain processing;</li>
        <li>receive your data in a portable, machine-readable format;</li>
        <li>withdraw consent where processing is based on consent; and</li>
        <li>lodge a complaint with your local data protection authority.</li>
      </ul>
      <p>
        California residents additionally have the right to know the categories of personal information
        collected, the right to delete, and the right to opt out of the &quot;sale&quot; or
        &quot;sharing&quot; of personal information — we do not sell or share personal information as
        those terms are defined by the CCPA/CPRA. To exercise any right, email{' '}
        <a href="mailto:privacy@orbit.app">privacy@orbit.app</a>. We will verify your request and
        respond within the time required by applicable law.
      </p>

      <h2>11. Children</h2>
      <p>
        Orbit is not directed to children under 16, and we do not knowingly collect their personal
        data. If you believe a child has provided us data, contact us and we will delete it.
      </p>

      <h2>12. Changes to this policy</h2>
      <p>
        We may update this policy from time to time. When we make material changes we will post the new
        version here and update the &quot;Last updated&quot; date, and where required we will notify
        you by email or in-app.
      </p>

      <h2>13. Contact</h2>
      <p>
        Questions about this policy or your data? Email{' '}
        <a href="mailto:privacy@orbit.app">privacy@orbit.app</a>. Our data protection contact is{' '}
        <strong>[DPO or privacy contact]</strong>.
      </p>
    </LegalPage>
  );
}
