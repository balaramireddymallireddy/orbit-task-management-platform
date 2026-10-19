import { Link } from 'react-router-dom';
import LegalPage from '../../components/marketing/LegalPage.jsx';

const UPDATED = '19 October 2026';

export default function TermsPage() {
  return (
    <LegalPage
      eyebrow="Legal"
      title="Terms & Conditions"
      updated={UPDATED}
      intro="These terms govern your access to and use of Orbit. By creating an account or using the service, you agree to them."
    >
      <h2>1. Agreement</h2>
      <p>
        These Terms &amp; Conditions (&quot;Terms&quot;) form a binding agreement between you (or the
        organisation you represent) and <strong>[Company legal name]</strong> (&quot;Orbit&quot;,
        &quot;we&quot;) for use of the Orbit task-management service, websites and applications (the
        &quot;Service&quot;). If you use the Service on behalf of an organisation, you confirm you are
        authorised to bind that organisation to these Terms.
      </p>

      <h2>2. Eligibility and accounts</h2>
      <ul>
        <li>You must be at least 16 years old and able to enter into a binding contract.</li>
        <li>You must provide accurate information and keep your login credentials confidential.</li>
        <li>You are responsible for all activity under your account. Tell us promptly at <a href="mailto:security@orbit.app">security@orbit.app</a> if you suspect unauthorised access.</li>
        <li>You may not share, sell or transfer your account without our written permission.</li>
      </ul>

      <h2>3. Workspaces, roles and members</h2>
      <p>
        Workspaces contain projects, tasks and members. Owners and admins control membership and
        permissions. You are responsible for who you invite and for the content you and your members
        add. Roles and permissions are enforced by the Service but do not change your legal
        responsibility for your workspace.
      </p>

      <h2>4. Acceptable use</h2>
      <p>
        Your use of the Service must also comply with our <Link to="/acceptable-use">Acceptable Use Policy</Link>.
        You agree not to use the Service to:
      </p>
      <ul>
        <li>break any law or infringe anyone&apos;s rights, including intellectual property and privacy rights;</li>
        <li>upload malware, or attempt to gain unauthorised access to the Service or other users&apos; data;</li>
        <li>probe, scan, overload, disrupt or reverse engineer the Service, except as permitted by law;</li>
        <li>send spam or unlawful communications;</li>
        <li>upload content that is abusive, defamatory, hateful, or that you do not have the right to share; or</li>
        <li>resell or make the Service available to third parties except as expressly permitted.</li>
      </ul>
      <p>We may suspend or terminate access for conduct that violates this section.</p>

      <h2>5. Your content and intellectual property</h2>
      <ul>
        <li>You retain all rights to the content you create or upload (&quot;Your Content&quot;).</li>
        <li>You grant us a limited licence to host, store, process, transmit and display Your Content solely to operate and improve the Service and as described in our <Link to="/privacy">Privacy Policy</Link>.</li>
        <li>You are responsible for ensuring you have the rights to the content you add.</li>
      </ul>

      <h2>6. Our intellectual property</h2>
      <p>
        The Service, including its software, design, trademarks and documentation, is owned by us and
        our licensors. We grant you a limited, non-exclusive, non-transferable right to use the Service
        in accordance with these Terms. You may not copy, modify or distribute the Service except as
        permitted by law.
      </p>

      <h2>7. Availability and changes to the Service</h2>
      <p>
        We aim to keep the Service available but do not guarantee uninterrupted or error-free
        operation, and no service-level commitment is provided unless agreed separately in writing. We
        may add, change or remove features at any time.
      </p>

      <h2>8. Third-party services</h2>
      <p>
        The Service may integrate with third-party services. Your use of those services is governed by
        their own terms, and we are not responsible for them.
      </p>

      <h2>9. Free and paid plans</h2>
      <p>
        This version is offered free of charge. If paid plans are introduced, additional subscription,
        billing, cancellation and refund terms will apply and will be presented to you before you
        purchase.
      </p>

      <h2>10. Disclaimers</h2>
      <p>
        The Service is provided &quot;as is&quot; and &quot;as available&quot;, without warranties of
        any kind, whether express or implied, including fitness for a particular purpose,
        merchantability and non-infringement, to the fullest extent permitted by law. We do not warrant
        that the Service will meet your requirements or be secure, accurate or available at all times.
      </p>

      <h2>11. Limitation of liability</h2>
      <p>
        To the fullest extent permitted by law, we will not be liable for any indirect, incidental,
        special, consequential or punitive damages, or for any loss of profits, data, goodwill or
        business, arising from or related to your use of the Service. Our total aggregate liability
        for all claims relating to the Service will not exceed the greater of the amount you paid us in
        the twelve months before the claim or USD 50. Nothing in these Terms limits liability that
        cannot be limited by law, including for death or personal injury caused by negligence, or for
        fraud.
      </p>
      <p>
        Consumer rights (such as under the UK Consumer Rights Act 2015 and equivalent laws) are not
        affected where they apply to you.
      </p>

      <h2>12. Indemnity</h2>
      <p>
        You agree to indemnify and hold us harmless from claims and costs arising from your content,
        your use of the Service, or your breach of these Terms, to the extent permitted by law.
      </p>

      <h2>13. Suspension and termination</h2>
      <ul>
        <li>You may stop using the Service and delete your account at any time.</li>
        <li>We may suspend or terminate your access if you breach these Terms, if required by law, or to protect the Service or other users.</li>
        <li>On termination, your right to use the Service ends. We will delete Your Content in line with our <Link to="/privacy">Privacy Policy</Link>, subject to a short recovery window and legal retention obligations.</li>
      </ul>

      <h2>14. Governing law and disputes</h2>
      <p>
        These Terms are governed by the laws of <strong>[Jurisdiction]</strong>, without regard to
        conflict-of-law rules. The courts of <strong>[Venue/City]</strong> will have jurisdiction,
        except where mandatory consumer law gives you the right to bring proceedings in your country of
        residence.
      </p>

      <h2>15. Changes to these Terms</h2>
      <p>
        We may update these Terms from time to time. When we make material changes we will post the new
        version here, update the &quot;Last updated&quot; date and, where required, notify you. Your
        continued use after changes take effect means you accept them.
      </p>

      <h2>16. Contact</h2>
      <p>
        Questions about these Terms? Email <a href="mailto:legal@orbit.app">legal@orbit.app</a>.
      </p>
    </LegalPage>
  );
}
