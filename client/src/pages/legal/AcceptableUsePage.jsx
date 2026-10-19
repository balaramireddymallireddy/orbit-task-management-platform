import { Link } from 'react-router-dom';
import LegalPage from '../../components/marketing/LegalPage.jsx';

const UPDATED = '19 October 2026';

export default function AcceptableUsePage() {
  return (
    <LegalPage
      eyebrow="Legal"
      title="Acceptable Use Policy"
      updated={UPDATED}
      intro="This policy describes what you may and may not do with Orbit. It forms part of our Terms & Conditions and applies to everyone who uses the Service."
    >
      <h2>1. Purpose and scope</h2>
      <p>
        This Acceptable Use Policy (&quot;AUP&quot;) is incorporated into, and governed by, our{' '}
        <Link to="/terms">Terms &amp; Conditions</Link>. It applies to all users, workspaces, members and
        guests, and to all content created, stored or shared through the Service.
      </p>

      <h2>2. Prohibited content</h2>
      <p>You may not upload, post, store or share content that:</p>
      <ul>
        <li>is unlawful, or promotes or facilitates unlawful activity;</li>
        <li>infringes intellectual property, privacy, publicity or other rights of any person;</li>
        <li>is defamatory, harassing, threatening, hateful or discriminatory;</li>
        <li>depicts or exploits minors in any harmful way;</li>
        <li>contains malware, viruses, ransomware or other harmful code; or</li>
        <li>you do not have the right to share.</li>
      </ul>

      <h2>3. Prohibited activities</h2>
      <p>You may not:</p>
      <ul>
        <li>attempt to access accounts, workspaces or data that are not yours, or bypass permissions;</li>
        <li>probe, scan, penetration-test, overload, flood or otherwise disrupt the Service without our prior written consent;</li>
        <li>reverse engineer, decompile or attempt to extract the source code of the Service, except as permitted by law;</li>
        <li>use automated means to scrape, harvest or bulk-extract data from the Service;</li>
        <li>send spam, phishing messages or unsolicited communications;</li>
        <li>resell, sublicense or provide the Service to third parties except as expressly allowed; or</li>
        <li>use the Service to build a competing product by copying its features or data.</li>
      </ul>

      <h2>4. Fair use and limits</h2>
      <p>
        To keep the Service reliable for everyone, we may apply reasonable limits on usage such as
        request rates, storage, file sizes or numbers of members. We will try to give notice before
        limits affect you, and we may reduce or suspend abusive usage.
      </p>

      <h2>5. Security and credentials</h2>
      <ul>
        <li>Keep your password and session secure; do not share login credentials.</li>
        <li>Do not attempt to bypass authentication, rate limits or access controls.</li>
        <li>Report suspected vulnerabilities to <a href="mailto:security@orbit.app">security@orbit.app</a> under our <Link to="/security">Security</Link> policy rather than exploiting them.</li>
      </ul>

      <h2>6. Reporting abuse</h2>
      <p>
        If you believe content or activity violates this policy, report it to{' '}
        <a href="mailto:abuse@orbit.app">abuse@orbit.app</a> with enough detail for us to investigate
        (what, where, and when). We handle reports confidentially.
      </p>

      <h2>7. Enforcement</h2>
      <p>
        If we reasonably believe you have breached this policy, we may take action proportionate to the
        breach, which can include:
      </p>
      <ul>
        <li>a warning or a request to remedy the issue;</li>
        <li>removal or disabling of specific content;</li>
        <li>temporary suspension of a workspace or account; or</li>
        <li>termination of access, for serious or repeated breaches or where required by law.</li>
      </ul>
      <p>
        Where practical we will tell you the reason and give you a chance to respond. We may act
        immediately without notice where there is a risk to the Service, to other users, or a legal
        requirement to do so.
      </p>

      <h2>8. Changes and contact</h2>
      <p>
        We may update this policy from time to time and will post the new version here with an updated
        date. Questions? Email <a href="mailto:legal@orbit.app">legal@orbit.app</a>.
      </p>
    </LegalPage>
  );
}
