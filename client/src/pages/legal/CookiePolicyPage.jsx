import { Link } from 'react-router-dom';
import LegalPage from '../../components/marketing/LegalPage.jsx';

const UPDATED = '19 October 2026';

export default function CookiePolicyPage() {
  return (
    <LegalPage
      eyebrow="Legal"
      title="Cookie Policy"
      updated={UPDATED}
      intro="How Orbit uses cookies and similar technologies, and how you can control them."
    >
      <h2>1. What are cookies?</h2>
      <p>
        Cookies are small text files stored on your device by your browser. Orbit uses a minimal set of
        cookies and equivalent technologies (such as local storage) to operate the Service securely.
      </p>

      <h2>2. Cookies we use</h2>
      <p>
        We currently use only <strong>strictly necessary</strong> cookies and local preferences. These
        are required for the Service to function and are exempt from consent requirements under the EU
        ePrivacy Directive and UK PECR.
      </p>
      <ul>
        <li>
          <code>sid</code> — an HTTP-only session cookie that keeps you signed in and protects requests
          against cross-site misuse. It is essential; without it you cannot log in.
        </li>
        <li>
          <strong>Local preference (local storage)</strong> — stores your theme choice (light or dark)
          on your device so the app remembers it. This never leaves your browser.
        </li>
      </ul>

      <h2>3. What we do not use</h2>
      <ul>
        <li>No advertising or retargeting cookies.</li>
        <li>No third-party analytics or cross-site tracking cookies in this build.</li>
        <li>No selling or sharing of data for cross-context behavioural advertising.</li>
      </ul>
      <p>
        If we ever add optional analytics or marketing cookies, we will ask for your consent first and
        update this policy. A consent banner would then appear with a genuine choice to accept or
        decline.
      </p>

      <h2>4. Managing cookies</h2>
      <p>
        You can control or delete cookies through your browser settings. Note that blocking the
        essential <code>sid</code> cookie will prevent you from signing in. To clear the theme
        preference, clear your browser&apos;s site data for Orbit.
      </p>

      <h2>5. More information</h2>
      <p>
        For how we handle personal data more broadly, see our <Link to="/privacy">Privacy Policy</Link>.
        Questions? Email <a href="mailto:privacy@orbit.app">privacy@orbit.app</a>.
      </p>
    </LegalPage>
  );
}
