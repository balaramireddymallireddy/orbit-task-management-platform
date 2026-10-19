import { Link } from 'react-router-dom';
import LegalPage from '../../components/marketing/LegalPage.jsx';

const UPDATED = '19 October 2026';

export default function SecurityPage() {
  return (
    <LegalPage
      eyebrow="Trust"
      title="Security"
      updated={UPDATED}
      intro="How Orbit protects your account and workspace data, and how to report a vulnerability."
    >
      <h2>Authentication</h2>
      <ul>
        <li>Passwords are stored only as salted hashes using <strong>Argon2id</strong>, a modern memory-hard algorithm. We never store or log plaintext passwords.</li>
        <li>Sessions are managed with HTTP-only cookies that cannot be read by client-side scripts, and cookies can be marked secure when served over HTTPS.</li>
        <li>Password reset uses single-use, time-limited tokens.</li>
      </ul>

      <h2>Authorization</h2>
      <ul>
        <li>Every request is checked on the server against your workspace membership and role — permissions are not merely hidden in the user interface.</li>
        <li>Workspaces are isolated: your access is scoped to the workspaces, projects and tasks you belong to.</li>
        <li>Realtime events are broadcast only to the rooms a connection is authorised to join.</li>
      </ul>

      <h2>Data protection</h2>
      <ul>
        <li>Traffic between your browser and Orbit is encrypted in transit using HTTPS/TLS.</li>
        <li>Application data is stored in a PostgreSQL database with access restricted to the application.</li>
        <li>Rate limiting and input validation help protect against abuse, brute-force and injection attacks.</li>
      </ul>

      <h2>What we don&apos;t store</h2>
      <p>
        This build does not process payment card data. If paid plans are introduced, card details will be
        handled by a PCI-DSS compliant payment processor and will never touch our servers.
      </p>

      <h2>Responsible disclosure</h2>
      <p>
        If you believe you have found a security vulnerability, please report it privately to{' '}
        <a href="mailto:security@orbit.app">security@orbit.app</a> or via our{' '}
        <code>/.well-known/security.txt</code> contact. Please do not access, modify or delete data that
        is not yours, and give us reasonable time to fix the issue before any public disclosure. We
        welcome good-faith research and will not pursue action against researchers who follow this
        policy.
      </p>

      <h2>Related policies</h2>
      <p>
        See our <Link to="/privacy">Privacy Policy</Link> for how we handle personal data, and our{' '}
        <Link to="/terms">Terms &amp; Conditions</Link> for the rules of using the Service.
      </p>
    </LegalPage>
  );
}
